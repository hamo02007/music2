'use strict';
/* Live radio. The only part of the app that touches the network, and only when the user presses play. */
const RB_HOSTS = ['https://de1.api.radio-browser.info', 'https://nl1.api.radio-browser.info', 'https://at1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info'];

/* Built-in stations. Their live addresses are looked up from an open radio directory the first time they are
   played (with several mirrors as fallbacks) and remembered on the device. */
const PRESETS = [
  { id: 'p-nogoum', name: 'نجوم إف إم', q: ['Nogoum FM'], cc: 'EG', genre: 'أغاني عربي', color: '#E11D48' },
  { id: 'p-9090', name: 'راديو 9090', q: ['Radio 9090', '9090'], cc: 'EG', genre: 'منوعات', color: '#2563EB' },
  { id: 'p-mega', name: 'ميجا إف إم', q: ['Mega FM'], cc: 'EG', genre: 'أغاني', color: '#7C3AED' },
  { id: 'p-nile', name: 'نايل إف إم', q: ['Nile FM'], cc: 'EG', genre: 'أغاني أجنبي', color: '#0EA5E9' },
  { id: 'p-masr', name: 'راديو مصر', q: ['Radio Masr'], cc: 'EG', genre: 'أخبار ومنوعات', color: '#DC2626' },
  { id: 'p-quran', name: 'إذاعة القرآن الكريم', q: ['Quran Cairo', 'Holy Quran', 'Quran'], cc: 'EG', genre: 'قرآن', color: '#059669' },
  { id: 'p-kalthom', name: 'أم كلثوم', q: ['OM Kalthom', 'Om Kalthoum', 'Umm Kulthum'], cc: '', genre: 'طرب', color: '#B45309' },
  { id: 'p-mcd', name: 'مونت كارلو الدولية', q: ['Monte Carlo Doualiya'], cc: '', genre: 'أخبار ومنوعات', color: '#0F766E' },
  { id: 'p-bbc', name: 'بي بي سي عربي', q: ['BBC Arabic'], cc: '', genre: 'أخبار', color: '#991B1B' },
  { id: 'p-sawa', name: 'راديو سوا', q: ['Radio Sawa'], cc: '', genre: 'أغاني', color: '#1D4ED8' },
  { id: 'p-fairuz', name: 'فيروز', q: ['Fairuz'], cc: '', genre: 'طرب', color: '#9333EA' },
  { id: 'p-rotana', name: 'روتانا', q: ['Rotana'], cc: '', genre: 'أغاني خليجي', color: '#BE185D' }
].map(s => Object.assign(s, { preset: true }));

const Radio = {
  user: Store.get('stations', []),
  pstate: Store.get('presetState', {}),
  cache: Store.get('rcache', {}),
  pendingHttp: new Map(), pendingTest: new Map(),

  all(includeHidden) {
    const pre = PRESETS.map(p => Object.assign(p, this.pstate[p.id] || {}));
    const l = this.user.concat(pre);
    return includeHidden ? l : l.filter(s => !s.hidden);
  },
  byId(id) { return this.user.find(s => s.id === id) || PRESETS.find(s => s.id === id) || (this.tmp && this.tmp.id === id ? this.tmp : null); },
  saveUser() { Store.set('stations', this.user); Bus.emit('stations'); },
  setState(st, k, v) {
    if (st.preset) { const s = this.pstate[st.id] || (this.pstate[st.id] = {}); s[k] = v; st[k] = v; Store.set('presetState', this.pstate); Bus.emit('stations'); }
    else { st[k] = v; this.saveUser(); }
  },
  search(q) { const nq = norm(q); if (!nq) return []; return this.all().filter(s => norm(s.name + ' ' + (s.genre || '') + ' ' + (s.country || '') + ' ' + (s.q || []).join(' ')).includes(nq)); },

  artHTML(st, cls = '') {
    if (!st) return Art.html('', '?', cls);
    const c = st.color || `hsl(${hueOf(st.name)} 65% 45%)`;
    const img = st.img ? `<img src="${st.img}" alt="">` : '';
    return `<div class="art ${cls}" style="background:linear-gradient(135deg,${c},color-mix(in srgb,${c} 55%,#000))"><span>${esc(firstLetter(st.name))}</span>${img}</div>`;
  },

  /* ---------- network helpers (via the device, never shown to the user) ---------- */
  http(url) {
    return new Promise(res => {
      const id = uid();
      const t = setTimeout(() => { this.pendingHttp.delete(id); res(null); }, 15000);
      this.pendingHttp.set(id, b => { clearTimeout(t); res(b); });
      N.httpGet(id, url);
    });
  },
  test(url) {
    return new Promise(res => {
      const id = uid();
      const t = setTimeout(() => { this.pendingTest.delete(id); res(false); }, 12000);
      this.pendingTest.set(id, ok => { clearTimeout(t); res(ok); });
      N.testStream(id, url);
    });
  },
  async directory(path) {
    for (const h of RB_HOSTS) {
      const r = await this.http(h + path);
      if (r && r.ok) { try { return JSON.parse(r.body); } catch (_) {} }
    }
    return null;
  },

  async resolve(st, force) {
    const c = this.cache[st.id];
    if (!force && c && c.urls && c.urls.length && now() - c.ts < 7 * 864e5) return c.urls;
    const urls = [];
    for (const q of st.q || [st.name]) {
      const path = `/json/stations/search?name=${encodeURIComponent(q)}${st.cc ? '&countrycode=' + st.cc : ''}&hidebroken=true&order=votes&reverse=true&limit=6`;
      const list = await this.directory(path);
      if (list) for (const x of list) { const u = x.url_resolved || x.url; if (u && !urls.includes(u)) urls.push(u); }
      if (urls.length >= 3) break;
    }
    if (urls.length) { this.cache[st.id] = { urls, ts: now() }; Store.set('rcache', this.cache); }
    return urls.length ? urls : (c && c.urls) || [];
  },

  candidates(st) {
    if (st.preset) { const c = this.cache[st.id]; return c ? c.urls.slice() : []; }
    return [st.u].concat(st.fb || []).filter(Boolean);
  },

  async play(st) {
    if (S.localOnly) return;
    if (!N.online()) { Toast.show(MSG.offline, { icon: 'wifi-off', ms: 4500 }); return; }
    let urls = this.candidates(st);
    let wait = null;
    if (!urls.length) {
      wait = Toast.show(MSG.connecting, { progress: true, sticky: true, icon: 'radio' });
      urls = await this.resolve(st);
    }
    if (!urls.length) { if (wait) wait.close(); Toast.show(MSG.stationDown, { icon: 'radio', ms: 5000 }); return; }
    st._urls = urls; st._try = 0; st._refreshed = false;
    if (wait) wait.close();
    Player.playStation(st, urls[0]);
    this.watch(st);
  },

  watch(st) {
    clearTimeout(this._wd);
    const start = performance.now();
    this._wd = setTimeout(() => {
      const e = Player.curEnt();
      if (e && e.k === 'r' && e.id === st.id && !Player.playing && Player.buffering === true) this.onError(st.id);
      else if (e && e.k === 'r' && e.id === st.id && Player.playing && N.state().st === 2 && performance.now() - start > 14000) this.onError(st.id);
    }, 15000);
  },

  /* tries every backup address automatically before telling the user anything */
  async onError(id) {
    const st = this.byId(id); if (!st) return;
    const e = Player.curEnt(); if (!e || e.k !== 'r' || e.id !== id) return;
    st._try = (st._try || 0) + 1;
    if (st._urls && st._try < st._urls.length) {
      st._url = st._urls[st._try];
      N.replace(0, Player.toNative(e), true);
      this.watch(st);
      return;
    }
    if (st.preset && !st._refreshed) {
      st._refreshed = true;
      const fresh = await this.resolve(st, true);
      const unseen = fresh.filter(u => !(st._urls || []).includes(u));
      if (unseen.length) { st._urls = (st._urls || []).concat(unseen); st._url = st._urls[st._try]; N.replace(0, Player.toNative(e), true); this.watch(st); return; }
    }
    N.pause(); Player.playing = false; Bus.emit('play', false);
    Toast.show(N.online() ? MSG.stationDown : MSG.offline, { icon: N.online() ? 'radio' : 'wifi-off', ms: 5000 });
  },

  adjacent(dir) {
    const l = this.all(), e = Player.curEnt();
    if (!l.length) return;
    let i = e ? l.findIndex(s => s.id === e.id) : -1;
    i = (i + dir + l.length) % l.length;
    this.play(l[i]);
  },

  menu(st) {
    const items = [
      { icon: 'play', label: 'شغّل', fn: () => this.play(st) },
      { icon: st.fav ? 'heart-f' : 'heart', label: st.fav ? 'شيلها من المفضلة' : 'ضيفها للمفضلة', fn: () => this.setState(st, 'fav', !st.fav) },
      { icon: Pins.has('station', st.id) ? 'pin-f' : 'pin', label: Pins.has('station', st.id) ? 'شيل التثبيت' : 'ثبّتها في المكتبة', fn: () => Pins.toggle('station', st.id) },
      null,
      { icon: 'edit', label: 'عدّل المحطة', fn: () => this.edit(st) }
    ];
    if (st.preset) items.push({ icon: 'x', label: 'اخفيها', danger: true, fn: () => { this.setState(st, 'hidden', true); Toast.show('اتخفت، وتقدر ترجّعها من الإعدادات'); } });
    else items.push({ icon: 'trash', label: 'امسح المحطة', danger: true, fn: async () => { if (await Sheet.confirm('المحطة دي هتتمسح من التطبيق.', 'امسحها', true)) { this.user = this.user.filter(x => x !== st); Pins.removeRef('station', st.id); this.saveUser(); } } });
    Sheet.menu({ title: st.name, sub: st.genre || 'راديو' }, items);
  },

  /* add / edit a station: the only screen where an address is ever visible */
  edit(st) {
    const isNew = !st, preset = st && st.preset;
    const draft = st ? { name: st.name, u: preset ? ((this.cache[st.id] || {}).urls || [])[0] || '' : st.u, genre: st.genre || '', country: st.country || '', img: st.img || '' } : { name: '', u: '', genre: '', country: '', img: '' };
    const body = el('div');
    body.innerHTML = `
      <div style="display:flex;justify-content:center;margin:4px 0 14px"><button class="pic tap" aria-label="صورة المحطة" style="width:112px;height:112px;border-radius:22px;overflow:hidden"></button></div>
      <div class="field-l">اسم المحطة</div><div class="field"><input class="f-name" type="text" dir="auto" placeholder="مثلًا: راديو الصبح"></div>
      <div class="field-l">رابط البث</div><div class="field"><input class="f-url" type="url" dir="ltr" placeholder="انسخ رابط البث والصقه هنا" inputmode="url"><button class="paste act" aria-label="لصق" style="color:var(--accent)">${ic('paste')}</button></div>
      <div class="hint f-msg"></div>
      <div class="btns" style="padding-top:0"><button class="btn tap f-test">${ic('play')}جرّب الرابط</button></div>
      <div class="field-l">النوع (اختياري)</div><div class="field"><input class="f-genre" type="text" dir="auto" placeholder="أغاني، أخبار، قرآن..."></div>
      <div class="field-l">البلد (اختياري)</div><div class="field"><input class="f-country" type="text" dir="auto" placeholder="مصر"></div>
      ${!isNew && !preset ? `<div class="menu" style="margin-top:12px"><button class="mi danger f-del">${ic('trash')}<span class="mi-x">امسح المحطة</span></button></div>` : ''}`;
    const $n = $('.f-name', body), $u = $('.f-url', body), $g = $('.f-genre', body), $c = $('.f-country', body), msg = $('.f-msg', body), pic = $('.pic', body);
    $n.value = draft.name; $u.value = draft.u; $g.value = draft.genre; $c.value = draft.country;
    const drawPic = () => {
      pic.innerHTML = draft.img ? `<img src="${draft.img}" style="width:100%;height:100%;object-fit:cover">` : this.artHTML({ name: $n.value || 'راديو', color: st && st.color }, '');
      const a = $('.art', pic); if (a) { a.style.width = '100%'; a.style.height = '100%'; a.style.borderRadius = '22px'; a.style.setProperty('--sz', '100px'); }
    };
    drawPic();
    $n.addEventListener('input', debounce(drawPic, 200));
    pic.onclick = () => { this._imgTarget = d => { draft.img = d; drawPic(); }; N.pickFiles(false, 'img-station'); };
    $('.paste', body).onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) { $u.value = t.trim(); msg.textContent = ''; } } catch (_) { $u.focus(); } };
    const validUrl = u => /^(https?|rtsp|rtmp|icy):\/\/[^\s]+\.[^\s]+/i.test(u) || /^https?:\/\/(\d{1,3}\.){3}\d{1,3}(:\d+)?\//i.test(u);
    const runTest = async () => {
      const u = $u.value.trim();
      if (!validUrl(u)) { msg.className = 'hint f-msg bad-msg'; msg.textContent = MSG.testBad; return false; }
      msg.className = 'hint f-msg'; msg.textContent = 'بنجرّب...';
      const ok = await this.test(u);
      msg.className = 'hint f-msg ' + (ok ? 'ok-msg' : 'bad-msg'); msg.textContent = ok ? MSG.testOk : MSG.testBad;
      return ok;
    };
    $('.f-test', body).onclick = runTest;
    const h = Sheet.open({
      title: isNew ? 'محطة جديدة' : 'تعديل المحطة', body, full: true,
      left: { label: 'إلغاء', fn: x => x.close() },
      right: { label: 'حفظ', bold: true, fn: async x => {
        const name = $n.value.trim(), u = $u.value.trim();
        if (!name) { msg.className = 'hint f-msg bad-msg'; msg.textContent = 'اكتب اسم للمحطة'; $n.focus(); return; }
        if (!validUrl(u)) { msg.className = 'hint f-msg bad-msg'; msg.textContent = MSG.testBad; $u.focus(); return; }
        const dup = this.user.find(s => s !== st && (s.u === u || norm(s.name) === norm(name)));
        if (dup) { msg.className = 'hint f-msg bad-msg'; msg.textContent = 'المحطة دي موجودة عندك بالفعل'; return; }
        if (preset) {
          const c = this.cache[st.id] || { urls: [], ts: now() };
          c.urls = [u].concat(c.urls.filter(x => x !== u)); c.ts = now(); this.cache[st.id] = c; Store.set('rcache', this.cache);
          if (draft.img) this.setState(st, 'img', draft.img);
          x.close(); Toast.show('اتحفظت', { icon: 'check' }); Bus.emit('stations'); return;
        }
        if (isNew) {
          const ns = { id: 'u' + uid(), name, u, fb: [], genre: $g.value.trim(), country: $c.value.trim(), img: draft.img, color: `hsl(${hueOf(name)} 62% 44%)`, user: true, added: now() };
          this.user.unshift(ns);
        } else Object.assign(st, { name, u, genre: $g.value.trim(), country: $c.value.trim(), img: draft.img });
        this.saveUser(); x.close();
        Toast.show(isNew ? 'المحطة اتضافت' : 'اتحفظت', { icon: 'radio' });
      } }
    });
    const del = $('.f-del', body);
    if (del) del.onclick = async () => { if (await Sheet.confirm('المحطة دي هتتمسح من التطبيق.', 'امسحها', true)) { this.user = this.user.filter(x => x !== st); Pins.removeRef('station', st.id); this.saveUser(); h.close(); } };
    if (isNew) setTimeout(() => $n.focus(), 400);
  }
};
Bus.on('nb:http', p => { try { const o = JSON.parse(p); const f = Radio.pendingHttp.get(o.id); if (f) { Radio.pendingHttp.delete(o.id); f(o); } } catch (_) {} });
Bus.on('nb:test', p => { const [id, ok] = String(p).split('|'); const f = Radio.pendingTest.get(id); if (f) { Radio.pendingTest.delete(id); f(ok === '1'); } });

/* =================== Radio tab =================== */
Pages.radio = pg => {
  pg.title = 'الراديو';
  pg.build = body => {
    if (S.localOnly) { body.innerHTML = `<div class="empty">${ic('radio')}<h3>وضع «أغانيك بس» شغّال</h3><div>الراديو متخفي عشان التطبيق مش بيستخدم النت خالص دلوقتي.</div><button class="btn tap lo">اقفل الوضع ده</button></div>`; $('.lo', body).onclick = () => { S.localOnly = false; saveSettings(); App.rebuildTabs(); App.render(pg); }; return; }
    const all = Radio.all(), mine = Radio.user.filter(s => !s.hidden), favs = all.filter(s => s.fav);
    const autos = Lib.genres.slice(0, 6).map(g => ({ key: 'genre:' + g.key, name: 'محطة ' + g.name, h: hueOf(g.key) }))
      .concat(Lib.artists.slice().sort((a, b) => b.songs.length - a.songs.length).slice(0, 4).map(a => ({ key: 'artist:' + a.key, name: 'محطة ' + a.name, h: hueOf(a.key), art: a.art })));
    body.innerHTML = `<div class="offbar"></div>
      <div class="btns" style="padding-top:4px"><button class="btn primary tap add">${ic('plus')}ضيف محطة بنفسك</button></div>` +
      (favs.length ? `<div class="sec">${secH('محطاتك المفضلة')}<div class="shelf">${favs.map(st => card({ k: 'station', id: st.id, artHTML: Radio.artHTML(st, ''), title: st.name, sub: st.genre || 'راديو', cls: 'stc' })).join('')}</div></div>` : '') +
      (mine.length ? `<div class="sec">${secH('محطاتي')}<div class="rows mine">${mine.map(st => `<div class="row" data-id="${st.id}">${Radio.artHTML(st, 'sm')}<div class="rt"><div class="t" dir="auto">${esc(st.name)}</div><div class="s" dir="auto">${esc(st.genre || 'راديو')}${st.country ? ' · ' + esc(st.country) : ''}</div></div><button class="more">${ic('more')}</button></div>`).join('')}</div></div>` : '') +
      `<div class="sec">${secH('محطات جاهزة')}<div class="grid2">${all.filter(s => s.preset).map(st => card({ k: 'station', id: st.id, artHTML: Radio.artHTML(st, ''), title: st.name, sub: st.genre })).join('')}</div></div>` +
      (autos.length ? `<div class="sec">${secH('محطات من أغانيك')}<div class="sec-sub">بتشتغل من غير نت، من الأغاني اللي على جهازك</div><div class="shelf">${autos.map(a => `<div class="card auto" data-key="${esc(a.key)}"><div class="art" style="--h:${a.h};aspect-ratio:1;border-radius:var(--r-card)">${ic('radio')}</div><div class="ct ell" dir="auto">${esc(a.name)}</div></div>`).join('')}</div></div>` : '') +
      `<div class="sec">${secH('دوّر على محطات تانية')}<div class="field" style="margin-inline:var(--side)">${ic('search')}<input class="rq" type="search" dir="auto" placeholder="اكتب اسم محطة أو بلد" enterkeyhint="search"></div><div class="rows rres"></div></div>`;
    const offbar = $('.offbar', body);
    const net = () => { offbar.innerHTML = N.online() ? '' : `<div class="offline">${ic('wifi-off')}<span>${MSG.offline}</span></div>`; };
    net();
    const onl = () => net(); window.addEventListener('online', onl); window.addEventListener('offline', onl);
    pg.cleanup.push(() => { window.removeEventListener('online', onl); window.removeEventListener('offline', onl); });
    $('.add', body).onclick = () => Radio.edit();
    wireCards(body);
    body.addEventListener('click', e => {
      const a = e.target.closest('.card.auto'); if (a) { const c = Collections.get(a.dataset.key); if (c && c.songs.length) Player.playList(c.songs, 0, { shuffle: true }); return; }
    });
    const mineEl = $('.mine', body);
    if (mineEl) {
      mineEl.addEventListener('click', e => { const r = e.target.closest('.row'); if (!r) return; const st = Radio.byId(r.dataset.id); if (e.target.closest('.more')) return Radio.menu(st); Radio.play(st); });
      onLongPress(mineEl, '.row', r => Radio.menu(Radio.byId(r.dataset.id)));
    }
    const rq = $('.rq', body), rres = $('.rres', body);
    let seq = 0;
    rq.addEventListener('keydown', async e => {
      if (e.key !== 'Enter') return;
      rq.blur();
      const q = rq.value.trim(); if (!q) return;
      if (!N.online()) { rres.innerHTML = `<div class="offline">${ic('wifi-off')}<span>${MSG.offline}</span></div>`; return; }
      const my = ++seq;
      rres.innerHTML = `<div class="g-f" style="padding-inline:var(--side)">بندوّر...</div>`;
      const list = await Radio.directory(`/json/stations/search?name=${encodeURIComponent(q)}&hidebroken=true&order=votes&reverse=true&limit=30`);
      if (my !== seq) return;
      const found = (list || []).filter(x => x.url_resolved || x.url).slice(0, 30);
      if (!found.length) { rres.innerHTML = `<div class="g-f" style="padding-inline:var(--side)">ملقيناش محطات بالاسم ده</div>`; return; }
      rres.innerHTML = found.map((x, i) => `<div class="row" data-i="${i}">${Radio.artHTML({ name: x.name }, 'sm')}<div class="rt"><div class="t" dir="auto">${esc(x.name.trim())}</div><div class="s" dir="auto">${esc([x.country, (x.tags || '').split(',')[0]].filter(Boolean).join(' · '))}</div></div><button class="act addst" aria-label="ضيفها">${ic('plus')}</button></div>`).join('');
      rres.onclick = ev => {
        const r = ev.target.closest('.row'); if (!r) return;
        const x = found[+r.dataset.i]; const u = x.url_resolved || x.url;
        const st = { id: 'rb' + hash(u), name: x.name.trim(), u, fb: x.url && x.url !== u ? [x.url] : [], genre: (x.tags || '').split(',')[0] || '', country: x.country || '', color: `hsl(${hueOf(x.name)} 62% 44%)`, user: true };
        if (ev.target.closest('.addst')) {
          if (Radio.user.some(s => s.u === u)) return Toast.show('المحطة دي موجودة عندك بالفعل');
          Radio.user.unshift(Object.assign(st, { id: 'u' + uid(), added: now() })); Radio.saveUser(); Toast.show('المحطة اتضافت لمحطاتك', { icon: 'radio' });
          return;
        }
        Radio.tmp = st; Radio.play(st);
      };
    });
  };
  pg.cleanup.push(Bus.on('stations', () => { if (App.top() === pg) App.render(pg); else pg.dirty = true; }));
};
