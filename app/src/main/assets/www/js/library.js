/* Library model: merge scans, keep user edits, derived indexes, instant search, smart local lists. */
'use strict';
(function (M) {
  const D = M.data;
  const N = M.native;
  M.track = id => D.tracks[id];

  /* ---------- display getters (always pass through the clean-UI filter) ---------- */
  // display strings are cached on the track object (dropped whenever the track changes)
  const W = new WeakMap();
  const C = t => { let c = W.get(t); if (!c) W.set(t, c = {}); return c; };
  M.cache = C;
  M.tTitle = t => { const c = C(t); return c.t != null ? c.t : (c.t = titleOf(t)); };
  function titleOf(t) {
    const tag = (t.e && t.e.title) || (t.title && t.title !== '<unknown>' ? t.title : '');
    if (tag) return M.cleanTitle(tag) || 'أغنية بدون اسم';
    return M.cleanTitle(t.file || '').replace(/^\d{1,3}\s+(?=\D{3})/, '') || 'أغنية بدون اسم';
  }
  M.tArtist = t => { const c = C(t); return c.a != null ? c.a : (c.a = M.safe((t.e && t.e.artist) || (t.artist && t.artist !== '<unknown>' ? t.artist : '')) || 'فنان غير معروف'); };
  M.tAlbum = t => { const c = C(t); return c.l != null ? c.l : (c.l = M.safe((t.e && t.e.album) || (t.album && t.album !== '<unknown>' ? t.album : '')) || ''); };
  M.touch = t => { W.delete(t); delete t.sn; delete t.snt; };
  const coll = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });
  M.cmp = coll.compare;
  M.tAlbumArtist = t => M.safe(t.albumArtist) || M.tArtist(t);
  M.folderName = p => { if (!p) return ''; const s = String(p).replace(/\/+$/, '').split('/'); return M.safe(s[s.length - 1]) || 'الذاكرة الداخلية'; };
  M.artUrl = (t, size) => {
    if (!t) return '';
    if (t.e && t.e.art) return M.isNative && !t.e.art.startsWith('/img/') ? t.e.art : (M.isNative ? t.e.art : t.e.art);
    if (!M.isNative) return t.artData || '';
    if (t.noArt) return '';
    return '/art?s=' + (size || 160) + '&u=' + encodeURIComponent(t.uri);
  };
  M.trackCover = (t, w, size) => M.cover({ src: M.artUrl(t, size || (w > 90 ? 640 : 160)), key: M.tAlbum(t) || M.tTitle(t), title: M.tAlbum(t) || M.tTitle(t), w });

  const GENRE_AR = [
    [/arab|عرب|khaleeji|خليج|shaabi|شعبي|mahraganat|مهرجان/i, 'عربي'], [/tarab|طرب|oud|classical arabic/i, 'طرب'], [/quran|قرآن|قران|islam|nasheed|نشيد|ابتهال/i, 'ديني'],
    [/class|كلاسيك|orchestr|symphon|opera|baroque/i, 'كلاسيك'], [/sound ?track|ost|score|film|موسيقى تصويرية/i, 'موسيقى تصويرية'],
    [/ambient|chill|lounge|relax|calm|downtempo|هادي|new age|lo-?fi/i, 'هادي'], [/hip.?hop|rap|trap|راب/i, 'راب'],
    [/rock|metal|punk|grunge/i, 'روك'], [/jazz|blues|soul|funk/i, 'جاز وبلوز'], [/electro|edm|house|techno|dance|trance|dubstep/i, 'إلكتروني'],
    [/pop|بوب/i, 'بوب'], [/r&b|rnb/i, 'آر آند بي'], [/latin|reggae|salsa/i, 'لاتيني'], [/folk|country|acoustic/i, 'فولك'],
    [/podcast|speech|spoken|audiobook/i, 'كلام وبودكاست']
  ];
  M.genreOf = t => { const c = C(t); return c.g != null ? c.g : (c.g = genreOf(t)); };
  function genreOf(t) {
    const g = (t.genre || '').trim();
    if (!g || /^\(?\d+\)?$/.test(g) || /unknown/i.test(g)) return '';
    for (const [re, ar] of GENRE_AR) if (re.test(g)) return ar;
    return M.safe(g);
  }

  /* ---------- merge results from scans ---------- */
  function dedupeKey(t) { return M.norm(t.title || t.file) + '|' + Math.round((t.dur || 0) / 2000); }
  M.visibleTrack = t => !t.hidden && !(M.prefs.ignoreShort && t.dur > 0 && t.dur < 30000) && !D.hiddenFolders.includes(t.folder);

  M.mergeMediaStore = function (res) {
    const seen = new Set((res.ids || []).map(x => 'ms:' + x));
    let added = 0;
    for (const o of res.items || []) {
      const old = D.tracks[o.id];
      if (old) { M.touch(old); Object.assign(old, o, { e: old.e, fav: old.fav, plays: old.plays, lastPlayed: old.lastPlayed, hidden: old.hidden, noArt: false }); }
      else { o.plays = 0; D.tracks[o.id] = o; added++; }
    }
    if (res.ids) for (const id in D.tracks) if (id.startsWith('ms:') && !seen.has(id)) delete D.tracks[id];
    M.save('tracks'); M.rebuild();
    return added;
  };
  M.mergeFiles = function (items, folderTag) {
    const keys = new Set(Object.values(D.tracks).map(dedupeKey));
    let added = 0, dup = 0;
    for (const o of items) {
      if (o.ok === false && !o.title && !o.file) continue;
      if (D.tracks[o.id] || keys.has(dedupeKey(o))) { dup++; continue; }
      if (folderTag && !o.folder) o.folder = folderTag;
      if (!o.folder) o.folder = 'saf:ملفات اخترتها';
      o.plays = 0; D.tracks[o.id] = o; keys.add(dedupeKey(o)); added++;
    }
    if (added) { M.save('tracks'); M.rebuild(); }
    return { added, dup };
  };

  /* ---------- derived indexes (rebuilt lazily & debounced) ---------- */
  const I = M.idx = { songs: [], albums: [], artists: [], genres: [], folders: [], composers: [], byAlbum: {}, byArtist: {}, byFolder: {}, byGenre: {}, byComposer: {}, search: [], version: 0 };
  M.rebuild = M.debounce(function () {
    const songs = Object.values(D.tracks).filter(M.visibleTrack);
    const albums = {}, artists = {}, folders = {}, genres = {}, comps = {};
    const search = [];
    let dirty = false;
    for (const t of songs) {
      const al = M.tAlbum(t), ar = M.tAlbumArtist(t), a1 = M.tArtist(t);
      if (al) { const k = ar + '|' + al; (albums[k] = albums[k] || { key: k, title: al, artist: ar, tracks: [], year: 0, genre: '', added: 0 }).tracks.push(t); }
      for (const name of a1.split(/\s*(?:,|،|&| feat\.? | ft\.? |\/| x )\s*/i)) { const n = name.trim(); if (n) (artists[n] = artists[n] || { name: n, tracks: [] }).tracks.push(t); }
      if (t.folder) (folders[t.folder] = folders[t.folder] || { path: t.folder, name: M.folderName(t.folder.replace(/^saf:/, '')), tracks: [] }).tracks.push(t);
      const g = M.genreOf(t); if (g) (genres[g] = genres[g] || { name: g, tracks: [] }).tracks.push(t);
      const c = M.safe(t.composer); if (c) (comps[c] = comps[c] || { name: c, tracks: [] }).tracks.push(t);
      if (t.sn == null) { t.snt = M.norm(M.tTitle(t)); t.sn = t.snt + ' ' + M.norm(a1 + ' ' + al + ' ' + M.folderName(t.folder)); dirty = true; }
      search.push({ id: t.id, n: t.sn, nt: t.snt });
    }
    for (const k in albums) {
      const a = albums[k];
      a.tracks.sort((x, y) => (x.disc || 1) - (y.disc || 1) || (x.track || 0) - (y.track || 0) || M.cmp(M.tTitle(x), M.tTitle(y)));
      a.year = Math.max(...a.tracks.map(t => t.year || 0)); a.genre = a.tracks.map(M.genreOf).find(Boolean) || '';
      a.added = Math.max(...a.tracks.map(t => t.added || 0));
    }
    Object.assign(I, {
      songs, byAlbum: albums, byArtist: artists, byFolder: folders, byGenre: genres, byComposer: comps, search,
      albums: Object.values(albums).sort((a, b) => M.cmp(a.title, b.title)),
      artists: Object.values(artists).sort((a, b) => M.cmp(a.name, b.name)),
      folders: Object.values(folders).sort((a, b) => M.cmp(a.name, b.name)),
      genres: Object.values(genres).sort((a, b) => b.tracks.length - a.tracks.length),
      composers: Object.values(comps).sort((a, b) => M.cmp(a.name, b.name)),
      version: I.version + 1
    });
    if (dirty) M.save('tracks', 3000);
    I.lyr = Object.keys(D.lyrics).map(id => ({ id, lines: M.parseLrc(D.lyrics[id]).lines.map(l => ({ t: l.t, n: M.norm(l.text), text: l.text })) }));
    M.emit('library');
  }, 80);

  M.albumOf = t => I.byAlbum[M.tAlbumArtist(t) + '|' + M.tAlbum(t)];
  M.sortSongs = function (list, mode) {
    const a = list.slice();
    const cmp = {
      title: (x, y) => M.cmp(M.tTitle(x), M.tTitle(y)),
      artist: (x, y) => M.cmp(M.tArtist(x), M.tArtist(y)) || M.cmp(M.tTitle(x), M.tTitle(y)),
      album: (x, y) => M.cmp(M.tAlbum(x), M.tAlbum(y)) || (x.track || 0) - (y.track || 0),
      added: (x, y) => (y.added || 0) - (x.added || 0),
      plays: (x, y) => (y.plays || 0) - (x.plays || 0) || (y.lastPlayed || 0) - (x.lastPlayed || 0),
      dur: (x, y) => (x.dur || 0) - (y.dur || 0)
    }[mode || 'title'];
    return a.sort(cmp);
  };

  /* ---------- search (normalised, typo tolerant, lyrics aware) ---------- */
  M.searchSongs = function (q, limit) {
    const nq = M.norm(q); if (!nq) return [];
    const toks = nq.split(' ');
    const out = [], seen = new Set();
    for (const s of I.search) {
      if (toks.every(t => s.n.includes(t))) {
        const t = D.tracks[s.id];
        const score = (s.nt.startsWith(nq) ? 0 : 1) + (s.n.startsWith(nq) ? 0 : 1);
        out.push({ t, score }); seen.add(s.id);
      }
    }
    for (const L of I.lyr || []) {
      if (seen.has(L.id) || !D.tracks[L.id] || !M.visibleTrack(D.tracks[L.id])) continue;
      const line = L.lines.find(l => toks.every(t => l.n.includes(t)));
      if (line) { out.push({ t: D.tracks[L.id], score: 3, line }); seen.add(L.id); }
    }
    if (out.length < 3) {
      const long = toks.filter(t => t.length >= 4);
      if (long.length) for (const s of I.search) {
        if (seen.has(s.id)) continue;
        const words = s.n.split(' ');
        if (long.every(tk => words.some(w => M.lev(tk, w.slice(0, tk.length + 2), tk.length >= 8 ? 2 : 1) <= (tk.length >= 8 ? 2 : 1)))) { out.push({ t: D.tracks[s.id], score: 5 }); seen.add(s.id); }
        if (out.length > 60) break;
      }
    }
    out.sort((a, b) => a.score - b.score);
    return out.slice(0, limit || 200);
  };

  /* ---------- favourites, plays, history ---------- */
  M.setFav = function (id, on, fromSystem) {
    if (id && id.startsWith('st:')) { const s = M.stationById(id); if (s) { s.fav = on; M.save('stations'); } }
    else { const t = D.tracks[id]; if (!t) return; t.fav = on; M.save('tracks'); }
    if (!fromSystem && M.P.cur() === id) M.E.setFav(on);
    M.emit('fav', id);
    if (!fromSystem) M.toast(on ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة');
  };
  M.isFav = id => id && id.startsWith('st:') ? !!(M.stationById(id) || {}).fav : !!(D.tracks[id] || {}).fav;
  M.logListen = function (id, ms) {
    const now = Date.now();
    if (id.startsWith('st:')) { D.history.push({ id, t: now, ms, kind: 'radio' }); }
    else {
      const t = D.tracks[id]; if (!t) return;
      if (ms >= 30000 || (t.dur && ms >= t.dur * 0.5)) { t.plays = (t.plays || 0) + 1; t.lastPlayed = now; M.save('tracks', 2000); }
      D.history.push({ id, t: now, ms });
    }
    if (D.history.length > 30000) D.history.splice(0, D.history.length - 30000);
    M.save('history', 3000);
  };
  M.noteContext = function (ctx) {
    if (!ctx || !ctx.type || ctx.type === 'search' || ctx.type === 'songs') return;
    D.recentCtx = D.recentCtx.filter(c => !(c.type === ctx.type && c.key === ctx.key));
    D.recentCtx.unshift({ type: ctx.type, key: ctx.key, t: Date.now() });
    D.recentCtx.length = Math.min(D.recentCtx.length, 20);
    M.save('recentCtx');
  };

  /* ---------- smart local lists ---------- */
  M.topSongs = function (mode, n) {
    if (mode === 'all') return M.sortSongs(I.songs.filter(t => t.plays > 0), 'plays').slice(0, n || 100);
    const from = monthStart(0);
    return rankBy(D.history.filter(h => h.t >= from && !h.id.startsWith('st:')), h => h.id).slice(0, n || 100).map(x => D.tracks[x.k]).filter(t => t && M.visibleTrack(t));
  };
  M.rankDelta = function (id) {
    const prev = rankBy(D.history.filter(h => h.t >= monthStart(-1) && h.t < monthStart(0) && !h.id.startsWith('st:')), h => h.id).map(x => x.k);
    const cur = M.topSongs('month', 100).map(t => t.id);
    const a = cur.indexOf(id), b = prev.indexOf(id);
    if (b < 0 || a < 0) return 0;
    return b - a;
  };
  function monthStart(off) { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + off, 1).getTime(); }
  function rankBy(list, key, weight) {
    const m = {};
    for (const x of list) { const k = key(x); if (k) m[k] = (m[k] || 0) + (weight ? weight(x) : 1); }
    return Object.keys(m).map(k => ({ k, v: m[k] })).sort((a, b) => b.v - a.v);
  }
  M.stats = function (period) {
    const from = period === 'year' ? new Date(new Date().getFullYear(), 0, 1).getTime() : monthStart(0);
    const h = D.history.filter(x => x.t >= from);
    const ms = h.reduce((s, x) => s + (x.ms || 0), 0);
    const songs = h.filter(x => !x.id.startsWith('st:') && D.tracks[x.id]);
    const topSong = rankBy(songs, x => x.id, x => x.ms)[0];
    const topArtist = rankBy(songs, x => M.tArtist(D.tracks[x.id]), x => x.ms)[0];
    const topAlbum = rankBy(songs, x => M.tAlbum(D.tracks[x.id]) ? M.tAlbumArtist(D.tracks[x.id]) + '|' + M.tAlbum(D.tracks[x.id]) : '', x => x.ms)[0];
    return {
      ms, hours: Math.round(ms / 360000) / 10,
      song: topSong && D.tracks[topSong.k], artist: topArtist && topArtist.k, album: topAlbum && I.byAlbum[topAlbum.k],
      topSongs: rankBy(songs, x => x.id, x => x.ms).slice(0, 25).map(x => D.tracks[x.k]).filter(Boolean),
      topArtists: rankBy(songs, x => M.tArtist(D.tracks[x.id]), x => x.ms).slice(0, 10),
      topAlbums: rankBy(songs, x => M.tAlbum(D.tracks[x.id]) ? M.tAlbumArtist(D.tracks[x.id]) + '|' + M.tAlbum(D.tracks[x.id]) : '', x => x.ms).slice(0, 10).map(x => I.byAlbum[x.k]).filter(Boolean)
    };
  };
  function daySeed() { const d = new Date(); return d.getFullYear() * 1000 + d.getMonth() * 40 + d.getDate(); }
  function seeded(arr, seed) { const a = arr.slice(); let s = seed; for (let i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor(s / 233280 * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /** Builds the "picks for you" mixes purely from local listening data. */
  M.picks = function () {
    const out = [], S = I.songs; if (S.length < 4) return out;
    const seed = daySeed();
    const st = M.stats('year');
    const albumTop = rankBy(D.history.filter(h => D.tracks[h.id]), h => { const t = D.tracks[h.id]; return M.tAlbum(t) ? M.tAlbumArtist(t) + '|' + M.tAlbum(t) : ''; })[0];
    const al = albumTop && I.byAlbum[albumTop.k];
    if (al && al.tracks.length >= 2) out.push({ id: 'mix:album', tag: 'أكتر ألبوم بتسمعه', title: al.title, sub: al.artist, tracks: al.tracks.map(t => t.id), album: al.key });
    const month = 30 * 864e5, now = Date.now();
    const missed = S.filter(t => (t.fav || t.plays > 2) && (!t.lastPlayed || now - t.lastPlayed > month));
    if (missed.length >= 4) out.push(mix('mix:missed', 'وحشك تسمعه تاني', 'حاجات كنت بتحبها', seeded(missed, seed).slice(0, 40)));
    let calm = S.filter(t => ['هادي', 'كلاسيك', 'طرب', 'موسيقى تصويرية'].includes(M.genreOf(t)));
    if (calm.length < 4) calm = S.filter(t => t.dur > 240000);
    if (calm.length >= 4) out.push(mix('mix:night', 'مختارات هادية لليل', 'نغمات هادية تريّح دماغك', seeded(calm, seed + 1).slice(0, 40)));
    const quick = S.filter(t => t.dur > 0 && t.dur < 200000);
    if (quick.length >= 4) out.push(mix('mix:quick', 'بداية سريعة ليومك', 'أغاني قصيرة وخفيفة', seeded(quick, seed + 2).slice(0, 30)));
    const arts = (st.topArtists.length ? st.topArtists.map(x => x.k) : I.artists.slice().sort((a, b) => b.tracks.length - a.tracks.length).slice(0, 5).map(a => a.name)).slice(0, 5);
    const taste = S.filter(t => arts.includes(M.tArtist(t)));
    if (taste.length >= 4) out.push(mix('mix:taste', 'محطة على ذوقك', arts.slice(0, 3).join('، '), M.radioOrder(taste).slice(0, 60)));
    if (out.length < 4) out.push(mix('mix:all', 'خليط من مكتبتك', 'اختيارات النهارده', seeded(S, seed + 3).slice(0, 50)));
    return out.slice(0, 6);
    function mix(id, tag, sub, tracks) { return { id, tag, title: tag, sub: sub || [...new Set(tracks.slice(0, 4).map(M.tArtist))].join('، '), tracks: tracks.map(t => t.id) }; }
  };
  /** Shuffle so the same artist never plays twice in a row. */
  M.radioOrder = function (tracks) {
    const pool = M.shuffleArr(tracks.slice()), out = [];
    while (pool.length) {
      const last = out.length ? M.tArtist(out[out.length - 1]) : null;
      let k = pool.findIndex(t => M.tArtist(t) !== last);
      if (k < 0) k = 0;
      out.push(pool.splice(k, 1)[0]);
    }
    return out;
  };
  M.myStation = function () {
    const favs = I.songs.filter(t => t.fav), top = M.sortSongs(I.songs.filter(t => t.plays > 0), 'plays').slice(0, 80);
    const base = M.radioOrder([...new Map(favs.concat(top).map(t => [t.id, t])).values()]);
    const forgotten = M.shuffleArr(I.songs.filter(t => !t.lastPlayed || Date.now() - t.lastPlayed > 60 * 864e5));
    const out = [];
    base.forEach((t, i) => { out.push(t); if ((i + 1) % 4 === 0 && forgotten.length) out.push(forgotten.pop()); });
    if (out.length < 10) return M.radioOrder(I.songs).slice(0, 200).map(t => t.id);
    return [...new Set(out.map(t => t.id))];
  };
  M.oldGems = () => M.shuffleArr(I.songs.filter(t => (t.lastPlayed ? Date.now() - t.lastPlayed > 60 * 864e5 : (t.added && Date.now() - t.added > 60 * 864e5)))).map(t => t.id);
  M.unplayed = () => M.sortSongs(I.songs.filter(t => !t.plays && !t.lastPlayed), 'added');
  M.similarTo = function (t, avoid, n) {
    const g = M.genreOf(t), a = M.tArtist(t), al = M.tAlbum(t), y = t.year || 0;
    const scored = I.songs.filter(x => !avoid.has(x.id)).map(x => {
      let s = Math.random() * 0.8;
      if (M.tArtist(x) === a) s += 3; if (g && M.genreOf(x) === g) s += 2; if (al && M.tAlbum(x) === al) s += 1;
      if (y && x.year && Math.abs(x.year - y) <= 5) s += 1; if (x.fav) s += 0.5;
      return { x, s };
    }).sort((p, q) => q.s - p.s);
    return M.radioOrder(scored.slice(0, n * 2).map(o => o.x)).slice(0, n).map(x => x.id);
  };
  M.decades = function () {
    const ys = {};
    for (const t of I.songs) if (t.year > 1900) ys[t.year] = (ys[t.year] || 0) + 1;
    const out = [], now = new Date().getFullYear();
    for (const y of Object.keys(ys).map(Number).sort((a, b) => b - a)) if (y >= now - 2) out.push({ label: 'أغاني ' + y, f: t => t.year === y });
    const dec = {};
    for (const y in ys) if (+y < now - 2) dec[Math.floor(y / 10) * 10] = 1;
    for (const d of Object.keys(dec).map(Number).sort((a, b) => b - a)) {
      if (d < 1970) { if (!out.find(o => o.label === 'كلاسيكيات قديمة')) out.push({ label: 'كلاسيكيات قديمة', f: t => t.year > 1900 && t.year < 1970 }); }
      else out.push({ label: d === 2000 ? 'الألفينات' : d === 2010 ? 'العشرينات الأولى' : d === 2020 ? 'العشرينات' : ({ 1970: 'السبعينات', 1980: 'التمانينات', 1990: 'التسعينات' }[d] || ('أغاني ' + d)), f: t => t.year >= d && t.year < d + 10 });
    }
    return out;
  };

  /* ---------- playlists ---------- */
  M.playlist = id => D.playlists.find(p => p.id === id);
  M.newPlaylist = function (name, desc, art, folder) {
    const p = { id: 'pl:' + M.uid(), name: M.safe(name) || 'قائمة جديدة', desc: M.safe(desc || ''), art: art || '', items: [], folder: !!folder, parent: '', created: Date.now() };
    D.playlists.unshift(p); M.save('playlists'); M.emit('playlists'); return p;
  };
  M.addToPlaylist = function (pid, ids, force) {
    const p = M.playlist(pid); if (!p) return;
    const dup = ids.filter(id => p.items.includes(id));
    const go = list => { p.items.push(...list); M.save('playlists'); M.emit('playlists'); M.toast(list.length === 1 ? 'اتضافت لـ ' + p.name : 'اتضاف ' + M.songs(list.length) + ' لـ ' + p.name); };
    if (dup.length && !force) {
      M.dialog('الأغنية دي موجودة في القائمة بالفعل', '', [
        ['سيبها زي ما هي', () => { const rest = ids.filter(id => !p.items.includes(id)); if (rest.length) go(rest); }],
        ['ضيفها تاني', () => go(ids)]]);
      return;
    }
    go(ids);
  };
  M.plCoverSrcs = p => p.items.slice(0, 12).map(id => D.tracks[id]).filter(Boolean).map(t => ({ src: M.artUrl(t), key: M.tAlbum(t) || M.tTitle(t), title: M.tTitle(t) })).filter((x, i, a) => a.findIndex(y => y.key === x.key) === i).slice(0, 4);
  M.plCover = (p, w) => p.art ? M.cover({ src: p.art, key: p.id, title: p.name, w }) : (p.items.length >= 1 ? M.mosaic(M.plCoverSrcs(p), p.id, p.name) : M.cover({ key: p.id, title: p.name, w }));

  /* ---------- lyrics (LRC: line + word timing; same timestamp lines = translation / pronunciation) ---------- */
  M.parseLrc = function (text) {
    const lines = [];
    let synced = false;
    const raw = String(text || '').replace(/\r/g, '').split('\n');
    for (const r of raw) {
      const tags = [...r.matchAll(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
      let body = r.replace(/\[[^\]]*\]/g, '').trim();
      if (/^\[(ar|ti|al|by|offset|length|re|ve|au):/i.test(r)) continue;
      const words = [];
      if (/<\d{1,2}:\d{1,2}/.test(body)) {
        const re = /<(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?>([^<]*)/g; let m;
        while ((m = re.exec(body))) words.push({ t: toMs(m[1], m[2], m[3]), w: m[4] });
        body = words.map(w => w.w).join('').trim();
      }
      const bgv = /^\(.*\)$/.test(body);
      if (tags.length) { synced = true; for (const tg of tags) lines.push({ t: toMs(tg[1], tg[2], tg[3]), text: body, words, bg: bgv }); }
      else if (body) lines.push({ t: -1, text: body, words, bg: bgv });
    }
    if (synced) lines.sort((a, b) => a.t - b.t);
    const merged = [];
    for (const l of lines) {
      const prev = merged[merged.length - 1];
      if (synced && prev && prev.t === l.t && l.t >= 0) { if (prev.tr == null) prev.tr = l.text; else if (prev.pr == null) prev.pr = l.text; continue; }
      merged.push(l);
    }
    return { synced, lines: merged.filter(l => l.text || l.tr) };
    function toMs(m, s, f) { f = f || '0'; const frac = f.length === 3 ? +f : f.length === 2 ? +f * 10 : +f * 100; return (+m) * 60000 + (+s) * 1000 + frac; }
  };
})(window.M);
