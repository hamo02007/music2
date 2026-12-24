/* Radio: bundled stations (assets/stations.json), user stations, silent fallback, offline-aware UI,
   plus endless local "stations" built from the user's own songs (work in airplane mode). */
'use strict';
(function (M) {
  const { h, icon } = M;
  const D = M.data, P = M.P, I = M.idx;
  const GENRE_MAP = [[/quran|قرآن|قران|relig|ديني/i, 'قرآن'], [/news|أخبار|اخبار|talk/i, 'أخبار'], [/ambient|downtempo|chill|calm|lounge|هادي/i, 'هادي'], [/class|كلاسيك|طرب/i, 'كلاسيك'], [/arab|عربي|hits/i, 'عربي']];
  const COUNTRY = { EG: 'مصر', SA: 'السعودية', AE: 'الإمارات', US: 'أمريكا', GB: 'بريطانيا', FR: 'فرنسا', LB: 'لبنان', MA: 'المغرب', JO: 'الأردن', KW: 'الكويت', QA: 'قطر', DE: 'ألمانيا' };

  M.stationById = id => { const k = id && id.startsWith('st:') ? id.slice(3) : id; return D.stations.find(s => s.id === k); };
  M.stName = s => s ? M.safe(s.userName || s.name) || 'محطة راديو' : '';
  M.stCat = s => { const g = (s.userGenre || s.genre || '') + ' ' + (s.language === 'ar' ? 'عربي' : ''); for (const [re, l] of GENRE_MAP) if (re.test(g)) return l; return s.language && s.language !== 'ar' ? 'أجنبي' : (s.userGenre ? M.safe(s.userGenre) : 'عربي'); };
  M.stSub = s => { if (!s) return ''; const c = COUNTRY[s.country] || ''; return [c, M.stCat(s)].filter(Boolean).join(' • '); };
  M.stationCover = (s, w) => M.cover({ src: s.userArt || (s.artwork ? '/' + s.artwork : ''), key: s.id + (s.accentColor || ''), title: M.stName(s), w });
  M.liveStations = () => D.stations.filter(s => !s.hidden).sort((a, b) => (b.user ? 1 : 0) - (a.user ? 1 : 0) || (b.added || 0) - (a.added || 0));
  M.quickStations = () => { const l = M.liveStations(); const fav = l.filter(s => s.fav); const rec = l.filter(s => s.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed); return [...new Set(rec.concat(fav))].slice(0, 3); };
  M.searchStations = q => { const nq = M.norm(q); if (!nq) return []; const toks = nq.split(' '); return M.liveStations().filter(s => { const n = M.norm(M.stName(s) + ' ' + M.stSub(s) + ' ' + (s.genre || '') + ' ' + (s.userGenre || '') + ' ' + (COUNTRY[s.country] || '')); return toks.every(t => n.includes(t)); }); };
  M.stationCats = () => { const seen = {}; M.liveStations().forEach(s => { seen[M.stCat(s)] = 1; }); return Object.keys(seen).map(k => ({ key: k, label: k })); };

  /** First run: copy bundled stations into the local DB (never overwrite user edits on updates). */
  M.loadStations = async function () {
    let bundled = [];
    try { const r = await fetch('/assets/stations.json'); if (!r.ok) throw 0; bundled = await r.json(); }
    catch (e) { try { bundled = await (await fetch('../stations.json')).json(); } catch (e2) { bundled = []; } }
    let changed = false;
    for (const b of bundled) {
      const ex = D.stations.find(s => s.id === b.id);
      if (!ex) { D.stations.push(Object.assign({}, b, { preset: true, fav: false, hidden: false, added: 0 })); changed = true; }
      else if (ex.preset) { // refresh technical data, keep user customisation
        ['streamUrl', 'fallbackUrls', 'codec', 'bitrateKbps', 'artwork', 'accentColor', 'genre', 'country', 'language', 'name'].forEach(k => { if (!ex.userUrl || (k !== 'streamUrl' && k !== 'fallbackUrls')) ex[k] = b[k]; });
        changed = true;
      }
    }
    D.stations.forEach(s => { s.streamUrl = (s.streamUrl || '').replace(/^\[/, ''); s.fallbackUrls = (s.fallbackUrls || []).map(u => String(u).replace(/^\[/, '')).filter(u => /^https?:\/\//i.test(u)); });
    D.stations = D.stations.filter(s => /^https?:\/\//i.test(s.streamUrl) || s.user);
    if (changed) M.save('stations');
    M.emit('stations');
  };

  M.stationRow = function (s, before) {
    const playing = P.cur() === 'st:' + s.id;
    const cov = M.stationCover(s, 56); cov.style.borderRadius = '12px';
    if (playing) cov.append(h('span.eq', null, M.eqbars(P.playing)));
    const status = playing ? h('small.status', null, P.buffering ? 'بنجهّز البث...' : P.playing ? 'شغّالة مباشر' : 'متوقفة') : h('small.ell', null, M.stSub(s));
    const star = h('button.more', { 'aria-label': 'المفضلة', on: { click: e => { e.stopPropagation(); M.setFav('st:' + s.id, !s.fav); } } }, icon(s.fav ? 'starf' : 'star', s.fav ? 'acc' : ''));
    const row = h('div.row', { role: 'button', 'data-st': s.id, style: { height: '72px' } }, cov, h('div.tx', null, h('b.ell.bidi', { style: { fontWeight: 600 } }, M.stName(s)), status),
      h('div.tr', null, star, h('button.more', { 'aria-label': 'خيارات', on: { click: e => { e.stopPropagation(); stationMenu(s); } } }, icon('more'))));
    row.addEventListener('click', () => { before && before(); M.haptic(); P.playStation(s); });
    return M.swipeRow(row, { startLabel: 'شغّل', start: () => P.playStation(s), end: [[s.user ? 'حذف' : 'إخفاء', s.user ? 'trash' : 'eyeoff', '#FF3B30', () => removeStation(s)]] });
  };
  function removeStation(s) {
    if (s.user) { const at = D.stations.indexOf(s); D.stations.splice(at, 1); M.toast('اتمسحت المحطة', [['تراجع', () => { D.stations.splice(at, 0, s); M.save('stations'); M.emit('stations'); }]], 4000); }
    else { s.hidden = true; M.toast('اتخفت المحطة', [['تراجع', () => { s.hidden = false; M.save('stations'); M.emit('stations'); }]], 4000); }
    M.save('stations'); M.emit('stations');
  }
  function stationMenu(s) {
    M.sheet({ title: M.stName(s), options: [
      { icon: 'play', label: 'تشغيل دلوقتي', fn: () => P.playStation(s) },
      { icon: 'pin', label: s.fav ? 'شيلها من المثبّتة فوق' : 'تثبيت في الأعلى', fn: () => M.setFav('st:' + s.id, !s.fav) },
      { icon: 'library', label: 'تثبيت في المكتبة', fn: () => M.togglePin('station', 'st:' + s.id) },
      { icon: 'edit', label: 'تعديل الاسم والصورة', fn: () => M.stationEditor(s) },
      { icon: s.user ? 'trash' : 'eyeoff', label: s.user ? 'حذف المحطة' : 'إخفاء المحطة', danger: true, fn: () => removeStation(s) }] });
  }

  /* ---------------- Radio tab ---------------- */
  let mode = 'live', filter = 'all', query = '';
  M.radioMode = m => { mode = m; const pg = M.shell.stacks.radio && M.shell.stacks.radio[0]; pg && pg.refresh(); };
  M.radioFilter = k => { mode = 'live'; filter = k; const pg = M.shell.stacks.radio && M.shell.stacks.radio[0]; pg && pg.refresh(); };
  M.roots.radio = () => M.page({
    title: 'الراديو',
    actions: [h('button.cbtn.glass.acc', { 'aria-label': 'ضيف محطة', on: { click: () => M.addSheet('radio') } }, icon('plus'))],
    subs: [['stations', pg => pg.refresh()], ['library', pg => mode === 'local' && pg.refresh()], ['radio', pg => updateStatus(pg)], ['state', pg => updateStatus(pg)], ['fav', pg => mode === 'live' && pg.refresh()]],
    onShow: () => { if (mode === 'live' && !M.online()) M.offlineBanner(true); },
    build(body, pg) {
      const inp = h('input', { type: 'search', placeholder: 'دوّر في محطات الراديو', value: query });
      const clr = h('button.clr' + (query ? '' : '.hidden'), { 'aria-label': 'مسح', on: { click: () => { query = ''; pg.refresh(); } } }, icon('close'));
      body.append(h('div.sfield', null, icon('search'), inp, clr));
      const seg = h('div.seg', { style: { marginTop: '10px' } });
      [['live', 'مباشر'], ['local', 'من أغانيك']].forEach(([k, l]) => seg.append(h('button' + (mode === k ? '.on' : ''), { on: { click: () => { mode = k; pg.refresh(); } } }, l)));
      body.append(seg);
      const out = h('div');
      body.append(out);
      inp.addEventListener('input', M.debounce(() => { query = inp.value; clr.classList.toggle('hidden', !query); draw(); }, 100));
      const draw = () => { M.clear(out); mode === 'live' ? live(out, pg) : local(out); };
      draw();
    }
  });
  function updateStatus(pg) { if (mode !== 'live') return; M.$$('[data-st]', pg.el).forEach(r => { const s = M.stationById(r.dataset.st); if (!s) return; const n = M.stationRow(s); r.parentNode.replaceWith(n); }); M.$$('.stcard', pg.el).forEach(c => { const b = c.querySelector('.livebadge i'); if (b) b.style.display = P.cur() === c.dataset.id && P.playing ? '' : 'none'; }); }
  function live(out, pg) {
    let list = M.liveStations();
    if (query) list = M.searchStations(query);
    const cats = ['all', 'fav'].concat([...new Set(M.liveStations().map(M.stCat))]);
    const chips = h('div.chips', { style: { marginTop: '12px' } });
    cats.forEach(k => { if (k === 'fav' && !M.liveStations().some(s => s.fav)) return; chips.append(h('button.chip' + (filter === k ? '.on' : ''), { on: { click: () => { filter = k; pg.refresh(); } } }, k === 'all' ? 'الكل' : k === 'fav' ? 'المفضلة' : k)); });
    out.append(chips);
    if (filter === 'fav') list = list.filter(s => s.fav); else if (filter !== 'all') list = list.filter(s => M.stCat(s) === filter);
    const pinned = list.filter(s => s.fav);
    if (pinned.length && !query) {
      const row = h('div.hscroll');
      pinned.forEach(s => {
        const [c1, c2] = M.toneFor(s.id);
        const bg = s.accentColor ? 'linear-gradient(135deg,' + s.accentColor + ',color-mix(in srgb,' + s.accentColor + ' 45%, #000))' : 'linear-gradient(135deg,' + c1 + ',' + c2 + ')';
        const on = P.cur() === 'st:' + s.id && P.playing;
        row.append(h('button.stcard', { 'data-id': 'st:' + s.id, style: { background: bg }, on: { click: () => P.playStation(s) } }, M.stationCover(s), h('span.livebadge', null, h('i', { style: { display: on ? '' : 'none' } }), 'مباشر'), h('div', null, h('b.ell.bidi', null, M.stName(s)), h('small', null, M.stSub(s)))));
      });
      out.append(h('div.sec', { style: { marginTop: '18px' } }, M.secHead('محطاتك المثبّتة'), row));
    }
    const box = h('div.list');
    list.forEach(s => box.append(M.stationRow(s)));
    out.append(h('div.sec', { style: { marginTop: '18px' } }, M.secHead('كل المحطات الجاهزة والمضافة'), list.length ? box : h('p.small-note', null, query ? 'مفيش محطة بالاسم ده' : 'مفيش محطات هنا')));
    if (!M.online()) M.offlineBanner(true);
  }
  function local(out) {
    const S = I.songs;
    if (!S.length) { out.append(M.emptyState('radio', 'محطاتك من أغانيك', 'ضيف أغاني وهنعملك محطات شغّالة من غير نت', h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => M.addSongs() } }, 'اختار أغاني')))); return; }
    const card = (title, sub, grad, fn) => h('button.gcard', { style: { background: grad, height: '110px', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-end' }, on: { click: fn } }, h('span', null, title), h('small', { style: { fontWeight: 500, opacity: .85, fontSize: '13px' } }, sub));
    const g = h('div.ggrid', { style: { marginTop: '16px' } });
    const nq = M.norm(query);
    const ok = t => !nq || M.norm(t).includes(nq);
    if (ok('محطة لكل الجو')) g.append(card('محطة لكل الجو', 'كل مكتبتك من غير ما يتكرر نفس الفنان ورا بعض', 'linear-gradient(135deg,var(--acc2),var(--acc))', () => P.playList(M.radioOrder(S).map(t => t.id), 0, { type: 'mix', key: 'allmood' }, { restart: true, shuffle: false })));
    const favs = S.filter(t => t.fav);
    if (favs.length && ok('محطة المفضلة')) g.append(card('محطة المفضلة', M.songs(favs.length), 'linear-gradient(135deg,#f59e0b,#ef4444)', () => P.playList(M.radioOrder(favs).map(t => t.id), 0, { type: 'fav', key: 'fav' }, { restart: true, shuffle: false })));
    out.append(g);
    if (I.genres.length) {
      const gg = h('div.ggrid');
      I.genres.filter(x => ok(x.name)).forEach(x => { const [c1, c2] = M.toneFor('g' + x.name); gg.append(card('محطة ' + x.name, M.songs(x.tracks.length), 'linear-gradient(135deg,' + c1 + ',' + c2 + ')', () => P.playList(M.radioOrder(x.tracks).map(t => t.id), 0, { type: 'genre', key: x.name }, { restart: true, shuffle: false }))); });
      out.append(h('div.sec', null, M.secHead('محطات حسب النوع'), gg));
    }
    // smart stations with simple touch rules
    const smart = (D.smart = D.smart || JSON.parse(localStorage.getItem('musicy.smart') || '[]'));
    const box = h('div');
    smart.forEach((r, i) => box.append(h('div.row', { role: 'button', on: { click: () => { const l = smartTracks(r); if (!l.length) { M.toast('مفيش أغاني بالشروط دي دلوقتي'); return; } P.playList(M.radioOrder(l).map(t => t.id), 0, { type: 'mix', key: 'smart' + i }, { restart: true, shuffle: false }); } } },
      M.cover({ key: 'smart' + r.name, title: r.name, w: 48 }), h('div.tx', null, h('b.ell', null, r.name), h('small.ell', null, smartDesc(r))),
      h('div.tr', null, h('button.more', { 'aria-label': 'حذف', on: { click: e => { e.stopPropagation(); smart.splice(i, 1); localStorage.setItem('musicy.smart', JSON.stringify(smart)); M.radioMode('local'); } } }, icon('trash'))))));
    out.append(h('div.sec', null, M.secHead('محطات ذكية بقواعد بسيطة', null, h('button.lnk', { on: { click: smartBuilder } }, 'محطة جديدة')), box, smart.length ? null : h('p.small-note', null, 'اعمل محطة دايمة باختيارات بسيطة: نوع معيّن، المفضلة بس، أو أغاني مسمعتهاش من فترة.')));
  }
  function smartTracks(r) {
    return I.songs.filter(t => (!r.genre || M.genreOf(t) === r.genre) && (!r.fav || t.fav) && (!r.old || !t.lastPlayed || Date.now() - t.lastPlayed > 30 * 864e5) && (!r.artist || M.tArtist(t) === r.artist));
  }
  function smartDesc(r) { return [r.genre, r.artist, r.fav ? 'المفضلة بس' : '', r.old ? 'مسمعتهاش من فترة' : ''].filter(Boolean).join(' + ') || 'كل الأغاني'; }
  function smartBuilder() {
    const r = { name: '', genre: '', artist: '', fav: false, old: false };
    const name = h('input', { placeholder: 'اسم المحطة' });
    const gch = h('div.chips', { style: { flexWrap: 'wrap', padding: '0 18px' } });
    const drawG = () => { M.clear(gch); [''].concat(I.genres.map(g => g.name)).forEach(g => gch.append(h('button.chip' + (r.genre === g ? '.on' : ''), { on: { click: () => { r.genre = g; drawG(); } } }, g || 'أي نوع'))); };
    drawG();
    const rowSw = (l, k) => h('div.setrow', null, h('span.l', null, l), M.sw(r[k], v => { r[k] = v; }));
    M.sheet({ title: 'محطة ذكية جديدة', body: h('div', null, h('div.field', null, h('div.in', null, name)), h('div.field', null, h('label', null, 'النوع')), gch,
      h('div.card', { style: { margin: '12px 18px' } }, rowSw('المفضلة بس', 'fav'), rowSw('أغاني مسمعتهاش من فترة', 'old')),
      h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => { r.name = M.safe(name.value) || smartDesc(r); const smart = D.smart || []; smart.push(r); D.smart = smart; localStorage.setItem('musicy.smart', JSON.stringify(smart)); M.closeSheet(); M.radioMode('local'); M.toast('اتعملت المحطة'); } } }, 'حفظ'))) });
  }

  /* ---------------- add / edit station ---------------- */
  M.stationEditor = function (s, prefillName) {
    const editing = !!s;
    const name = h('input', { placeholder: 'إذاعتي المفضلة', value: editing ? M.stName(s) : (prefillName || '') });
    const url = h('input', { placeholder: 'الصق رابط البث هنا', inputmode: 'url', dir: 'ltr', value: editing ? (s.userUrl || s.streamUrl || '') : '' });
    let genre = editing ? (s.userGenre || '') : '', art = editing ? (s.userArt || '') : '';
    const status = h('div', { style: { minHeight: '22px', margin: '4px 22px', fontSize: '14px', fontWeight: 600 }, 'aria-live': 'polite' });
    const paste = h('button.minibtn.ghost', { on: { click: async () => {
      let t = '';
      try { t = M.isNative ? M.native.getClipboard() : await navigator.clipboard.readText(); } catch (e) {}
      if (t) { url.value = t.trim(); status.textContent = ''; } else M.toast('مفيش حاجة منسوخة');
    } } }, 'لصق');
    const chips = h('div.chips', { style: { flexWrap: 'wrap', padding: '0 18px' } });
    const drawChips = () => { M.clear(chips); ['عربي', 'مصر', 'قرآن', 'هادي', 'أخبار', 'كلاسيك', 'أجنبي'].forEach(g => chips.append(h('button.chip' + (genre === g ? '.on' : ''), { on: { click: () => { genre = genre === g ? '' : g; drawChips(); } } }, g))); };
    drawChips();
    const custom = h('input', { placeholder: 'أو اكتب وصف قصير', value: ['عربي', 'مصر', 'قرآن', 'هادي', 'أخبار', 'كلاسيك', 'أجنبي'].includes(genre) ? '' : genre });
    const artBtn = h('button.minibtn.ghost', { on: { click: () => M.pickImage(u => { art = u; artBtn.textContent = 'تم ✓'; }) } }, art ? 'غيّر الصورة' : 'اختار صورة');
    const test = h('button.bigbtn', { on: { click: async () => {
      const u = url.value.trim();
      if (!/^https?:\/\/\S+$/i.test(u)) { status.style.color = '#FF3B30'; status.textContent = 'الرابط ده مش شغال دلوقتي، اتأكد منه وجرّب تاني'; return; }
      status.style.color = 'var(--t2)'; status.textContent = 'بنجرّب المحطة...';
      const ok = await M.E.testStream(u);
      status.style.color = ok ? '#34C759' : '#FF3B30';
      status.textContent = ok ? '✓ شغالة تمام' : 'الرابط ده مش شغال دلوقتي، اتأكد منه وجرّب تاني';
    } } }, icon('radio'), 'جرّب المحطة');
    const save = h('button.bigbtn.pri', { on: { click: () => {
      const u = url.value.trim();
      if (!M.safe(name.value)) { status.style.color = '#FF3B30'; status.textContent = 'اكتب اسم المحطة'; return; }
      if (!/^https?:\/\/\S+$/i.test(u)) { status.style.color = '#FF3B30'; status.textContent = 'الرابط ده مش شغال دلوقتي، اتأكد منه وجرّب تاني'; return; }
      const g = custom.value.trim() || genre;
      if (editing) {
        s.userName = M.safe(name.value); s.userGenre = g; s.userArt = art;
        if (u !== s.streamUrl) { if (s.preset) s.userUrl = u; s.fallbackUrls = s.preset && !s.userUrl ? s.fallbackUrls : (u === s.streamUrl ? s.fallbackUrls : [s.streamUrl].concat(s.fallbackUrls || []).filter(x => x && x !== u).slice(0, 3)); s.streamUrl = u; }
        M.toast('اتحفظت التعديلات');
      } else {
        D.stations.unshift({ id: 'u-' + M.uid(), user: true, name: M.safe(name.value), userGenre: g, userArt: art, streamUrl: u, fallbackUrls: [], country: genre === 'مصر' ? 'EG' : '', language: ['أجنبي'].includes(genre) ? 'en' : 'ar', fav: false, hidden: false, added: Date.now() });
        M.toast('اتضافت المحطة لقائمة الراديو');
      }
      M.save('stations'); M.emit('stations'); M.closeSheet();
      if (P.isRadio() && editing && P.cur() === 'st:' + s.id) { M.E.updateQueue(P.items(), P.index); M.emit('track'); }
    } } }, icon('check'), 'حفظ المحطة');
    M.sheet({ title: editing ? 'تعديل المحطة' : 'محطة راديو جديدة', body: h('div', null,
      h('div.field', null, h('label', null, 'اسم المحطة'), h('div.in', null, name)),
      h('div.field', null, h('label', null, 'رابط البث'), h('div.in', null, url, paste)),
      h('div.field', null, h('label', null, 'النوع أو البلد (اختياري)')), chips,
      h('div.field', null, h('div.in', null, custom)),
      h('div.field', null, h('label', null, 'صورة المحطة (اختياري)'), h('div.in', null, icon('image'), h('span', { style: { flex: 1, color: 'var(--t2)' } }, 'لو سبتها فاضية هنعملها بطاقة أنيقة'), artBtn)),
      status,
      h('div.btnrow', null, test, save),
      editing ? null : h('button.opt', { style: { justifyContent: 'center', color: 'var(--acc)', marginTop: '8px' }, on: { click: () => { M.closeSheet(); M.importStations(); } } }, icon('download'), 'استيراد قائمة محطات جاهزة')) });
  };

  /* ---------------- import playlists of stations (m3u / pls / json — never named in the UI) ---------------- */
  M.importStations = function () {
    M.pickText((text) => {
      const found = parseStations(text || '');
      const known = new Set(D.stations.map(s => s.streamUrl));
      let n = 0;
      for (const f of found) {
        if (known.has(f.url)) continue;
        known.add(f.url);
        D.stations.push({ id: 'u-' + M.uid(), user: true, name: M.safe(f.name) || 'محطة راديو', userGenre: f.genre || '', streamUrl: f.url, fallbackUrls: f.fallback || [], country: f.country || '', language: f.language || '', fav: false, hidden: false, added: Date.now(), accentColor: f.accentColor || '' });
        n++;
      }
      M.save('stations'); M.emit('stations');
      M.toast(n ? (n === 1 ? 'تمت إضافة محطة راديو جديدة' : 'تمت إضافة ' + n + ' محطة راديو جديدة') : 'المحطات دي موجودة عندك بالفعل');
    });
  };
  function parseStations(text) {
    const out = [];
    const tr = text.trim();
    try {
      const j = JSON.parse(tr);
      (Array.isArray(j) ? j : (j.stations || [])).forEach(o => { const url = o.streamUrl || o.url || o.url_resolved || o.stream; if (/^https?:/i.test(url || '')) out.push({ name: o.name || o.title, url: String(url).replace(/^\[/, ''), fallback: (o.fallbackUrls || []).filter(u => /^https?:/i.test(u)), genre: o.genre || o.tags || '', country: o.country || o.countrycode || '', language: o.language || '', accentColor: o.accentColor || '' }); });
      return out;
    } catch (e) {}
    if (/\[playlist\]/i.test(tr)) {
      const files = {}, titles = {};
      tr.split(/\r?\n/).forEach(l => { let m; if ((m = l.match(/^File(\d+)=(.+)$/i))) files[m[1]] = m[2].trim(); if ((m = l.match(/^Title(\d+)=(.+)$/i))) titles[m[1]] = m[2].trim(); });
      Object.keys(files).forEach(k => /^https?:/i.test(files[k]) && out.push({ name: titles[k], url: files[k] }));
      return out;
    }
    let pendingName = '';
    tr.split(/\r?\n/).forEach(l => {
      l = l.trim();
      if (/^#EXTINF/i.test(l)) { pendingName = l.split(',').slice(1).join(',').trim(); return; }
      if (/^https?:\/\//i.test(l)) { out.push({ name: pendingName, url: l }); pendingName = ''; }
    });
    return out;
  }
  M.parseStations = parseStations;
})(window.M);
