'use strict';
/* ============ artwork ============ */
const Art = {
  failed: new Set(),
  fail(img) { this.failed.add(img.getAttribute('src')); img.remove(); },
  /* generated cover: warm gradient + first letter, stable per name; real art layered on top when available */
  html(src, name, cls = '', round = false) {
    const h = hueOf(name);
    const img = src && !this.failed.has(src) ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" onerror="Art.fail(this)">` : '';
    return `<div class="art ${cls}${round ? ' round' : ''}" style="--h:${h}"><span>${esc(firstLetter(name))}</span>${img}</div>`;
  }
};

/* ============ library model ============ */
function decadeName(d) {
  const m = { 1920: 'العشرينات', 1930: 'التلاتينات', 1940: 'الأربعينات', 1950: 'الخمسينات', 1960: 'الستينات', 1970: 'السبعينات', 1980: 'التمانينات', 1990: 'التسعينات', 2000: 'الألفينات' };
  return m[d] ? 'أغاني ' + m[d] : 'أغاني ' + d + ' وبعدها';
}
const UNKNOWN_ARTIST = 'فنان غير معروف', UNKNOWN_ALBUM = 'بدون ألبوم';

const Lib = {
  songs: [], byId: new Map(), albums: [], albumByKey: new Map(), artists: [], artistByKey: new Map(),
  folders: [], folderByKey: new Map(), genres: [], decades: [],
  extra: Store.get('extra', []),
  hidden: new Set(Store.get('hidden', [])),
  reloc: Store.get('reloc', {}),
  favs: new Set(Store.get('favs', [])),
  plays: Store.get('plays', {}),
  ver: 0,

  load() { this.build(Store.get('lib', [])); },

  build(base) {
    const all = [];
    const seen = new Set();
    for (const s of base.concat(this.extra)) {
      if (!s || !s.id || seen.has(s.id) || this.hidden.has(s.id)) continue;
      seen.add(s.id);
      if (this.reloc[s.id]) s.u = this.reloc[s.id];
      s.t = s.t || 'بدون اسم';
      s.ar = s.a || UNKNOWN_ARTIST;
      s.alb = s.al || UNKNOWN_ALBUM;
      s.art = s.alid ? '/art/' + s.alid : (s.pic ? '/pic/' + encodeURIComponent(s.u) : '');
      s.artUri = s.alid ? 'content://media/external/audio/albumart/' + s.alid : '';
      s.k = norm(s.t + ' ' + s.a + ' ' + s.al + ' ' + (s.aa || ''));
      s.albKey = s.alid ? 'a' + s.alid : 'n' + hash(norm(s.alb) + '|' + norm(s.aa || s.a));
      s.artKey = 'r' + hash(norm(s.ar));
      all.push(s);
    }
    this.songs = all;
    this.byId = new Map(all.map(s => [s.id, s]));
    this.index();
    this.ver++;
  },

  index() {
    const albums = new Map(), artists = new Map(), folders = new Map(), genres = new Map(), decades = new Map();
    for (const s of this.songs) {
      let a = albums.get(s.albKey);
      if (!a) albums.set(s.albKey, a = { key: s.albKey, title: s.alb, artist: s.aa || s.ar, art: s.art, year: 0, genre: '', songs: [], da: 0 });
      a.songs.push(s); if (s.y > a.year) a.year = s.y; if (!a.genre && s.g) a.genre = s.g; if (s.da > a.da) a.da = s.da; if (!a.art && s.art) a.art = s.art;
      let r = artists.get(s.artKey);
      if (!r) artists.set(s.artKey, r = { key: s.artKey, name: s.ar, songs: [], albums: new Set(), art: s.art });
      r.songs.push(s); r.albums.add(s.albKey);
      const fk = s.fk || 'x';
      let f = folders.get(fk);
      if (!f) folders.set(fk, f = { key: fk, name: s.f || 'ملفات مضافة', songs: [] });
      f.songs.push(s);
      if (s.g) { const gk = norm(s.g); let g = genres.get(gk); if (!g) genres.set(gk, g = { key: gk, name: s.g, songs: [] }); g.songs.push(s); }
      if (s.y >= 1900) { const d = Math.floor(s.y / 10) * 10; let x = decades.get(d); if (!x) decades.set(d, x = { key: d, name: decadeName(d), songs: [] }); x.songs.push(s); }
    }
    for (const a of albums.values()) a.songs.sort((x, y) => (x.dk - y.dk) || (x.tr - y.tr) || cmp(x.t, y.t));
    const coll = cmp;
    this.albums = [...albums.values()].sort((x, y) => coll(x.title, y.title));
    this.albumByKey = albums;
    this.artists = [...artists.values()].sort((x, y) => coll(x.name, y.name));
    this.artistByKey = artists;
    this.folders = [...folders.values()].sort((x, y) => coll(x.name, y.name));
    this.folderByKey = folders;
    this.genres = [...genres.values()].sort((x, y) => y.songs.length - x.songs.length);
    this.decades = [...decades.values()].sort((x, y) => y.key - x.key);
  },

  /* merges a fresh device scan; returns how many songs are new */
  mergeScan(list) {
    const before = new Set(Store.get('lib', []).map(s => s.id));
    const firstTime = before.size === 0 && !Store.get('scannedOnce', false);
    Store.set('lib', list);
    Store.set('scannedOnce', true);
    this.build(list);
    let added = 0;
    for (const s of list) if (!before.has(s.id)) added++;
    Bus.emit('lib');
    return firstTime ? list.length : added;
  },

  /* manual additions from the file picker */
  addPicked(items) {
    let added = 0, dup = 0;
    const known = new Set(this.songs.map(s => s.u));
    const sig = new Set(this.songs.map(s => norm(s.t) + '|' + Math.round((s.d || 0) / 2000)));
    for (const it of items) {
      if (known.has(it.u) || this.byId.has(it.id) || sig.has(norm(it.t) + '|' + Math.round((it.d || 0) / 2000))) { dup++; continue; }
      this.extra.push(it); known.add(it.u); added++;
      this.hidden.delete(it.id);
    }
    Store.set('extra', this.extra);
    Store.set('hidden', [...this.hidden]);
    this.build(Store.get('lib', []));
    Bus.emit('lib');
    return { added, dup };
  },

  hide(id) {
    this.hidden.add(id); Store.set('hidden', [...this.hidden]);
    this.extra = this.extra.filter(s => s.id !== id); Store.set('extra', this.extra);
    this.build(Store.get('lib', [])); Bus.emit('lib');
  },
  relocate(id, uri) { this.reloc[id] = uri; Store.set('reloc', this.reloc); const s = this.byId.get(id); if (s) s.u = uri; },

  isFav(id) { return this.favs.has(id); },
  toggleFav(id) {
    if (this.favs.has(id)) this.favs.delete(id); else this.favs.add(id);
    Store.set('favs', [...this.favs]); Bus.emit('fav', id);
    return this.favs.has(id);
  },
  favSongs() { return [...this.favs].map(id => this.byId.get(id)).filter(Boolean).reverse(); },

  played(id) { const p = this.plays[id]; return p ? p[0] : 0; },
  lastPlayed(id) { const p = this.plays[id]; return p ? p[1] : 0; },
  markPlayed(id) {
    const p = this.plays[id] || [0, 0]; p[0]++; p[1] = now(); this.plays[id] = p;
    Store.later('plays', () => this.plays, 1500);
  },

  recentlyAdded(n = 60) { return this.songs.slice().sort((a, b) => b.da - a.da).slice(0, n); },
  mostPlayed(n = 50) { return this.songs.filter(s => this.played(s.id) > 0).sort((a, b) => this.played(b.id) - this.played(a.id)).slice(0, n); },
  recentAlbums(n = 20) { return this.albums.slice().sort((a, b) => b.da - a.da).slice(0, n); },

  search(q, lim = 40) {
    const nq = norm(q);
    if (!nq) return { songs: [], artists: [], albums: [] };
    const words = nq.split(' ');
    const match = k => words.every(w => k.includes(w));
    const songs = [];
    for (const s of this.songs) { if (match(s.k)) { songs.push(s); if (songs.length >= 400) break; } }
    const score = s => (norm(s.t).startsWith(nq) ? 0 : 1);
    songs.sort((a, b) => score(a) - score(b));
    const artists = this.artists.filter(a => match(norm(a.name))).slice(0, 12);
    const albums = this.albums.filter(a => match(norm(a.title + ' ' + a.artist))).slice(0, 12);
    return { songs: songs.slice(0, lim), allSongs: songs, artists, albums };
  }
};

/* ============ playlists ============ */
const Playlists = {
  list: Store.get('playlists', []),
  save() { Store.set('playlists', this.list); Bus.emit('playlists'); },
  get(id) { return this.list.find(p => p.id === id); },
  create(name, opts = {}) {
    const p = Object.assign({ id: 'p' + uid(), name: name || 'قائمة جديدة', desc: '', cover: '', type: 'normal', rule: null, items: [], created: now() }, opts);
    this.list.unshift(p); this.save(); return p;
  },
  songs(p) {
    if (!p) return [];
    if (p.type === 'smart') return this.smart(p.rule);
    return p.items.map(id => Lib.byId.get(id)).filter(Boolean);
  },
  smart(r) {
    if (!r) return [];
    const lim = r.limit || 100;
    if (r.by === 'most') return Lib.mostPlayed(lim);
    if (r.by === 'recent') return Lib.recentlyAdded(lim);
    if (r.by === 'never') return Lib.songs.filter(s => !Lib.played(s.id)).slice(0, lim);
    if (r.by === 'forgot') { const t = now() - 30 * 864e5; return Lib.songs.filter(s => Lib.played(s.id) >= 2 && Lib.lastPlayed(s.id) < t).slice(0, lim); }
    if (r.by === 'genre') { const g = Lib.genres.find(x => x.key === r.value); return g ? g.songs.slice(0, lim) : []; }
    if (r.by === 'artist') { const a = Lib.artistByKey.get(r.value); return a ? a.songs.slice(0, lim) : []; }
    if (r.by === 'fav') return Lib.favSongs().slice(0, lim);
    return [];
  },
  add(p, ids) {
    const have = new Set(p.items); let n = 0;
    for (const id of ids) if (!have.has(id)) { p.items.push(id); have.add(id); n++; }
    this.save(); return n;
  },
  removeAt(p, i) { p.items.splice(i, 1); this.save(); },
  move(p, a, b) { const [x] = p.items.splice(a, 1); p.items.splice(b, 0, x); this.save(); },
  del(p) { this.list = this.list.filter(x => x !== p); Pins.removeRef('playlist', p.id); this.save(); },
  cover(p) {
    if (p.cover) return p.cover;
    const s = this.songs(p).find(x => x.art);
    return s ? s.art : '';
  }
};

/* ============ Music Pins (max 6) ============ */
const Pins = {
  list: Store.get('pins', []),
  MAX: 6,
  save() { Store.set('pins', this.list); Bus.emit('pins'); },
  has(k, id) { return this.list.some(p => p.k === k && p.id === id); },
  toggle(k, id) {
    if (this.has(k, id)) { this.removeRef(k, id); return false; }
    if (this.list.length >= this.MAX) { Toast.show('المثبّتات وصلت 6، شيل واحدة الأول'); return false; }
    this.list.push({ k, id }); this.save(); return true;
  },
  removeRef(k, id) { this.list = this.list.filter(p => !(p.k === k && p.id === id)); this.save(); },
  move(a, b) { const [x] = this.list.splice(a, 1); this.list.splice(b, 0, x); this.save(); },
  resolve(p) {
    if (p.k === 'song') { const s = Lib.byId.get(p.id); return s && { title: s.t, sub: s.ar, art: s.art, name: s.t, open: () => Player.playList([s], 0), round: false }; }
    if (p.k === 'album') { const a = Lib.albumByKey.get(p.id); return a && { title: a.title, sub: a.artist, art: a.art, name: a.title, open: () => App.go('album', { key: a.key }) }; }
    if (p.k === 'artist') { const a = Lib.artistByKey.get(p.id); return a && { title: a.name, sub: 'فنان', art: a.art, name: a.name, round: true, open: () => App.go('artist', { key: a.key }) }; }
    if (p.k === 'playlist') { const pl = Playlists.get(p.id); return pl && { title: pl.name, sub: 'قائمة تشغيل', art: Playlists.cover(pl), name: pl.name, open: () => App.go('playlist', { id: pl.id }) }; }
    if (p.k === 'station') { const st = Radio.byId(p.id); return st && { title: st.name, sub: 'راديو', art: st.img || '', name: st.name, open: () => Radio.play(st) }; }
    return null;
  }
};

/* ============ listening history & stats (on device only) ============ */
const Stats = {
  d: Store.get('stats', { months: {} }),
  recent: Store.get('recent', []),
  mk(t = new Date()) { return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0'); },
  add(song, ms) {
    if (!song || ms <= 0) return;
    const k = this.mk(); const m = this.d.months[k] || (this.d.months[k] = { ms: 0, plays: 0, artists: {}, songs: {} });
    m.ms += ms;
    Store.later('stats', () => this.d, 3000);
  },
  countPlay(song) {
    const k = this.mk(); const m = this.d.months[k] || (this.d.months[k] = { ms: 0, plays: 0, artists: {}, songs: {} });
    m.plays++; m.artists[song.ar] = (m.artists[song.ar] || 0) + 1; m.songs[song.id] = (m.songs[song.id] || 0) + 1;
    Store.later('stats', () => this.d, 1500);
  },
  pushRecent(k, id) {
    this.recent = [{ k, id, ts: now() }].concat(this.recent.filter(r => !(r.k === k && r.id === id))).slice(0, 30);
    Store.later('recent', () => this.recent, 800);
    Bus.emit('recent');
  },
  month(k = this.mk()) { return this.d.months[k] || { ms: 0, plays: 0, artists: {}, songs: {} }; },
  year(y = new Date().getFullYear()) {
    const out = { ms: 0, plays: 0, artists: {}, songs: {}, months: [] };
    for (let i = 1; i <= 12; i++) {
      const m = this.d.months[y + '-' + String(i).padStart(2, '0')];
      out.months.push(m ? m.ms : 0);
      if (!m) continue;
      out.ms += m.ms; out.plays += m.plays;
      for (const a in m.artists) out.artists[a] = (out.artists[a] || 0) + m.artists[a];
      for (const s in m.songs) out.songs[s] = (out.songs[s] || 0) + m.songs[s];
    }
    return out;
  },
  top(obj, n = 5) { return Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n); }
};

/* ============ lyrics (user-provided, stored on device) ============ */
const Lyrics = {
  get(id) { return Store.get('ly.' + id, ''); },
  set(id, text) { if (text && text.trim()) Store.set('ly.' + id, text); else Store.del('ly.' + id); },
  /* Lines like "[01:02.50] text". A repeated timestamp adds a translation, a third one a pronunciation. */
  parse(text) {
    if (!text) return null;
    const lines = [];
    const re = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    let timed = false;
    for (const raw of text.split(/\r?\n/)) {
      re.lastIndex = 0;
      const stamps = []; let m, last = 0;
      while ((m = re.exec(raw))) { stamps.push((+m[1]) * 60000 + (+m[2]) * 1000 + (m[3] ? +(m[3] + '00').slice(0, 3) : 0)); last = re.lastIndex; }
      const body = raw.slice(last).trim();
      if (/^\[(ar|ti|al|by|offset|length|re|ve):/i.test(raw)) continue;
      if (stamps.length) {
        timed = true;
        for (const t of stamps) {
          const prev = lines.find(l => l.t === t);
          if (prev) { if (prev.tr == null) prev.tr = body; else if (prev.pr == null) prev.pr = body; }
          else lines.push({ t, x: body });
        }
      } else if (body) {
        if (/^(tr|ترجمة)\s*[:：]/i.test(body) && lines.length) lines[lines.length - 1].tr = body.replace(/^[^:：]+[:：]\s*/, '');
        else if (/^(pr|نطق)\s*[:：]/i.test(body) && lines.length) lines[lines.length - 1].pr = body.replace(/^[^:：]+[:：]\s*/, '');
        else lines.push({ t: -1, x: body });
      }
    }
    if (timed) { const t = lines.filter(l => l.t >= 0).sort((a, b) => a.t - b.t); return { timed: true, lines: t }; }
    return lines.length ? { timed: false, lines } : null;
  },
  search(q) {
    const nq = norm(q); if (nq.length < 3) return [];
    const out = [];
    for (let i = 0; i < localStorage.length && out.length < 10; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith('mz.ly.')) continue;
      const id = k.slice(6), s = Lib.byId.get(id);
      if (s && norm(Store.get('ly.' + id, '')).includes(nq)) out.push(s);
    }
    return out;
  }
};
