'use strict';
/* =================== shared bits =================== */
function card(o) {
  return `<div class="card ${o.cls || ''}" data-k="${esc(o.k || '')}" data-id="${esc(o.id || '')}">${o.artHTML || Art.html(o.art, o.name || o.title, '', o.round)}` +
    `<div class="ct ell" dir="auto">${esc(o.title)}</div>${o.sub != null ? `<div class="cs ell" dir="auto">${esc(o.sub)}</div>` : ''}</div>`;
}
function navRow(icon, label, extra = '') { return `<div class="row nav" data-nav="${esc(extra)}">${ic(icon, 'lead')}<div class="rt"><div class="t">${esc(label)}</div></div>${ic('chev', 'chev flip')}</div>`; }
function secH(title, link) { return `<div class="sec-h${link ? ' link' : ''}" ${link ? `data-link="${esc(link)}"` : ''}><span>${esc(title)}</span>${link ? ic('chev', 'flip') : ''}</div>`; }
function playBtns(extra = '') { return `<div class="btns"><button class="btn tap b-play">${ic('play')}تشغيل</button><button class="btn tap b-shuf">${ic('shuffle')}عشوائي</button>${extra}</div>`; }
function wirePlayBtns(root, songsFn, ctx) {
  const p = $('.b-play', root), s = $('.b-shuf', root);
  if (p) p.onclick = () => { const l = songsFn(); if (l.length) Player.playList(l, 0, { ctx }); };
  if (s) s.onclick = () => { const l = songsFn(); if (l.length) Player.playList(l, 0, { shuffle: true, ctx }); };
}
function albumCards(list) { return list.map(a => card({ k: 'album', id: a.key, art: a.art, title: a.title, sub: a.artist })).join(''); }
function wireCards(root) {
  root.addEventListener('click', e => {
    const c = e.target.closest('.card'); if (!c) return;
    const k = c.dataset.k, id = c.dataset.id;
    if (k === 'album') App.go('album', { key: id });
    else if (k === 'artist') App.go('artist', { key: id });
    else if (k === 'playlist') App.go('playlist', { id });
    else if (k === 'coll') App.go('collection', { key: id });
    else if (k === 'station') { const st = Radio.byId(id); if (st) Radio.play(st); }
    else if (k === 'song') { const s = Lib.byId.get(id); if (s) Player.playList([s], 0); }
  });
  onLongPress(root, '.card', c => {
    const k = c.dataset.k, id = c.dataset.id;
    if (k === 'album') { const a = Lib.albumByKey.get(id); if (a) Menus.album(a); }
    else if (k === 'artist') { const a = Lib.artistByKey.get(id); if (a) Menus.artist(a); }
    else if (k === 'song') { const s = Lib.byId.get(id); if (s) Menus.song(s); }
    else if (k === 'station') { const st = Radio.byId(id); if (st) Radio.menu(st); }
  });
}
function emptyLib(body) {
  const granted = N.hasPerm();
  body.innerHTML = `<div class="empty">${ic('note')}<h3>مكتبتك لسه فاضية</h3><div>${granted ? 'ضيف أغانيك من الجهاز وهتلاقيها هنا على طول.' : MSG.noPerm}</div>
    <button class="btn primary tap e-scan">${granted ? 'دوّر على أغاني الجهاز' : 'اسمح بالوصول للأغاني'}</button>
    <button class="btn tap e-pick" style="margin-top:4px">اختار ملفات بنفسك</button></div>`;
  $('.e-scan', body).onclick = () => granted ? Scan.run(true) : N.askPerm();
  $('.e-pick', body).onclick = () => N.pickFiles(true, 'files');
}

/* =================== collections (mixes, genres, decades...) =================== */
const Collections = {
  dayMix() {
    const seed = new Date().toDateString();
    const fav = Lib.favSongs(), most = Lib.mostPlayed(40);
    const pool = [...new Set(fav.concat(most))];
    const rnd = Lib.songs.slice().sort((a, b) => hash(seed + a.id) - hash(seed + b.id));
    const list = [...new Set(pool.slice(0, 30).concat(rnd.slice(0, 50)))];
    return list.sort((a, b) => hash(seed + 'x' + a.id) - hash(seed + 'x' + b.id)).slice(0, 60);
  },
  get(key) {
    const [kind, v] = key.split(':');
    if (kind === 'day') return { title: 'خلطة النهارده', sub: 'متجمّعة من مكتبتك', songs: this.dayMix() };
    if (kind === 'most') return { title: 'أكتر حاجة بتسمعها', sub: 'حسب سماعك', songs: Lib.mostPlayed(100) };
    if (kind === 'recent') return { title: 'اتضافت جديد', sub: 'آخر الأغاني في مكتبتك', songs: Lib.recentlyAdded(100) };
    if (kind === 'forgot') return { title: 'رجّعلها تاني', sub: 'أغاني بتحبها وبقالك فترة مسمعتهاش', songs: Playlists.smart({ by: 'forgot' }) };
    if (kind === 'never') return { title: 'لسه مسمعتهاش', sub: 'أغاني في مكتبتك مستنياك', songs: Playlists.smart({ by: 'never' }) };
    if (kind === 'artist') { const a = Lib.artistByKey.get(v); return a ? { title: 'على مزاج ' + a.name, sub: nSongs(a.songs.length), songs: a.songs.slice().sort((x, y) => Lib.played(y.id) - Lib.played(x.id)) } : null; }
    if (kind === 'genre') { const g = Lib.genres.find(x => x.key === v); return g ? { title: g.name, sub: nSongs(g.songs.length), songs: g.songs } : null; }
    if (kind === 'decade') { const d = Lib.decades.find(x => String(x.key) === v); return d ? { title: d.name, sub: nSongs(d.songs.length), songs: d.songs } : null; }
    return null;
  },
  mixes() {
    const out = [];
    if (Lib.songs.length) out.push({ key: 'day', title: 'خلطة النهارده', sub: 'بتتغيّر كل يوم' });
    if (Lib.mostPlayed(1).length) out.push({ key: 'most', title: 'أكتر حاجة بتسمعها', sub: 'حسب سماعك' });
    out.push({ key: 'recent', title: 'اتضافت جديد', sub: 'آخر الإضافات' });
    if (Playlists.smart({ by: 'forgot', limit: 1 }).length) out.push({ key: 'forgot', title: 'رجّعلها تاني', sub: 'وحشتك' });
    const topA = Stats.top(Stats.year().artists, 3).map(([n]) => Lib.artists.find(a => a.name === n)).filter(Boolean);
    for (const a of topA) out.push({ key: 'artist:' + a.key, title: 'على مزاج ' + a.name, sub: nSongs(a.songs.length), art: a.art });
    return out;
  }
};
function mixArt(m) {
  const h = hueOf(m.key);
  return `<div class="art" style="--h:${h};aspect-ratio:1;border-radius:var(--r-card)">${m.art && !Art.failed.has(m.art) ? `<img src="${esc(m.art)}" loading="lazy" onerror="Art.fail(this)" style="opacity:.55">` : ''}<div style="position:absolute;inset:auto 0 0 0;padding:14px;text-align:start;font-size:calc(22px*var(--fs));line-height:1.2;color:#fff;text-shadow:0 2px 10px rgba(0,0,0,.35)">${esc(m.title)}</div><div style="position:absolute;top:12px;inset-inline-start:12px;color:#fff">${ic('sparkle')}</div></div>`;
}

/* =================== Home =================== */
Pages.home = pg => {
  pg.title = 'الرئيسية';
  pg.actions = [{ icon: 'gear', label: 'الإعدادات', fn: () => App.go('settings') }];
  pg.build = body => {
    if (!Lib.songs.length) return emptyLib(body);
    const mixes = Collections.mixes();
    const recent = Stats.recent.map(r => recentCard(r)).filter(Boolean).slice(0, 14);
    const m = Stats.month();
    const topArtist = Stats.top(m.artists, 1)[0];
    body.innerHTML =
      `<div class="sec">${secH('اختيارات ليك')}<div class="shelf mixes">${mixes.map(x => card({ k: 'coll', id: x.key, cls: 'lg', artHTML: mixArt(x), title: x.sub })).join('')}</div></div>` +
      (recent.length ? `<div class="sec">${secH('آخر ما سمعته')}<div class="shelf">${recent.join('')}</div></div>` : '') +
      `<div class="sec">${secH('ملخص استماعك', 'stats')}<div class="recap tap"><div class="r1">الشهر ده</div><div class="r2">${m.ms ? fmtLong(m.ms) : 'لسه بنبدأ'}</div><div class="r3">${m.plays ? nSongs(m.plays) + (topArtist ? ' · أكتر فنان: ' + esc(topArtist[0]) : '') : 'شغّل أغانيك وهنعملك ملخص كل شهر'}</div></div></div>` +
      `<div class="sec">${secH('ألبومات اتضافت قريب', 'albums')}<div class="shelf">${albumCards(Lib.recentAlbums(12))}</div></div>` +
      (Lib.favs.size ? `<div class="sec">${secH('المفضلة', 'favorites')}<div class="shelf">${Lib.favSongs().slice(0, 12).map(s => card({ k: 'song', id: s.id, art: s.art, name: s.alb, title: s.t, sub: s.ar })).join('')}</div></div>` : '');
    wireCards(body);
    $('.recap', body).onclick = () => App.go('stats');
    body.addEventListener('click', e => { const l = e.target.closest('[data-link]'); if (l) App.go(l.dataset.link); });
  };
  pg.cleanup.push(Bus.on('recent', () => { pg.dirty = true; }));
};
function recentCard(r) {
  if (r.k === 'album') { const a = Lib.albumByKey.get(r.id); return a && card({ k: 'album', id: a.key, art: a.art, title: a.title, sub: a.artist }); }
  if (r.k === 'artist') { const a = Lib.artistByKey.get(r.id); return a && card({ k: 'artist', id: a.key, art: a.art, title: a.name, sub: 'فنان', round: true }); }
  if (r.k === 'playlist') { const p = Playlists.get(r.id); return p && card({ k: 'playlist', id: p.id, art: Playlists.cover(p), name: p.name, title: p.name, sub: 'قائمة تشغيل' }); }
  if (r.k === 'station') { const st = Radio.byId(r.id); return st && !S.localOnly && card({ k: 'station', id: st.id, artHTML: Radio.artHTML(st, ''), title: st.name, sub: 'راديو' }); }
  return null;
}

/* =================== Browse ("جديد") =================== */
Pages.browse = pg => {
  pg.title = 'جديد';
  pg.build = body => {
    if (!Lib.songs.length) return emptyLib(body);
    const most = Lib.mostPlayed(8);
    body.innerHTML =
      `<div class="sec">${secH('اتضافت جديد', 'coll:recent')}<div class="shelf">${albumCards(Lib.recentAlbums(16))}</div></div>` +
      (most.length ? `<div class="sec">${secH('الأكتر سماعًا', 'coll:most')}<div class="rows most"></div></div>` : '') +
      (Lib.genres.length ? `<div class="sec">${secH('حسب النوع')}<div class="genres">${Lib.genres.slice(0, 10).map(g => `<div class="genre tap" data-g="${esc(g.key)}" style="--h:${hueOf(g.key)}" dir="auto">${esc(g.name)}</div>`).join('')}</div></div>` : '') +
      (Lib.decades.length ? `<div class="sec">${secH('حسب الزمن')}<div class="chips">${Lib.decades.map(d => `<button class="pill tap" data-d="${d.key}">${esc(d.name.replace('أغاني ', ''))}</button>`).join('')}</div></div>` : '') +
      `<div class="sec">${secH('فنانين في مكتبتك', 'artists')}<div class="shelf">${Lib.artists.slice().sort((a, b) => b.songs.length - a.songs.length).slice(0, 14).map(a => card({ k: 'artist', id: a.key, art: a.art, title: a.name, sub: nSongs(a.songs.length), round: true })).join('')}</div></div>`;
    if (most.length) {
      const host = $('.most', body);
      host.innerHTML = most.map((s, i) => `<div class="row" data-i="${i}">${songRowHTML(s)}</div>`).join('');
      host.addEventListener('click', e => { const r = e.target.closest('.row'); if (!r) return; const s = most[+r.dataset.i]; if (e.target.closest('.more')) return Menus.song(s); Player.playList(most, +r.dataset.i); });
    }
    wireCards(body);
    body.addEventListener('click', e => {
      const l = e.target.closest('[data-link]'); if (l) { const v = l.dataset.link; return v.startsWith('coll:') ? App.go('collection', { key: v.slice(5) }) : App.go(v); }
      const g = e.target.closest('[data-g]'); if (g) return App.go('collection', { key: 'genre:' + g.dataset.g });
      const d = e.target.closest('[data-d]'); if (d) return App.go('collection', { key: 'decade:' + d.dataset.d });
    });
  };
};

/* =================== Collection (generic song list) =================== */
Pages.collection = pg => {
  const c0 = Collections.get(pg.params.key);
  pg.title = c0 ? c0.title : '';
  pg.build = body => {
    const c = Collections.get(pg.params.key);
    if (!c || !c.songs.length) { body.innerHTML = `<div class="empty">${ic('note')}<div>مفيش أغاني هنا دلوقتي</div></div>`; return; }
    body.innerHTML = `<div class="sec-sub">${esc(c.sub || '')}</div>${playBtns()}<div class="list" style="margin-top:8px"></div>`;
    wirePlayBtns(body, () => Collections.get(pg.params.key).songs);
    songList(pg, $('.list', body), c.songs, { showAlbum: false });
  };
};

/* =================== Library =================== */
Pages.library = pg => {
  pg.title = 'المكتبة';
  pg.actions = [
    { icon: 'plus', label: 'إضافة', fn: () => Sheet.menu(null, [
      { icon: 'song', label: 'ضيف أغاني من ملفات', fn: () => N.pickFiles(true, 'files') },
      { icon: 'folder', label: 'ضيف مجلد كامل', fn: () => N.pickFolder() },
      { icon: 'list', label: 'قائمة تشغيل جديدة', fn: () => Pages.newPlaylist() },
      null,
      { icon: 'repeat', label: 'حدّث المكتبة', fn: () => Scan.run(true) }
    ]) },
    { icon: 'gear', label: 'الإعدادات', fn: () => App.go('settings') }
  ];
  pg.build = body => {
    const pins = Pins.list.map(p => ({ p, r: Pins.resolve(p) })).filter(x => x.r);
    body.innerHTML =
      `<div class="sec" style="content-visibility:visible">${secH('المثبّتات')}${pins.length ? `<div class="pins">${pins.map(({ p, r }) => `<div class="pin${r.round ? ' round' : ''}" data-k="${p.k}" data-id="${esc(p.id)}"><button class="px" aria-label="إلغاء التثبيت">${ic('x')}</button>${p.k === 'station' ? Radio.artHTML(Radio.byId(p.id), '') : Art.html(r.art, r.name, '', r.round)}<div class="pt ell" dir="auto">${esc(r.title)}</div></div>`).join('')}</div><div class="g-f" style="padding-inline:var(--side)">اضغط ضغطة طويلة واسحب عشان ترتّبهم</div>` : `<div class="g-f" style="padding-inline:var(--side)">ثبّت لحد 6 حاجات بتحبها (أغنية، ألبوم، قائمة، فنان أو محطة) من زرار الخيارات وهتظهر هنا.</div>`}</div>` +
      `<div class="sec"><div class="rows navs">` +
      navRow('list', 'قوائم التشغيل', 'playlists') + navRow('heart', 'المفضلة', 'favorites') + navRow('person', 'الفنانين', 'artists') +
      navRow('album', 'الألبومات', 'albums') + navRow('song', 'الأغاني', 'songs') + navRow('folder', 'المجلدات', 'folders') +
      `</div></div>` +
      (Lib.songs.length ? `<div class="sec">${secH('اتضافت قريب')}<div class="grid2">${albumCards(Lib.recentAlbums(12))}</div></div>` : `<div class="sec"></div>`);
    if (!Lib.songs.length) emptyLib($('.sec:last-child', body));
    $('.navs', body).addEventListener('click', e => { const r = e.target.closest('[data-nav]'); if (r) App.go(r.dataset.nav); });
    wireCards(body);
    const grid = $('.pins', body);
    if (grid) {
      const done = () => { grid.classList.remove('edit'); pg.actions = pg._baseActions; App.buildNav(pg); };
      sortable(grid, {
        itemSel: '.pin', longPress: true, scroller: pg.scroller,
        onStart: () => { if (!grid.classList.contains('edit')) { grid.classList.add('edit'); pg._baseActions = pg._baseActions || pg.actions; pg.actions = [{ text: 'تم', fn: done }]; App.buildNav(pg); } },
        onDrop: (a, b) => { Pins.list.splice(b, 0, Pins.list.splice(a, 1)[0]); Store.set('pins', Pins.list); }
      });
      grid.addEventListener('click', e => {
        if (grid._justDragged) return;
        const pin = e.target.closest('.pin'); if (!pin) return;
        if (e.target.closest('.px')) { Pins.removeRef(pin.dataset.k, pin.dataset.id); pin.remove(); if (!$('.pin', grid)) done(); return; }
        if (grid.classList.contains('edit')) return;
        const r = Pins.resolve({ k: pin.dataset.k, id: pin.dataset.id }); if (r) r.open();
      });
    }
  };
  pg.cleanup.push(Bus.on('pins', () => { if (!$('.pins.edit', pg.el)) { if (App.top() === pg) App.render(pg); else pg.dirty = true; } }));
};

/* =================== Playlists =================== */
Pages.newPlaylist = async () => {
  const kind = await new Promise(res => Sheet.menu({ title: 'قائمة جديدة', sub: 'اختار نوعها' }, [
    { icon: 'list', label: 'قائمة عادية', fn: () => res('normal') },
    { icon: 'sparkle', label: 'قائمة ذكية بتتحدّث لوحدها', fn: () => res('smart') }
  ]));
  if (kind === 'normal') {
    const name = await Sheet.prompt({ title: 'قائمة جديدة', placeholder: 'اسم القائمة', ok: 'إنشاء' });
    if (!name) return;
    const p = Playlists.create(name);
    App.go('playlist', { id: p.id });
    if (Lib.songs.length) setTimeout(() => Pages.addSongs(p), 450);
  } else if (kind === 'smart') {
    const rules = [
      { by: 'most', label: 'الأكتر سماعًا' }, { by: 'recent', label: 'اتضافت قريب' }, { by: 'never', label: 'لسه مسمعتهاش' },
      { by: 'forgot', label: 'وحشتني (بقالي فترة مسمعتهاش)' }, { by: 'fav', label: 'من المفضلة' }
    ].concat(Lib.genres.slice(0, 8).map(g => ({ by: 'genre', value: g.key, label: 'نوع: ' + g.name })))
      .concat(Lib.artists.slice().sort((a, b) => b.songs.length - a.songs.length).slice(0, 8).map(a => ({ by: 'artist', value: a.key, label: 'فنان: ' + a.name })));
    const r = await new Promise(res => Sheet.menu({ title: 'القائمة تجمع إيه؟' }, rules.map(x => ({ icon: 'sparkle', label: x.label, fn: () => res(x) }))));
    if (!r) return;
    const name = await Sheet.prompt({ title: 'اسم القائمة', value: r.label.replace(/^(نوع|فنان): /, ''), ok: 'إنشاء' });
    if (!name) return;
    const p = Playlists.create(name, { type: 'smart', rule: { by: r.by, value: r.value, limit: 100 } });
    App.go('playlist', { id: p.id });
  }
};

Pages.playlists = pg => {
  pg.title = 'قوائم التشغيل';
  pg.build = body => {
    const l = Playlists.list;
    body.innerHTML = `<div class="rows"><div class="row nav nw">${ic('plus', 'lead')}<div class="rt"><div class="t accent">قائمة جديدة</div></div></div>` +
      l.map(p => `<div class="row" data-id="${p.id}">${Art.html(Playlists.cover(p), p.name, 'sm')}<div class="rt"><div class="t" dir="auto">${esc(p.name)}</div><div class="s">${p.type === 'smart' ? 'قائمة ذكية' : nSongs(p.items.length)}</div></div>${ic('chev', 'chev flip')}</div>`).join('') + `</div>`;
    body.addEventListener('click', e => {
      if (e.target.closest('.nw')) return Pages.newPlaylist();
      const r = e.target.closest('[data-id]'); if (r) App.go('playlist', { id: r.dataset.id });
    });
  };
  pg.cleanup.push(Bus.on('playlists', () => { pg.dirty = true; if (App.top() === pg) App.render(pg); }));
};

Pages.playlist = pg => {
  const p0 = Playlists.get(pg.params.id);
  pg.title = p0 ? p0.name : '';
  pg.noLarge = true;
  let reorder = false;
  const menu = () => {
    const p = Playlists.get(pg.params.id); if (!p) return;
    Sheet.menu({ art: Playlists.cover(p), name: p.name, title: p.name, sub: p.type === 'smart' ? 'قائمة ذكية' : nSongs(p.items.length) }, [
      p.type !== 'smart' && { icon: 'plus', label: 'ضيف أغاني', fn: () => Pages.addSongs(p) },
      p.type !== 'smart' && p.items.length > 1 && { icon: 'handle', label: 'رتّب الأغاني', fn: () => { reorder = true; App.render(pg); } },
      { icon: 'edit', label: 'غيّر الاسم', fn: async () => { const v = await Sheet.prompt({ title: 'اسم القائمة', value: p.name }); if (v) { p.name = v; pg.title = v; Playlists.save(); App.render(pg); } } },
      { icon: 'lyrics', label: 'اكتب وصف', fn: async () => { const v = await Sheet.prompt({ title: 'وصف القائمة', value: p.desc }); if (v != null) { p.desc = v; Playlists.save(); App.render(pg); } } },
      { icon: 'image', label: 'اختار صورة للقائمة', fn: () => { App._coverFor = p.id; N.pickFiles(false, 'img-cover'); } },
      { icon: Pins.has('playlist', p.id) ? 'pin-f' : 'pin', label: Pins.has('playlist', p.id) ? 'شيل التثبيت' : 'ثبّتها في المكتبة', fn: () => Pins.toggle('playlist', p.id) },
      null,
      { icon: 'trash', label: 'امسح القائمة', danger: true, fn: async () => { if (await Sheet.confirm('القائمة هتتمسح، بس الأغاني هتفضل في مكتبتك.', 'امسحها', true)) { Playlists.del(p); App.pop(); } } }
    ].filter(x => x !== false));
  };
  pg.actions = [{ icon: 'more', label: 'خيارات', fn: menu }];
  pg.build = body => {
    const p = Playlists.get(pg.params.id);
    if (!p) { body.innerHTML = `<div class="empty"><div>القائمة دي اتمسحت</div></div>`; return; }
    pg.title = p.name;
    const songs = Playlists.songs(p);
    const total = songs.reduce((a, s) => a + (s.d || 0), 0);
    pg.actions = reorder ? [{ text: 'تم', fn: () => { reorder = false; App.render(pg); } }] : [{ icon: 'more', label: 'خيارات', fn: menu }];
    body.innerHTML = `<div class="hero">${Art.html(Playlists.cover(p), p.name)}<h2 dir="auto">${esc(p.name)}</h2><div class="h-m">${p.type === 'smart' ? 'قائمة ذكية · بتتحدّث لوحدها' : 'قائمة تشغيل'}</div>${p.desc ? `<div class="h-d" dir="auto">${esc(p.desc)}</div>` : ''}</div>` +
      (songs.length ? playBtns() : '') +
      (p.type !== 'smart' && !reorder ? `<div class="rows" style="margin-top:8px"><div class="row nav add">${ic('plus', 'lead')}<div class="rt"><div class="t accent">ضيف أغاني</div></div></div></div>` : '') +
      `<div class="list"></div>` + (songs.length ? `<div class="foot-meta">${nSongs(songs.length)} · ${fmtLong(total)}</div>` : `<div class="empty" style="padding-top:24px"><div>القائمة لسه فاضية</div></div>`);
    wirePlayBtns(body, () => Playlists.songs(Playlists.get(pg.params.id) || {}), { k: 'playlist', id: p.id });
    const add = $('.add', body); if (add) add.onclick = () => Pages.addSongs(p);
    const host = $('.list', body);
    if (reorder) {
      host.className = 'list rows';
      host.innerHTML = songs.map((s, i) => `<div class="row" data-i="${i}">${Art.html(s.art, s.alb, 'sm')}<div class="rt"><div class="t" dir="auto">${esc(s.t)}</div><div class="s" dir="auto">${esc(s.ar)}</div></div><div class="handle">${ic('handle')}</div></div>`).join('');
      sortable(host, { itemSel: '.row', handleSel: '.handle', scroller: pg.scroller, onDrop: (a, b) => Playlists.move(p, a, b) });
    } else if (songs.length) {
      songList(pg, host, songs, {
        ctx: { k: 'playlist', id: p.id },
        menuCtx: p.type === 'smart' ? null : i => ({ removeLabel: 'شيلها من القائمة', remove: () => { Playlists.removeAt(p, i); App.render(pg); } })
      });
    }
    $('.nb-title', pg.el).textContent = p.name;
  };
};

/* multi-select sheet to add songs to a playlist, with instant search */
Pages.addSongs = p => {
  const body = el('div');
  body.innerHTML = `<div class="field" style="position:sticky;top:0;z-index:2;margin-top:0">${ic('search')}<input type="search" placeholder="دوّر في أغانيك" dir="auto"></div><div class="host rows"></div>`;
  const chosen = new Set();
  const inList = new Set(p.items);
  let h;
  const setTitle = () => { if (h && h.btnR) h.btnR.textContent = chosen.size ? `تم (${chosen.size})` : 'تم'; };
  h = Sheet.open({
    title: 'ضيف أغاني', body, full: true,
    left: { label: 'إلغاء', fn: x => x.close() },
    right: { label: 'تم', bold: true, fn: x => { const n = Playlists.add(p, [...chosen]); x.close(); if (n) Toast.show(`اتضافت ${nSongs(n)} لـ «${p.name}»`, { icon: 'check' }); Bus.emit('lib'); } }
  });
  const sc = h.body, host = $('.host', body);
  const render = (e, s) => {
    e.className = 'row sel' + (chosen.has(s.id) ? ' on' : '');
    const state = inList.has(s.id) ? `<span class="badge" style="padding:0 12px">موجودة</span>` : `<div class="act">${ic(chosen.has(s.id) ? 'checkc' : 'circle', 'chk')}</div>`;
    e.innerHTML = Art.html(s.art, s.alb, 'sm') + `<div class="rt"><div class="t" dir="auto">${esc(s.t)}</div><div class="s" dir="auto">${esc(s.ar)}</div></div>` + state;
  };
  let items = Lib.songs.slice().sort((a, b) => cmp(a.t, b.t));
  const v = new VList(sc, host, { items, render, key: s => s.id + (chosen.has(s.id) ? '+' : '') });
  host.addEventListener('click', e => {
    const r = e.target.closest('.row'); if (!r) return;
    const s = v.items[+r.dataset.i]; if (!s || inList.has(s.id)) return;
    if (chosen.has(s.id)) chosen.delete(s.id); else chosen.add(s.id);
    render(r, s); r._id = s.id + (chosen.has(s.id) ? '+' : ''); N.haptic(); setTitle();
  });
  const inp = $('input', body);
  inp.addEventListener('input', debounce(() => { const q = inp.value; v.set(q.trim() ? Lib.search(q, 500).allSongs : items); sc.scrollTop = 0; }, 120));
};

/* =================== Albums / Artists / Songs / Folders / Favorites =================== */
Pages.albums = pg => {
  pg.title = 'الألبومات';
  pg.build = body => {
    if (!Lib.albums.length) return emptyLib(body);
    body.innerHTML = `<div class="grid2" style="margin-top:6px">${albumCards(Lib.albums)}</div>`;
    wireCards(body);
  };
};

Pages.album = pg => {
  const a0 = Lib.albumByKey.get(pg.params.key);
  pg.title = a0 ? a0.title : '';
  pg.noLarge = true;
  pg.actions = [{ icon: 'more', label: 'خيارات', fn: () => { const a = Lib.albumByKey.get(pg.params.key); if (a) Menus.album(a); } }];
  pg.build = body => {
    const a = Lib.albumByKey.get(pg.params.key);
    if (!a) { body.innerHTML = `<div class="empty"><div>الألبوم ده مش موجود دلوقتي</div></div>`; return; }
    const total = a.songs.reduce((x, s) => x + (s.d || 0), 0);
    const meta = [a.genre, a.year || ''].filter(Boolean).join(' · ');
    body.innerHTML = `<div class="hero">${Art.html(a.art, a.title)}<h2 dir="auto">${esc(a.title)}</h2><div class="h-a" dir="auto">${esc(a.artist)}</div>${meta ? `<div class="h-m">${esc(meta)}</div>` : ''}</div>` +
      playBtns() + `<div class="list" style="margin-top:8px"></div><div class="foot-meta">${nSongs(a.songs.length)} · ${fmtLong(total)}</div>`;
    wirePlayBtns(body, () => (Lib.albumByKey.get(pg.params.key) || { songs: [] }).songs, { k: 'album', id: a.key });
    $('.h-a', body).onclick = () => App.go('artist', { key: a.songs[0].artKey });
    songList(pg, $('.list', body), a.songs, { numbers: true, ctx: { k: 'album', id: a.key } });
  };
};

Pages.artists = pg => {
  pg.title = 'الفنانين';
  pg.build = body => {
    if (!Lib.artists.length) return emptyLib(body);
    const host = el('div', 'rows'); body.appendChild(host);
    const v = new VList(pg.scroller, host, {
      items: Lib.artists, key: a => a.key,
      render: (e, a) => { e.className = 'row'; e.innerHTML = Art.html(a.art, a.name, 'sm', true) + `<div class="rt"><div class="t" dir="auto">${esc(a.name)}</div><div class="s">${nSongs(a.songs.length)}</div></div>${ic('chev', 'chev flip')}`; }
    });
    host.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) App.go('artist', { key: v.items[+r.dataset.i].key }); });
    onLongPress(host, '.row', r => Menus.artist(v.items[+r.dataset.i]));
    pg.cleanup.push(() => v.destroy());
  };
};

Pages.artist = pg => {
  const a0 = Lib.artistByKey.get(pg.params.key);
  pg.title = a0 ? a0.name : '';
  pg.noLarge = true;
  pg.actions = [{ icon: 'more', label: 'خيارات', fn: () => { const a = Lib.artistByKey.get(pg.params.key); if (a) Menus.artist(a); } }];
  pg.build = body => {
    const a = Lib.artistByKey.get(pg.params.key);
    if (!a) { body.innerHTML = `<div class="empty"><div>الفنان ده مش موجود دلوقتي</div></div>`; return; }
    const albums = [...a.albums].map(k => Lib.albumByKey.get(k)).filter(Boolean).sort((x, y) => y.year - x.year);
    const songs = a.songs.slice().sort((x, y) => (Lib.played(y.id) - Lib.played(x.id)) || cmp(x.t, y.t));
    body.innerHTML = `<div class="hero">${Art.html(a.art, a.name, '', true)}<h2 dir="auto">${esc(a.name)}</h2><div class="h-m">${nSongs(a.songs.length)} · ${nAlbums(albums.length)}</div></div>` + playBtns() +
      (albums.length > 1 || (albums[0] && albums[0].title !== UNKNOWN_ALBUM) ? `<div class="sec">${secH('الألبومات')}<div class="shelf">${albumCards(albums)}</div></div>` : '') +
      `<div class="sec">${secH('الأغاني')}<div class="list"></div></div>`;
    wirePlayBtns(body, () => songs, { k: 'artist', id: a.key });
    wireCards(body);
    songList(pg, $('.list', body), songs, { showAlbum: true, ctx: { k: 'artist', id: a.key } });
  };
};

Pages.songs = pg => {
  pg.title = 'الأغاني';
  let sort = Store.get('songSort', 'title');
  const sorted = () => {
    const ck = sort + ':' + Lib.ver + (sort === 'plays' ? ':' + Object.keys(Lib.plays).length : '');
    if (Lib._sc && Lib._sc.k === ck) return Lib._sc.l;
    const l = Lib.songs.slice();
    if (sort === 'artist') l.sort((a, b) => cmp(a.ar, b.ar) || cmp(a.t, b.t));
    else if (sort === 'added') l.sort((a, b) => b.da - a.da);
    else if (sort === 'plays') l.sort((a, b) => Lib.played(b.id) - Lib.played(a.id));
    else l.sort((a, b) => cmp(a.t, b.t));
    Lib._sc = { k: ck, l };
    return l;
  };
  pg.build = body => {
    if (!Lib.songs.length) return emptyLib(body);
    body.innerHTML = `<div class="chips">${[['title', 'بالاسم'], ['artist', 'بالفنان'], ['added', 'الأحدث'], ['plays', 'الأكتر سماعًا']].map(([k, l]) => `<button class="pill tap${k === sort ? ' on' : ''}" data-s="${k}">${l}</button>`).join('')}</div>` +
      `<div class="btns" style="padding-top:12px"><button class="btn tap b-shuf">${ic('shuffle')}شغّل الكل عشوائي</button></div><div class="sec-sub" style="margin:4px 0 0">${nSongs(Lib.songs.length)}</div><div class="list" style="margin-top:6px"></div>`;
    let v = songList(pg, $('.list', body), sorted(), { showAlbum: true });
    $('.b-shuf', body).onclick = () => Player.playList(Lib.songs, 0, { shuffle: true });
    $('.chips', body).addEventListener('click', e => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      sort = b.dataset.s; Store.set('songSort', sort);
      $$('.pill', body).forEach(x => x.classList.toggle('on', x === b));
      v.set(sorted());
    });
  };
};

Pages.folders = pg => {
  pg.title = 'المجلدات';
  pg.actions = [{ icon: 'plus', label: 'ضيف مجلد', fn: () => N.pickFolder() }];
  pg.build = body => {
    if (!Lib.folders.length) return emptyLib(body);
    body.innerHTML = `<div class="rows">${Lib.folders.map(f => `<div class="row" data-k="${esc(f.key)}"><div class="art sm" style="--h:${hueOf(f.name)}">${ic('folder')}</div><div class="rt"><div class="t" dir="auto">${esc(f.name)}</div><div class="s">${nSongs(f.songs.length)}</div></div>${ic('chev', 'chev flip')}</div>`).join('')}</div>` +
      `<div class="g-f">التطبيق بيتابع أغاني الجهاز لوحده كل ما تفتحه، وتقدر كمان تضيف مجلد معيّن بنفسك من زرار +</div>`;
    body.addEventListener('click', e => { const r = e.target.closest('[data-k]'); if (r) App.go('folder', { key: r.dataset.k }); });
  };
};
Pages.folder = pg => {
  const f0 = Lib.folderByKey.get(pg.params.key);
  pg.title = f0 ? f0.name : '';
  pg.build = body => {
    const f = Lib.folderByKey.get(pg.params.key);
    if (!f) { body.innerHTML = `<div class="empty"><div>المجلد ده فاضي دلوقتي</div></div>`; return; }
    body.innerHTML = playBtns() + `<div class="list" style="margin-top:8px"></div>`;
    wirePlayBtns(body, () => f.songs);
    songList(pg, $('.list', body), f.songs, { showAlbum: true });
  };
};

Pages.favorites = pg => {
  pg.title = 'المفضلة';
  pg.build = body => {
    const l = Lib.favSongs();
    if (!l.length) { body.innerHTML = `<div class="empty">${ic('heart')}<h3>مفيش مفضلة لسه</h3><div>دوس على القلب في شاشة التشغيل أو من خيارات أي أغنية.</div></div>`; return; }
    body.innerHTML = playBtns() + `<div class="list" style="margin-top:8px"></div>`;
    wirePlayBtns(body, () => Lib.favSongs(), { k: 'fav', id: 'fav' });
    songList(pg, $('.list', body), l, { showAlbum: true });
  };
  pg.cleanup.push(Bus.on('fav', () => { pg.dirty = true; }));
};

/* =================== Listening recap (computed on device) =================== */
Pages.stats = pg => {
  pg.title = 'ملخص استماعك';
  pg.build = body => {
    const m = Stats.month(), y = Stats.year();
    const max = Math.max(1, ...y.months);
    const names = ['ينا', 'فبر', 'مار', 'أبر', 'ماي', 'يون', 'يول', 'أغس', 'سبت', 'أكت', 'نوف', 'ديس'];
    const topS = Stats.top(y.songs, 5).map(([id, n]) => ({ s: Lib.byId.get(id), n })).filter(x => x.s);
    const topA = Stats.top(y.artists, 5);
    body.innerHTML = `<div class="stat-cards"><div class="stat"><div class="sv">${m.ms ? fmtLong(m.ms) : '—'}</div><div class="sl">سماع الشهر ده</div></div><div class="stat"><div class="sv">${m.plays || 0}</div><div class="sl">مرة شغّلت أغنية الشهر ده</div></div>
      <div class="stat"><div class="sv">${y.ms ? fmtLong(y.ms) : '—'}</div><div class="sl">سماع السنة دي</div></div><div class="stat"><div class="sv">${Object.keys(y.artists).length}</div><div class="sl">فنان سمعته السنة دي</div></div></div>` +
      `<div class="sec">${secH('شهور السنة')}<div class="bars" dir="rtl">${y.months.map((v, i) => `<div class="b"><i style="height:${Math.round(v / max * 100)}%"></i><span>${names[i]}</span></div>`).join('')}</div></div>` +
      (topS.length ? `<div class="sec">${secH('أكتر أغاني سمعتها')}<div class="rows tops">${topS.map((x, i) => `<div class="row" data-i="${i}">${Art.html(x.s.art, x.s.alb, 'sm')}<div class="rt"><div class="t" dir="auto">${esc(x.s.t)}</div><div class="s">${esc(x.s.ar)} · ${x.n} مرة</div></div></div>`).join('')}</div></div>` : '') +
      (topA.length ? `<div class="sec">${secH('أكتر فنانين')}<div class="rows">${topA.map(([n, c]) => `<div class="row">${Art.html('', n, 'sm', true)}<div class="rt"><div class="t" dir="auto">${esc(n)}</div><div class="s">${c} مرة</div></div></div>`).join('')}</div></div>` : '') +
      `<div class="g-f" style="padding-inline:var(--side)">الملخص ده بيتحسب على جهازك بس، ومفيش أي حاجة بتتبعت لأي مكان.</div>`;
    const tops = $('.tops', body);
    if (tops) tops.onclick = e => { const r = e.target.closest('.row'); if (r) Player.playList(topS.map(x => x.s), +r.dataset.i); };
  };
};

/* =================== Search =================== */
Pages.search = pg => {
  pg.title = 'البحث';
  pg.noLarge = true; pg.search = true; pg.keepOnLib = true;
  let q = '';
  pg.build = body => {
    body.innerHTML = `<div class="sbar"><div class="field">${ic('search')}<input type="search" placeholder="أغاني، فنانين، ألبومات، محطات، كلمات" dir="auto" enterkeyhint="search"><button class="clr hidden" aria-label="مسح">${ic('xc')}</button></div></div><div class="res"></div>`;
    const inp = $('input', body), clr = $('.clr', body), res = $('.res', body);
    inp.value = q;
    const run = () => {
      q = inp.value; clr.classList.toggle('hidden', !q);
      for (const f of pg.cleanup.splice(0)) try { f(); } catch (_) {}
      if (!q.trim()) return browse(res);
      results(res, q);
    };
    inp.addEventListener('input', debounce(run, 90));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { inp.blur(); const r = Store.get('recentQ', []); Store.set('recentQ', [q].concat(r.filter(x => x !== q)).slice(0, 8)); } });
    clr.onclick = () => { inp.value = ''; run(); inp.focus(); };
    pg.input = inp;
    wireCards(res);
    run();
  };
  pg.onShow = () => { if (pg.input && !pg.input.value) setTimeout(() => pg.input && pg.input.focus({ preventScroll: true }), 380); };
  function browse(res) {
    const rq = Store.get('recentQ', []);
    res.innerHTML = (rq.length ? `<div class="res-h">دوّرت قبل كده على</div><div class="chips" style="flex-wrap:wrap">${rq.map(x => `<button class="pill tap rq" dir="auto">${esc(x)}</button>`).join('')}</div>` : '') +
      (Lib.genres.length ? `<div class="res-h">تصفّح حسب النوع</div><div class="genres">${Lib.genres.slice(0, 12).map(g => `<div class="genre tap" data-g="${esc(g.key)}" style="--h:${hueOf(g.key)}" dir="auto">${esc(g.name)}</div>`).join('')}</div>` : '') +
      (!S.localOnly ? `<div class="res-h">الراديو</div><div class="shelf" style="margin-top:6px">${Radio.all().slice(0, 10).map(st => card({ k: 'station', id: st.id, artHTML: Radio.artHTML(st, ''), title: st.name, sub: st.genre || 'راديو', cls: 'stc' })).join('')}</div>` : '');
    res.onclick = e => {
      const r = e.target.closest('.rq'); if (r) { pg.input.value = r.textContent; pg.input.dispatchEvent(new Event('input')); return; }
      const g = e.target.closest('[data-g]'); if (g) App.go('collection', { key: 'genre:' + g.dataset.g });
    };
  }
  function results(res, q) {
    const r = Lib.search(q, 30);
    const st = S.localOnly ? [] : Radio.search(q);
    const ly = Lyrics.search(q).filter(s => !r.songs.includes(s));
    if (!r.songs.length && !r.artists.length && !r.albums.length && !st.length && !ly.length) {
      res.innerHTML = `<div class="empty">${ic('search')}<h3>مفيش نتايج</h3><div>جرّب تكتبها بطريقة تانية.</div></div>`; return;
    }
    res.innerHTML =
      (r.artists.length ? `<div class="res-h">فنانين</div><div class="shelf">${r.artists.map(a => card({ k: 'artist', id: a.key, art: a.art, title: a.name, sub: nSongs(a.songs.length), round: true })).join('')}</div>` : '') +
      (st.length ? `<div class="res-h">محطات راديو</div><div class="shelf">${st.slice(0, 12).map(x => card({ k: 'station', id: x.id, artHTML: Radio.artHTML(x, ''), title: x.name, sub: x.genre || 'راديو', cls: 'stc' })).join('')}</div>` : '') +
      (r.songs.length ? `<div class="res-h">أغاني</div><div class="rows sres"></div>` + (r.allSongs.length > 30 ? `<div class="rows"><div class="row nav more-s">${ic('song', 'lead')}<div class="rt"><div class="t accent">اعرض كل الأغاني (${r.allSongs.length})</div></div></div></div>` : '') : '') +
      (r.albums.length ? `<div class="res-h">ألبومات</div><div class="shelf">${albumCards(r.albums)}</div>` : '') +
      (ly.length ? `<div class="res-h">في الكلمات</div><div class="rows lres"></div>` : '');
    const fill = (host, list) => {
      host.innerHTML = list.map((s, i) => `<div class="row" data-i="${i}">${songRowHTML(s)}</div>`).join('');
      host.querySelectorAll('.row').forEach((e, i) => markCur(e, list[i].id));
      host.onclick = e => { const row = e.target.closest('.row'); if (!row) return; const s = list[+row.dataset.i]; if (e.target.closest('.more')) return Menus.song(s); Player.playList(list, +row.dataset.i); };
      onLongPress(host, '.row', row => Menus.song(list[+row.dataset.i]));
    };
    if (r.songs.length) fill($('.sres', res), r.songs);
    if (ly.length) fill($('.lres', res), ly);
    const ms = $('.more-s', res); if (ms) ms.onclick = () => { const host = $('.sres', res); ms.parentElement.remove(); host.innerHTML = ''; host.onclick = null; const nh = host.cloneNode(false); host.replaceWith(nh); songList(pg, nh, r.allSongs, {}); };
    res.onclick = null;
  }
};

Pages.missing = pg => { pg.title = ''; pg.build = body => { body.innerHTML = '<div class="empty"><div>الصفحة دي مش موجودة</div></div>'; }; };
