/* Screens: Home, New (collections), Library (+ Music Pins), Search and detail pages. */
'use strict';
(function (M) {
  const { h, icon } = M;
  const D = M.data, P = M.P, I = M.idx;
  M.roots = {};
  const ids = list => list.map(t => t.id);
  const playBtn = (fn) => h('button.play.glass-clear', { 'aria-label': 'تشغيل', on: { click: e => { e.stopPropagation(); M.haptic(); fn(); } } }, icon('play'));
  const addBtn = (where) => h('button.cbtn.glass.acc', { 'aria-label': 'إضافة', on: { click: () => M.addSheet(where) } }, icon('plus'));

  /* generic list of songs with play-from-tap contract */
  function songList(body, list, ctx, o) {
    o = o || {};
    const idsL = ids(list);
    const row = (t, i) => {
      const r = M.songRow(t, Object.assign({ onPlay: () => P.playList(idsL, i, ctx), num: o.numbered ? (o.numOf ? o.numOf(t, i) : i + 1) : null, from: o.from }, o.rowOpts || {}));
      return o.swipe === false ? r : M.swipeRow(r, { start: () => { P.addNext([t.id]); M.toast('هتشتغل بعد الأغنية دي'); }, end: [[t.fav ? 'شيل' : 'المفضلة', 'star', '#FF9500', () => M.setFav(t.id, !t.fav)], ['إزالة', 'trash', '#FF3B30', () => o.onRemove ? o.onRemove(t, i) : M.removeTrack(t)]] });
    };
    if (list.length > 80 && o.page) { const vl = M.vlist(o.page.scroller, list, row); body.append(vl); return vl; }
    const box = h('div.list'); list.forEach((t, i) => box.append(row(t, i))); body.append(box); return box;
  }
  M.songList = songList;

  /* ============================ HOME ============================ */
  M.roots.home = () => M.page({
    title: 'الرئيسية', sub: greeting(),
    actions: [h('button.cbtn.glass', { 'aria-label': 'الإعدادات', on: { click: () => M.push(M.settingsPage()) } }, icon('gear'))],
    subs: [['library', pg => pg.refresh()], ['stations', pg => pg.refresh()], ['pref:localOnly', pg => pg.refresh()]],
    build(body) {
      const songs = I.songs;
      if (!songs.length) {
        body.append(h('div.welcome', null, h('h2', null, 'خلّي أغانيك كلها في مكان واحد'), h('p', null, 'ضيف أغانيك أو مجلد كامل وهنرتّبهولك تلقائياً'),
          h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
            h('button.bigbtn.pri', { on: { click: () => M.addSongs() } }, icon('note'), 'اختار أغاني من جهازك'),
            h('button.bigbtn', { on: { click: () => M.addFolder() } }, icon('folder'), 'اختار مجلد كامل'))));
        if (!M.prefs.localOnly) { body.append(h('div.sec', null, M.secHead('محطات جاهزة', () => M.showTab('radio')), stationRow(M.liveStations().slice(0, 10)))); }
        return;
      }
      const picks = M.picks();
      if (picks.length) {
        const row = h('div.hscroll');
        picks.forEach(pk => {
          const tracks = pk.tracks.map(M.track).filter(Boolean);
          const [c1] = M.toneFor(pk.id);
          const cov = pk.album ? M.trackCover(tracks[0], 248, 640) : M.mosaic(tracks.map(t => ({ src: M.artUrl(t, 640), key: M.tAlbum(t) || M.tTitle(t), title: M.tTitle(t) })).filter((x, i, a) => a.findIndex(y => y.key === x.key) === i), pk.id, pk.title);
          const card = h('button.pick', { style: { '--tone': 'color-mix(in srgb,' + c1 + ' 55%, #000)' }, on: { click: () => M.push(M.mixPage(pk)) } }, cov, h('span.tag', null, pk.tag),
            h('div.foot', null, h('b.ell', null, pk.title), h('small', null, pk.sub)), playBtn(() => P.playList(pk.tracks, 0, { type: 'mix', key: pk.id })));
          row.append(card);
        });
        body.append(h('div.sec', { style: { marginTop: '14px' } }, M.secHead('اختيارات ليك'), row));
      }
      const recent = recentTiles();
      if (recent.length) body.append(h('div.sec', null, M.secHead('سمعتها قريب'), h('div.hscroll', null, recent)));
      const made = h('div.hscroll');
      const card = (title, sub, c, fn, open) => h('button.tile', { on: { click: open || fn } }, h('div.cover', { style: { width: '164px', height: '164px', background: c, fontSize: '40px' } }, icon('radio'), h('div', { style: { position: 'absolute', bottom: '8px', insetInlineEnd: '8px' } }, playBtn(fn))), h('b.ell', null, title), h('small.ell', null, sub));
      made.append(card('محطتك الخاصة', 'مفضلتك والأكتر سماعاً', 'linear-gradient(135deg,var(--acc2),var(--acc))', () => P.playList(M.myStation(), 0, { type: 'mix', key: 'mine' })));
      const gems = M.oldGems();
      if (gems.length >= 3) made.append(card('كنوز قديمة في جهازك', 'مسمعتهاش من شهرين', 'linear-gradient(135deg,#f59e0b,#b45309)', () => P.playList(gems, 0, { type: 'mix', key: 'gems' })));
      if (!M.prefs.localOnly) {
        const quick = M.quickStations();
        if (quick.length) made.append(card('راديو سريع', quick.map(M.stName).join('، '), 'linear-gradient(135deg,#2563eb,#7c3aed)', () => P.playStation(quick[0]), () => M.sheet({ title: 'راديو سريع', options: quick.map(s => ({ icon: 'radio', label: M.stName(s), fn: () => P.playStation(s) })) })));
      }
      body.append(h('div.sec', null, M.secHead('محطات معمولالك'), made));
      const st = M.stats('month');
      body.append(h('div.sec', null, M.secHead('ملخص استماعك', () => M.push(M.replayPage())),
        h('button.replay', { on: { click: () => M.push(M.replayPage()) } },
          h('div', { style: { fontSize: '13px', opacity: .9, fontWeight: 600 } }, monthName() + ' — لحد النهارده'),
          h('div.big', { style: { fontVariantNumeric: 'tabular-nums' } }, st.hours + ' ساعة'), h('div', { style: { opacity: .9 } }, 'استماع الشهر ده'),
          h('div.r3', null,
            h('div', null, 'أكتر أغنية', h('b.ell.bidi', null, st.song ? M.tTitle(st.song) : '—')),
            h('div', null, 'أكتر فنان', h('b.ell.bidi', null, st.artist || '—')),
            h('div', null, 'أكتر ألبوم', h('b.ell.bidi', null, st.album ? st.album.title : '—'))))));
    }
  });
  function greeting() { const hr = new Date().getHours(); return hr < 12 ? 'صباح الخير' : 'مساء الخير'; }
  function monthName() { return ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][new Date().getMonth()]; }
  function recentTiles() {
    const out = [];
    for (const c of D.recentCtx) {
      if (out.length >= 12) break;
      if (c.type === 'album' && I.byAlbum[c.key]) { const a = I.byAlbum[c.key]; out.push(M.tile({ cover: M.trackCover(a.tracks[0], 164), title: a.title, sub: a.artist, onClick: () => M.push(M.albumPage(a.key)) })); }
      else if (c.type === 'playlist' && M.playlist(c.key)) { const p = M.playlist(c.key); out.push(M.tile({ cover: M.plCover(p, 164), title: p.name, sub: 'قائمة تشغيل', onClick: () => M.push(M.playlistPage(p.id)) })); }
      else if (c.type === 'folder' && I.byFolder[c.key]) { const f = I.byFolder[c.key]; out.push(M.tile({ cover: folderCover(f, 164), title: f.name, sub: 'مجلد', onClick: () => M.push(M.folderPage(f.path)) })); }
      else if (c.type === 'station' && !M.prefs.localOnly && M.stationById(c.key)) { const s = M.stationById(c.key); out.push(M.tile({ cover: M.stationCover(s, 164), title: M.stName(s), sub: 'محطة راديو', onClick: () => P.playStation(s) })); }
      else if (c.type === 'artist' && I.byArtist[c.key]) { const a = I.byArtist[c.key]; out.push(M.tile({ cover: M.cover({ src: M.artUrl(a.tracks[0]), key: a.name, title: a.name, w: 164, round: true }), title: a.name, sub: 'فنان', onClick: () => M.push(M.artistPage(a.name)) })); }
    }
    return out;
  }
  function stationRow(list) {
    const row = h('div.hscroll');
    list.forEach(s => row.append(M.tile({ cover: M.stationCover(s, 164), title: M.stName(s), sub: 'محطة راديو', onClick: () => P.playStation(s) })));
    return row;
  }
  function folderCover(f, w) { return M.mosaic(f.tracks.slice(0, 12).map(t => ({ src: M.artUrl(t), key: M.tAlbum(t) || M.tTitle(t), title: M.tTitle(t) })).filter((x, i, a) => a.findIndex(y => y.key === x.key) === i), f.path, f.name); }
  M.folderCover = folderCover;

  M.mixPage = pk => () => M.page({
    title: pk.title, large: false, back: true,
    subs: [['library', pg => pg.refresh()]],
    build(body, pg) {
      const tracks = pk.tracks.map(M.track).filter(Boolean);
      body.append(h('div.hero', null, M.mosaic(tracks.map(t => ({ src: M.artUrl(t, 640), key: M.tAlbum(t) || M.tTitle(t), title: M.tTitle(t) })).filter((x, i, a) => a.findIndex(y => y.key === x.key) === i), pk.id, pk.title), h('h1', null, pk.title), h('div.meta', null, pk.sub)));
      M.$('.hero .cover', body).style.cssText += ';width:min(64vw,280px);height:min(64vw,280px);margin:0 auto;border-radius:14px';
      body.append(h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => P.playList(pk.tracks, 0, { type: 'mix', key: pk.id }, { shuffle: false, restart: true }) } }, icon('play'), 'تشغيل'), h('button.bigbtn', { on: { click: () => P.playList(pk.tracks, 0, { type: 'mix', key: pk.id }, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط')));
      body.append(h('div', { style: { height: '12px' } }));
      songList(body, tracks, { type: 'mix', key: pk.id }, { page: pg });
    }
  });

  M.replayPage = () => () => M.page({
    title: 'ملخص استماعك', back: true,
    build(body) {
      const m = M.stats('month'), y = M.stats('year');
      const card = (bg, ...kids) => h('div', { style: { width: '78vw', maxWidth: '360px', minHeight: '300px', borderRadius: '22px', padding: '20px', color: '#fff', background: bg, boxShadow: 'var(--elev)' } }, ...kids);
      const big = t => h('div', { style: { fontVariantNumeric: 'tabular-nums', fontSize: '46px', fontWeight: 700, lineHeight: 1.1, margin: '10px 0' } }, t);
      const list = (arr, f) => h('ol', { style: { paddingInlineStart: '20px', margin: '10px 0 0', lineHeight: 1.9 } }, arr.slice(0, 5).map(x => h('li.ell.bidi', null, f(x))));
      body.append(h('div.hscroll', { style: { marginTop: '10px' } },
        card('linear-gradient(140deg,#7c3aed,var(--acc))', h('div', null, 'الشهر ده'), big(m.hours + ' ساعة'), h('div', null, 'وقت استماع لحد النهارده')),
        card('linear-gradient(140deg,var(--acc),#f59e0b)', h('div', null, 'أكتر أغانيك'), list(m.topSongs.length ? m.topSongs : y.topSongs, t => M.tTitle(t) + ' — ' + M.tArtist(t))),
        card('linear-gradient(140deg,#0ea5e9,#6366f1)', h('div', null, 'أكتر فنانينك'), list(m.topArtists.length ? m.topArtists : y.topArtists, a => a.k)),
        card('linear-gradient(140deg,#16a34a,#0ea5e9)', h('div', null, 'أكتر ألبوماتك'), list(m.topAlbums.length ? m.topAlbums : y.topAlbums, a => a.title)),
        card('linear-gradient(140deg,#111827,#7c3aed)', h('div', null, 'السنة دي'), big(y.hours + ' ساعة'), h('div', null, y.artist ? 'أكتر فنان: ' + y.artist : ''))));
      const top = (m.topSongs.length ? m.topSongs : y.topSongs);
      body.append(h('div.btnrow', null, h('button.bigbtn.pri', { disabled: !top.length, on: { click: () => P.playList(ids(top), 0, { type: 'mix', key: 'replay' }, { restart: true }) } }, icon('play'), 'شغّل قايمة أكتر أغانيك')));
      if (!top.length) body.append(h('p.small-note', null, 'اسمع شوية وهنجهّزلك ملخصك هنا.'));
    }
  });

  /* ============================ NEW (collections) ============================ */
  M.roots.new = () => M.page({
    title: 'جديد',
    subs: [['library', pg => pg.refresh()]],
    build(body, pg) {
      const S = I.songs;
      if (!S.length) { body.append(emptyState('note', 'لسه مفيش أغاني', 'ضيف أغانيك وهتلاقي هنا أحدث حاجة عندك')); return; }
      const byAdded = M.sortSongs(S, 'added');
      const feat = h('div.hscroll');
      const lastAl = I.albums.slice().sort((a, b) => b.added - a.added)[0];
      if (lastAl) feat.append(h('button.wide', { on: { click: () => M.push(M.albumPage(lastAl.key)) } }, h('div.lbl', null, 'آخر ألبوم اتضاف'), h('b.ell.bidi', { style: { display: 'block', fontSize: '17px' } }, lastAl.title), h('small.t2.ell', { style: { display: 'block', marginBottom: '8px' } }, M.songs(lastAl.tracks.length) + (lastAl.year ? ' • ' + lastAl.year : '')), M.trackCover(lastAl.tracks[0], null, 640)));
      const lastF = I.folders.slice().sort((a, b) => Math.max(...b.tracks.map(t => t.added || 0)) - Math.max(...a.tracks.map(t => t.added || 0)))[0];
      if (lastF) feat.append(h('button.wide', { on: { click: () => M.push(M.folderPage(lastF.path)) } }, h('div.lbl', null, 'آخر مجلد اتضاف'), h('b.ell', { style: { display: 'block', fontSize: '17px' } }, lastF.name), h('small.t2', { style: { display: 'block', marginBottom: '8px' } }, M.songs(lastF.tracks.length)), folderCover(lastF)));
      const favs = S.filter(t => t.fav);
      if (favs.length) feat.append(h('button.wide', { on: { click: () => M.push(M.libPage('favorites')) } }, h('div.lbl', null, 'بتتحدث تلقائياً'), h('b', { style: { display: 'block', fontSize: '17px' } }, 'مفضلتك الكاملة'), h('small.t2', { style: { display: 'block', marginBottom: '8px' } }, M.songs(favs.length)), M.mosaic(favs.map(t => ({ src: M.artUrl(t, 640), key: M.tAlbum(t) || M.tTitle(t), title: M.tTitle(t) })), 'favs', 'المفضلة')));
      M.$$('.wide>.cover', feat).forEach(c => { c.style.width = '100%'; c.style.height = 'auto'; c.style.aspectRatio = '16/10'; c.style.borderRadius = '16px'; });
      body.append(h('div.sec', { style: { marginTop: '10px' } }, feat));

      // latest songs: 4-row horizontal grid
      const latest = byAdded.slice(0, 40), latestIds = ids(latest);
      const grid = h('div.hscroll', { style: { gap: '0 12px' } });
      for (let c = 0; c < latest.length; c += 4) {
        const col = h('div', { style: { width: 'calc(86vw)', maxWidth: '400px' } });
        latest.slice(c, c + 4).forEach((t, k) => { const r = M.songRow(t, { onPlay: () => P.playList(latestIds, c + k, { type: 'latest', key: 'latest' }) }); r.style.paddingInline = '0'; r.style.height = '58px'; col.append(r); });
        grid.append(col);
      }
      body.append(h('div.sec', null, M.secHead('أحدث الأغاني عندك', () => M.push(listPage('أحدث الأغاني عندك', () => M.sortSongs(I.songs, 'added'), { type: 'latest', key: 'latest' }))), grid));

      // top 100
      const seg = h('div.seg', { style: { marginBottom: '6px' } });
      const topBox = h('div');
      const drawTop = () => {
        M.clear(seg); M.clear(topBox);
        [['month', 'الشهر ده'], ['all', 'كل الوقت']].forEach(([k, l]) => seg.append(h('button' + (M.prefs.topMode === k ? '.on' : ''), { on: { click: () => { M.setPref('topMode', k); drawTop(); } } }, l)));
        const top = M.topSongs(M.prefs.topMode, 100);
        if (!top.length) { topBox.append(h('p.small-note', null, 'لما تسمع أغاني أكتر هيظهر ترتيبك هنا.')); return; }
        const tIds = ids(top);
        top.slice(0, 10).forEach((t, i) => {
          const d = M.prefs.topMode === 'month' ? M.rankDelta(t.id) : 0;
          topBox.append(M.songRow(t, { num: i + 1, onPlay: () => P.playList(tIds, i, { type: 'top', key: 'top' }), right: d ? h('span', { style: { color: d > 0 ? '#34C759' : '#FF3B30', fontSize: '12px' } }, d > 0 ? '▲' : '▼') : null }));
        });
      };
      drawTop();
      body.append(h('div.sec', null, M.secHead('أكتر 100 أغنية سمعتها', () => M.push(listPage('أكتر 100 أغنية سمعتها', () => M.topSongs(M.prefs.topMode, 100), { type: 'top', key: 'top' }, true))), seg, topBox));

      // genres
      if (I.genres.length) {
        const gg = h('div.ggrid');
        I.genres.slice(0, 12).forEach(g => { const [c1, c2] = M.toneFor('g' + g.name); gg.append(h('button.gcard', { style: { background: 'linear-gradient(135deg,' + c1 + ',' + c2 + ')' }, on: { click: () => M.push(M.genrePage(g.name)) } }, h('span', { style: { position: 'relative', zIndex: 1 } }, g.name), M.trackCover(g.tracks[0], 64))); });
        body.append(h('div.sec', null, M.secHead('حسب الجو والنوع'), gg));
      }
      // years & durations
      const chips = h('div.chips');
      M.decades().forEach(d => chips.append(h('button.chip', { on: { click: () => M.push(listPage(d.label, () => I.songs.filter(d.f), { type: 'year', key: d.label })) } }, d.label)));
      [['أغاني قصيرة وسريعة', t => t.dur > 0 && t.dur < 180000], ['أغاني متوسطة', t => t.dur >= 180000 && t.dur <= 420000], ['مقاطع طويلة وحفلات', t => t.dur > 420000]].forEach(([l, f]) => { if (I.songs.some(f)) chips.append(h('button.chip', { on: { click: () => M.push(listPage(l, () => I.songs.filter(f), { type: 'dur', key: l })) } }, icon('clock'), l)); });
      body.append(h('div.sec', null, M.secHead('حسب السنة والمدة'), chips));
      // unplayed
      const un = M.unplayed();
      if (un.length) {
        const row = h('div.hscroll');
        const uIds = ids(un);
        un.slice(0, 20).forEach((t, i) => row.append(M.tile({ cover: M.trackCover(t, 164), title: M.tTitle(t), sub: M.tArtist(t), onClick: () => P.playList(uIds, i, { type: 'unplayed', key: 'u' }) })));
        body.append(h('div.sec', null, M.secHead('أغاني لسه مسمعتهاش', null, h('button.lnk', { on: { click: () => P.playList(uIds, 0, { type: 'unplayed', key: 'u' }, { restart: true }) } }, 'شغّلهم كلهم')), row));
      }
    }
  });
  function listPage(title, getList, ctx, numbered) {
    return () => M.page({
      title, back: true,
      subs: [['library', pg => pg.refresh()]],
      build(body, pg) {
        const list = getList();
        body.append(h('div.btnrow', { style: { marginBottom: '12px' } }, h('button.bigbtn.pri', { on: { click: () => P.playList(ids(list), 0, ctx, { shuffle: false, restart: true }) } }, icon('play'), 'تشغيل'), h('button.bigbtn', { on: { click: () => P.playList(ids(list), 0, ctx, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط')));
        songList(body, list, ctx, { page: pg, numbered });
      }
    });
  }
  M.listPage = listPage;
  M.genrePage = name => listPage(name, () => (I.byGenre[name] || { tracks: [] }).tracks, { type: 'genre', key: name });
  function emptyState(ic, title, text, btns) { return h('div.empty', null, icon(ic), h('h3', null, title), h('p', null, text), btns || null); }
  M.emptyState = emptyState;

  /* ============================ LIBRARY ============================ */
  const LIBSEC = {
    playlists: ['playlist', 'قوائم التشغيل', () => D.playlists.filter(p => !p.folder).length],
    favorites: ['star', 'المفضلة', () => I.songs.filter(t => t.fav).length],
    artists: ['person', 'الفنانون', () => I.artists.length],
    albums: ['album', 'الألبومات', () => I.albums.length],
    songs: ['note', 'الأغاني', () => I.songs.length],
    folders: ['folder', 'المجلدات', () => I.folders.length],
    genres: ['tag', 'الأنواع', () => I.genres.length],
    composers: ['pen', 'المؤلفون والملحنون', () => I.composers.length],
    videos: ['video', 'الفيديوهات الموسيقية', () => D.videos.length]
  };
  M.LIBSEC = LIBSEC;
  M.roots.library = () => M.page({
    title: 'المكتبة',
    actions: [h('button.cbtn.glass', { 'aria-label': 'ترتيب الأقسام', on: { click: () => libOrderSheet() } }, icon('sort')), addBtn('library')],
    subs: [['library', pg => pg.refresh()], ['playlists', pg => pg.refresh()], ['pins', pg => pg.refresh()], ['pref:libSections', pg => pg.refresh()], ['pref:libHidden', pg => pg.refresh()]],
    build(body, pg) {
      renderPins(body);
      const list = h('div', { style: { marginTop: '12px' } });
      M.prefs.libSections.filter(k => LIBSEC[k] && !M.prefs.libHidden.includes(k)).forEach(k => list.append(M.navRow(LIBSEC[k][0], LIBSEC[k][1], LIBSEC[k][2](), () => M.push(M.libPage(k)))));
      body.append(list);
      const rec = [];
      const seen = new Set();
      for (const t of M.sortSongs(I.songs, 'added')) {
        const a = M.albumOf(t); const key = a ? a.key : t.id;
        if (seen.has(key)) continue; seen.add(key);
        rec.push(a ? M.tile({ cover: M.trackCover(a.tracks[0]), title: a.title, sub: a.artist, onClick: () => M.push(M.albumPage(a.key)), onLong: () => albumMenu(a) }) : M.tile({ cover: M.trackCover(t), title: M.tTitle(t), sub: M.tArtist(t), onClick: () => P.playList([t.id], 0, null) }));
        if (rec.length >= 12) break;
      }
      D.playlists.filter(p => !p.folder && p.created).sort((a, b) => b.created - a.created).slice(0, 2).forEach(p => rec.unshift(M.tile({ cover: M.plCover(p), title: p.name, sub: M.songs(p.items.length), onClick: () => M.push(M.playlistPage(p.id)) })));
      if (rec.length) body.append(h('div.sec', null, M.secHead('اتضافت قريب'), h('div.grid2', null, rec.slice(0, 12))));
      if (!I.songs.length) body.append(emptyState('library', 'مكتبتك فاضية', 'ضيف أغاني أو مجلد من جهازك', h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => M.addSongs() } }, 'اختار أغاني'), h('button.bigbtn', { on: { click: () => M.addFolder() } }, 'اختار مجلد'))));
    }
  });

  /* ---- Music Pins (max 6; long-press to reorder) ---- */
  function pinInfo(p) {
    if (p.type === 'song') { const t = M.track(p.key); return t && { title: M.tTitle(t), cover: M.trackCover(t), open: () => P.playList([t.id], 0, null) }; }
    if (p.type === 'album') { const a = I.byAlbum[p.key]; return a && { title: a.title, cover: M.trackCover(a.tracks[0]), open: () => M.push(M.albumPage(a.key)) }; }
    if (p.type === 'playlist') { const pl = M.playlist(p.key); return pl && { title: pl.name, cover: M.plCover(pl), open: () => M.push(M.playlistPage(pl.id)) }; }
    if (p.type === 'artist') { const a = I.byArtist[p.key]; return a && { title: a.name, cover: M.cover({ src: M.artUrl(a.tracks[0]), key: a.name, title: a.name, round: true }), open: () => M.push(M.artistPage(a.name)) }; }
    if (p.type === 'station') { const s = M.stationById(p.key); return s && !M.prefs.localOnly && { title: M.stName(s), cover: M.stationCover(s), open: () => P.playStation(s) }; }
  }
  function renderPins(body) {
    const live = D.pins.map(p => [p, pinInfo(p)]).filter(x => x[1]);
    if (!live.length) return;
    const grid = h('div.pins');
    live.forEach(([p, inf]) => {
      const el = h('button.pin', { on: { click: inf.open } }, inf.cover, h('small.ell.bidi', null, inf.title));
      el.addEventListener('contextmenu', e => { e.preventDefault(); M.sheet({ title: inf.title, options: [{ icon: 'pin', label: 'شيلها من المثبّتة', fn: () => M.togglePin(p.type, p.key) }] }); });
      grid.append(el);
    });
    M.sortable(grid, { item: '.pin', longPress: true, grid: true, cols: window.innerWidth >= 600 ? 6 : 3, gap: 12, onMove: (a, b) => { const live2 = D.pins.filter(p => pinInfo(p)); const [x] = live2.splice(a, 1); live2.splice(b, 0, x); D.pins = live2; M.save('pins'); M.emit('pins'); } });
    body.append(h('div', null, h('div.sech', null, h('h2', null, 'المثبّتة'), h('small.t2', null, 'اضغط مطوّل للترتيب')), grid));
  }
  M.togglePin = function (type, key) {
    const i = D.pins.findIndex(p => p.type === type && p.key === key);
    if (i >= 0) { D.pins.splice(i, 1); M.toast('اتشالت من المثبّتة'); }
    else { if (D.pins.length >= 6) { M.toast('تقدر تثبّت 6 حاجات بس — شيل واحدة الأول'); return; } D.pins.push({ type, key }); M.toast('اتثبّتت في أعلى المكتبة'); }
    M.save('pins'); M.emit('pins');
  };
  function libOrderSheet() {
    const box = h('div.list');
    const draw = () => {
      M.clear(box);
      M.prefs.libSections.forEach(k => {
        if (!LIBSEC[k]) return;
        const hidden = M.prefs.libHidden.includes(k);
        box.append(h('div.row', { style: { height: '54px' } }, icon(LIBSEC[k][0], 'acc'), h('div.tx', null, h('b', null, LIBSEC[k][1])),
          h('div.tr', null, M.sw(!hidden, v => { M.setPref('libHidden', v ? M.prefs.libHidden.filter(x => x !== k) : M.prefs.libHidden.concat(k)); }), h('span.handle', null, icon('lines')))));
      });
    };
    draw();
    M.sortable(box, { item: '.row', handle: '.handle', onMove: (a, b) => { const l = M.prefs.libSections.slice(); const [x] = l.splice(a, 1); l.splice(b, 0, x); M.setPref('libSections', l); draw(); } });
    M.sheet({ title: 'ترتيب أقسام المكتبة', body: box });
  }
  function albumMenu(a) {
    M.sheet({ title: a.title, options: [
      { icon: 'play', label: 'تشغيل', fn: () => P.playList(ids(a.tracks), 0, { type: 'album', key: a.key }, { restart: true }) },
      { icon: 'shuffle', label: 'خلط', fn: () => P.playList(ids(a.tracks), 0, { type: 'album', key: a.key }, { shuffleAll: true, restart: true }) },
      { icon: 'queue', label: 'شغّله بعد الأغنية دي', fn: () => P.addNext(ids(a.tracks)) },
      { icon: 'playlist', label: 'ضيفه لقائمة تشغيل', fn: () => M.addToPlaylistSheet(ids(a.tracks)) },
      { icon: 'pin', label: 'تثبيت في المكتبة', fn: () => M.togglePin('album', a.key) }] });
  }
  M.albumMenu = albumMenu;

  M.libPage = k => () => {
    switch (k) {
      case 'songs': return songsPage();
      case 'favorites': return M.page({ title: 'المفضلة', back: M.shell.tab !== 'favorites', subs: [['library', pg => pg.refresh()], ['fav', pg => pg.refresh()]], build(body, pg) {
        const list = M.sortSongs(I.songs.filter(t => t.fav), 'title');
        if (!list.length) { body.append(emptyState('star', 'مفيش مفضلة لسه', 'اضغط على النجمة جنب أي أغنية')); return; }
        body.append(h('div.btnrow', { style: { marginBottom: '12px' } }, h('button.bigbtn.pri', { on: { click: () => P.playList(ids(list), 0, { type: 'fav', key: 'fav' }, { restart: true }) } }, icon('play'), 'تشغيل'), h('button.bigbtn', { on: { click: () => P.playList(ids(list), 0, { type: 'fav', key: 'fav' }, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط')));
        songList(body, list, { type: 'fav', key: 'fav' }, { page: pg }); } });
      case 'albums': return M.page({ title: 'الألبومات', back: true, subs: [['library', pg => pg.refresh()]], build(body) {
        if (!I.albums.length) { body.append(emptyState('album', 'مفيش ألبومات', '')); return; }
        const g = h('div.grid2'); I.albums.forEach(a => g.append(M.tile({ cover: M.trackCover(a.tracks[0]), title: a.title, sub: a.artist, onClick: () => M.push(M.albumPage(a.key)), onLong: () => albumMenu(a) }))); body.append(g); } });
      case 'artists': return M.page({ title: 'الفنانون', back: true, subs: [['library', pg => pg.refresh()]], build(body, pg) {
        const list = h('div');
        I.artists.forEach(a => list.append(h('button.row', { on: { click: () => M.push(M.artistPage(a.name)) } }, M.cover({ src: M.artUrl(a.tracks[0]), key: a.name, title: a.name, w: 48, round: true }), h('div.tx', null, h('b.ell.bidi', null, a.name), h('small', null, M.songs(a.tracks.length))), h('div.tr', null, icon('chev', 't3')))));
        body.append(list); } });
      case 'folders': return foldersPage();
      case 'playlists': return playlistsPage();
      case 'genres': return M.page({ title: 'الأنواع', back: true, subs: [['library', pg => pg.refresh()]], build(body) {
        const gg = h('div.ggrid'); I.genres.forEach(g => { const [c1, c2] = M.toneFor('g' + g.name); gg.append(h('button.gcard', { style: { background: 'linear-gradient(135deg,' + c1 + ',' + c2 + ')' }, on: { click: () => M.push(M.genrePage(g.name)) } }, h('span', { style: { position: 'relative', zIndex: 1 } }, g.name), M.trackCover(g.tracks[0], 64))); });
        body.append(I.genres.length ? gg : emptyState('tag', 'مفيش أنواع', 'الأنواع بتظهر من بيانات أغانيك')); } });
      case 'composers': return M.page({ title: 'المؤلفون والملحنون', back: true, subs: [['library', pg => pg.refresh()]], build(body) {
        if (!I.composers.length) { body.append(emptyState('pen', 'مفيش أسماء ملحنين', 'بتظهر لو كانت مكتوبة في بيانات الأغاني')); return; }
        I.composers.forEach(c => body.append(M.navRow('pen', c.name, c.tracks.length, () => M.push(listPage(c.name, () => c.tracks, { type: 'composer', key: c.name }))))); } });
      case 'videos': return M.page({ title: 'الفيديوهات الموسيقية', back: true, subs: [['videos', pg => pg.refresh()]], build(body) {
        if (!D.videos.length) { body.append(emptyState('video', 'مفيش فيديوهات', 'الفيديوهات المحفوظة على جهازك هتظهر هنا')); return; }
        const g = h('div.grid2'); D.videos.forEach(v => g.append(M.tile({ cover: M.cover({ src: M.isNative ? '/art?s=640&u=' + encodeURIComponent(v.uri) : '', key: v.id, title: v.title }), title: M.cleanTitle(v.title), sub: v.dur ? M.fmt(v.dur) : '', onClick: () => M.playVideo(v) }))); body.append(g); } });
    }
    return M.roots.library();
  };
  M.roots.favorites = M.libPage('favorites');
  M.roots.folders = () => foldersPage(true);
  M.roots.playlists = () => playlistsPage(true);

  function songsPage() {
    return M.page({
      title: 'الأغاني', back: M.shell.tab === 'library',
      subs: [['library', pg => pg.refresh()]],
      build(body, pg) {
        const q = h('input', { placeholder: 'دوّر في أغانيك', type: 'search' });
        const box = h('div');
        const sortNames = { title: 'الاسم', artist: 'الفنان', album: 'الألبوم', added: 'الأحدث إضافة', plays: 'الأكتر سماعاً', dur: 'المدة' };
        const draw = () => {
          M.clear(box);
          let list = M.sortSongs(I.songs, M.prefs.songSort);
          const nq = M.norm(q.value);
          if (nq) { const hit = new Set(M.searchSongs(q.value, 5000).map(r => r.t.id)); list = list.filter(t => hit.has(t.id)); }
          const vl = songList(box, list, { type: 'songs', key: 'all' }, { page: pg });
          M.$$('.alpha,.alphabub', pg.el).forEach(x => x.remove());
          if (!nq && ['title', 'artist', 'album'].includes(M.prefs.songSort) && vl.scrollToIndex) M.alphaIndex(pg, list, M.prefs.songSort === 'title' ? M.tTitle : M.prefs.songSort === 'artist' ? M.tArtist : M.tAlbum, vl);
          sortBtn.lastChild.textContent = sortNames[M.prefs.songSort];
        };
        const sortBtn = h('button.chip', { on: { click: () => M.sheet({ title: 'ترتيب حسب', options: Object.keys(sortNames).map(k => ({ icon: M.prefs.songSort === k ? 'check' : 'sort', label: sortNames[k], fn: () => { M.setPref('songSort', k); draw(); } })) }) } }, icon('sort'), h('span', null, ''));
        body.append(h('div.sfield', null, icon('search'), q));
        body.append(h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => P.playList(ids(M.sortSongs(I.songs, M.prefs.songSort)), 0, { type: 'songs' }, { restart: true, shuffle: false }) } }, icon('play'), 'تشغيل الكل'), h('button.bigbtn', { on: { click: () => P.playList(ids(I.songs), 0, { type: 'songs' }, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط الكل')));
        body.append(h('div', { style: { padding: '12px var(--pad) 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, h('small.t2', null, M.songs(I.songs.length)), sortBtn));
        body.append(box);
        q.addEventListener('input', M.debounce(draw, 120));
        draw();
      }
    });
  }

  /* ---- folders (flat / nested; never shows full paths) ---- */
  function foldersPage(root) {
    return M.page({
      title: 'المجلدات', back: !root,
      actions: [h('button.cbtn.glass.acc', { 'aria-label': 'ضيف مجلد', on: { click: () => M.addFolder() } }, icon('plus'))],
      subs: [['library', pg => pg.refresh()], ['pref:folderMode', pg => pg.refresh()]],
      build(body) {
        const seg = h('div.seg', { style: { marginBottom: '10px' } });
        [['flat', 'كل المجلدات جنب بعض'], ['tree', 'المجلدات جوه بعضها']].forEach(([k, l]) => seg.append(h('button' + (M.prefs.folderMode === k ? '.on' : ''), { on: { click: () => M.setPref('folderMode', k) } }, l)));
        body.append(seg);
        if (!I.folders.length) { body.append(emptyState('folder', 'مفيش مجلدات', 'ضيف مجلد من جهازك')); return; }
        if (M.prefs.folderMode === 'flat') I.folders.forEach(f => body.append(folderRow(f)));
        else treeNodes('').forEach(n => body.append(treeRow(n)));
      }
    });
  }
  function folderRow(f) {
    return h('div.row', { role: 'button', on: { click: () => M.push(M.folderPage(f.path)) } }, h('div', { style: { width: '48px', height: '48px', position: 'relative', borderRadius: '8px', overflow: 'hidden', flex: 'none' } }, folderCover(f)), h('div.tx', null, h('b.ell.bidi', null, f.name), h('small', null, M.songs(f.tracks.length))),
      h('div.tr', null, h('button.more', { 'aria-label': 'خيارات', on: { click: e => { e.stopPropagation(); folderMenu(f); } } }, icon('more'))));
  }
  function folderMenu(f) {
    M.sheet({ title: f.name, options: [
      { icon: 'play', label: 'شغّل المجلد بالترتيب', fn: () => P.playList(ids(f.tracks), 0, { type: 'folder', key: f.path }, { shuffle: false, restart: true }) },
      { icon: 'shuffle', label: 'شغّل عشوائي', fn: () => P.playList(ids(f.tracks), 0, { type: 'folder', key: f.path }, { shuffleAll: true, restart: true }) },
      { icon: 'playlist', label: 'حوّله لقائمة تشغيل', fn: () => { const p = M.newPlaylist(f.name); M.addToPlaylist(p.id, ids(f.tracks), true); } },
      { icon: 'refresh', label: 'تحديث أغاني المجلد', fn: () => M.refreshLibrary(true) },
      { icon: 'eyeoff', label: 'إخفاء من المكتبة', danger: true, fn: () => { D.hiddenFolders.push(f.path); M.save('hiddenFolders'); M.rebuild(); M.toast('المجلد اتخفى من التطبيق بس — ملفاتك زي ما هي', [['تراجع', () => { D.hiddenFolders = D.hiddenFolders.filter(x => x !== f.path); M.save('hiddenFolders'); M.rebuild(); }]], 4000); } }] });
  }
  function treeNodes(parent) {
    // build nodes one level below `parent` from folder paths (root = common storage roots)
    const paths = I.folders.map(f => f.path);
    const roots = new Set();
    for (const p of paths) {
      const segs = p.split('/');
      if (!parent) {
        const sIdx = p.startsWith('saf:') ? 1 : Math.min(segs.length - 1, p.includes('/emulated/0/') ? 5 : 4);
        roots.add(segs.slice(0, Math.max(1, sIdx)).join('/'));
      } else if (p.startsWith(parent + '/')) roots.add(parent + '/' + p.slice(parent.length + 1).split('/')[0]);
    }
    return [...roots].map(r => ({ path: r, name: M.folderName(r.replace(/^saf:/, '')), tracks: I.folders.filter(f => f.path === r || f.path.startsWith(r + '/')).flatMap(f => f.tracks), self: I.byFolder[r], hasKids: paths.some(p => p.startsWith(r + '/')) })).sort((a, b) => M.cmp(a.name, b.name));
  }
  function treeRow(n) {
    return h('div.row', { role: 'button', on: { click: () => M.push(n.hasKids ? treePage(n) : M.folderPage(n.path)) } }, h('div', { style: { width: '48px', height: '48px', position: 'relative', borderRadius: '8px', overflow: 'hidden', flex: 'none' } }, folderCover(n)), h('div.tx', null, h('b.ell.bidi', null, n.name), h('small', null, M.songs(n.tracks.length))), h('div.tr', null, icon('chev', 't3')));
  }
  function treePage(n) {
    return () => M.page({ title: n.name, back: true, build(body, pg) {
      treeNodes(n.path).forEach(k => body.append(treeRow(k)));
      if (n.self) { body.append(h('div.sec', null, M.secHead('أغاني المجلد ده'))); songList(body, n.self.tracks, { type: 'folder', key: n.path }, { page: pg }); }
    } });
  }
  M.folderPage = path => () => M.page({
    title: (I.byFolder[path] || {}).name || 'مجلد', back: true,
    actions: [h('button.cbtn.glass', { 'aria-label': 'خيارات', on: { click: () => I.byFolder[path] && folderMenu(I.byFolder[path]) } }, icon('more'))],
    subs: [['library', pg => pg.refresh()]],
    build(body, pg) {
      const f = I.byFolder[path]; if (!f) { body.append(emptyState('folder', 'المجلد فاضي', '')); return; }
      body.append(h('div.btnrow', { style: { marginBottom: '12px' } }, h('button.bigbtn.pri', { on: { click: () => P.playList(ids(f.tracks), 0, { type: 'folder', key: path }, { restart: true, shuffle: false }) } }, icon('play'), 'تشغيل'), h('button.bigbtn', { on: { click: () => P.playList(ids(f.tracks), 0, { type: 'folder', key: path }, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط')));
      songList(body, f.tracks, { type: 'folder', key: path }, { page: pg });
    }
  });

  /* ---- playlists ---- */
  function playlistsPage(root, folderId) {
    return M.page({
      title: folderId ? (M.playlist(folderId) || {}).name : 'قوائم التشغيل', back: !root || !!folderId,
      subs: [['playlists', pg => pg.refresh()]],
      build(body) {
        if (!folderId) body.append(h('div.btnrow', { style: { marginBottom: '12px' } }, h('button.bigbtn.pri', { on: { click: () => M.newPlaylistSheet() } }, icon('plus'), 'قائمة جديدة'), h('button.bigbtn', { on: { click: () => M.newPlaylistSheet(null, true) } }, icon('folder'), 'مجلد قوائم')));
        const list = D.playlists.filter(p => (p.parent || '') === (folderId || ''));
        if (!list.length) { body.append(emptyState('playlist', 'مفيش قوائم هنا', 'اعمل قائمة وضيف فيها أغانيك')); return; }
        list.forEach(p => body.append(h('div.row', { role: 'button', on: { click: () => M.push(p.folder ? () => playlistsPage(false, p.id) : M.playlistPage(p.id)) } },
          p.folder ? M.cover({ key: p.id, title: p.name, w: 48 }) : M.plCover(p, 48),
          h('div.tx', null, h('b.ell.bidi', null, p.name), h('small', null, p.folder ? D.playlists.filter(x => x.parent === p.id).length + ' قوائم' : M.songs(p.items.length))),
          h('div.tr', null, h('button.more', { 'aria-label': 'خيارات', on: { click: e => { e.stopPropagation(); plMenu(p); } } }, icon('more'))))));
      }
    });
  }
  function plMenu(p) {
    const folders = D.playlists.filter(x => x.folder && x.id !== p.id);
    M.sheet({ title: p.name, options: [
      !p.folder ? { icon: 'play', label: 'تشغيل', fn: () => P.playList(p.items, 0, { type: 'playlist', key: p.id }, { restart: true }) } : null,
      !p.folder ? { icon: 'pin', label: 'تثبيت في المكتبة', fn: () => M.togglePin('playlist', p.id) } : null,
      !p.folder && folders.length ? { icon: 'folder', label: 'انقلها لمجلد', fn: () => M.sheet({ title: 'اختار المجلد', options: [{ icon: 'library', label: 'بره المجلدات', fn: () => { p.parent = ''; M.save('playlists'); M.emit('playlists'); } }].concat(folders.map(f => ({ icon: 'folder', label: f.name, fn: () => { p.parent = f.id; M.save('playlists'); M.emit('playlists'); } }))) }) } : null,
      { icon: 'edit', label: 'تغيير الاسم', fn: () => renamePl(p) },
      { icon: 'trash', label: 'حذف', danger: true, fn: () => M.dialog('تحذف «' + p.name + '»؟', 'الأغاني هتفضل في مكتبتك.', [['حذف القائمة', () => { D.playlists.forEach(x => { if (x.parent === p.id) x.parent = ''; }); D.playlists = D.playlists.filter(x => x.id !== p.id); D.pins = D.pins.filter(x => x.key !== p.id); M.save('pins'); M.save('playlists'); M.emit('playlists'); const cp = M.curPage(); if (cp && cp.def.title === p.name) M.pop(); }, true]]) }] });
  }
  function renamePl(p) {
    const inp = h('input', { value: p.name });
    M.sheet({ title: 'تغيير الاسم', body: h('div', null, h('div.field', null, h('div.in', null, inp)), h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => { p.name = M.safe(inp.value) || p.name; M.save('playlists'); M.emit('playlists'); M.closeSheet(); } } }, 'حفظ'))) });
  }
  M.playlistPage = pid => () => {
    let editing = false;
    return M.page({
      title: (M.playlist(pid) || {}).name || 'قائمة', large: false, back: true, hero: true,
      actions: [h('button.cbtn.glass', { 'aria-label': 'خيارات', on: { click: () => { const p = M.playlist(pid); p && plMenu(p); } } }, icon('more'))],
      subs: [['playlists', pg => pg.refresh()], ['library', pg => pg.refresh()]],
      build(body, pg) {
        const p = M.playlist(pid); if (!p) return;
        const tracks = p.items.map(M.track).filter(t => t && M.visibleTrack(t));
        const dur = tracks.reduce((s, t) => s + (t.dur || 0), 0);
        const cov = M.plCover(p); cov.style.cssText += ';width:min(64vw,280px);height:min(64vw,280px);margin:0 auto;border-radius:14px;box-shadow:0 18px 40px rgba(0,0,0,.28)';
        body.append(h('div.hero', null, cov, h('h1.bidi', null, p.name), p.desc ? h('div.meta.bidi', null, p.desc) : null, h('div.meta', null, M.songs(tracks.length) + (dur ? ' • ' + M.minutes(dur) : ''))));
        body.append(h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => P.playList(ids(tracks), 0, { type: 'playlist', key: pid }, { restart: true, shuffle: false }) } }, icon('play'), 'تشغيل'), h('button.bigbtn', { on: { click: () => P.playList(ids(tracks), 0, { type: 'playlist', key: pid }, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط')));
        const q = h('input', { placeholder: 'دوّر في القائمة', type: 'search' });
        const tools = h('div', { style: { display: 'flex', gap: '8px', padding: '14px var(--pad) 8px', alignItems: 'center' } },
          h('div.sfield', { style: { margin: 0, flex: 1, height: '38px' } }, icon('search'), q),
          h('button.chip' + (editing ? '.on' : ''), { on: { click: () => { editing = !editing; pg.refresh(); } } }, editing ? 'تم' : 'تعديل القائمة'),
          h('button.chip', { 'aria-label': 'ضيف أغاني', on: { click: () => multiPicker(p) } }, icon('plus')));
        body.append(tools);
        const box = h('div.list');
        const draw = () => {
          M.clear(box);
          const nq = M.norm(q.value);
          const shown = tracks.map((t, i) => [t, i]).filter(([t]) => !nq || M.norm(M.tTitle(t) + ' ' + M.tArtist(t)).includes(nq));
          const sIds = shown.map(x => x[0].id);
          shown.forEach(([t, i], k) => {
            const remove = () => { const at = p.items.indexOf(t.id); p.items.splice(at, 1); M.save('playlists'); M.emit('playlists'); M.toast('اتشالت من القائمة', [['تراجع', () => { p.items.splice(at, 0, t.id); M.save('playlists'); M.emit('playlists'); }]], 4000); };
            const r = M.songRow(t, { onPlay: () => !editing && P.playList(sIds, k, { type: 'playlist', key: pid }), handle: editing && !nq, menu: !editing, onRemove: remove, removeLabel: 'شيلها من القائمة' });
            if (editing) r.querySelector('.tr').prepend(h('button.more', { 'aria-label': 'إزالة', style: { color: '#FF3B30' }, on: { click: e => { e.stopPropagation(); remove(); } } }, icon('trash')));
            box.append(editing ? r : M.swipeRow(r, { start: () => { P.addNext([t.id]); M.toast('هتشتغل بعد الأغنية دي'); }, end: [['إزالة', 'trash', '#FF3B30', remove]] }));
          });
          if (!shown.length) box.append(h('p.small-note', null, tracks.length ? 'مفيش نتايج' : 'القائمة فاضية — اضغط + عشان تضيف أغاني'));
        };
        draw();
        q.addEventListener('input', M.debounce(draw, 120));
        if (editing) M.sortable(box, { item: '.row', handle: '.handle', scroller: () => pg.scroller, onMove: (a, b) => { const ord = p.items.filter(id => M.track(id) && M.visibleTrack(M.track(id))); const [x] = ord.splice(a, 1); ord.splice(b, 0, x); p.items = ord.concat(p.items.filter(id => !ord.includes(id))); M.save('playlists'); M.emit('playlists'); } });
        body.append(box);
      }
    });
  };
  function multiPicker(p) {
    const sel = new Set();
    const q = h('input', { placeholder: 'دوّر', type: 'search' });
    const box = h('div', { style: { maxHeight: '55vh', overflowY: 'auto' } });
    const draw = () => {
      M.clear(box);
      const nq = q.value;
      const list = (nq ? M.searchSongs(nq, 300).map(r => r.t) : M.sortSongs(I.songs, 'added').slice(0, 300));
      list.forEach(t => {
        const ck = h('span', { style: { width: '28px', height: '28px', borderRadius: '50%', border: '2px solid var(--acc)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: sel.has(t.id) ? 'var(--acc)' : 'none', color: '#fff', flex: 'none' } }, sel.has(t.id) ? icon('check') : null);
        box.append(h('button.row', { on: { click: () => { sel.has(t.id) ? sel.delete(t.id) : sel.add(t.id); draw(); } } }, ck, M.trackCover(t, 44), h('div.tx', null, h('b.ell.bidi', null, M.tTitle(t)), h('small.ell', null, M.tArtist(t)))));
      });
    };
    draw();
    q.addEventListener('input', M.debounce(draw, 150));
    M.sheet({ title: 'ضيف أغاني', right: h('button.minibtn', { on: { click: () => { M.closeSheet(); if (sel.size) M.addToPlaylist(p.id, [...sel]); } } }, 'إضافة'), body: h('div', null, h('div.sfield', { style: { marginBottom: '8px' } }, icon('search'), q), box) });
  }

  /* ---- album & artist pages ---- */
  M.albumPage = key => () => M.page({
    title: (I.byAlbum[key] || {}).title || '', large: false, back: true, hero: true,
    actions: [h('button.cbtn.glass', { 'aria-label': 'المفضلة', on: { click: () => { const a = I.byAlbum[key]; if (!a) return; const on = !a.tracks.every(t => t.fav); a.tracks.forEach(t => t.fav = on); M.save('tracks'); M.emit('fav'); M.toast(on ? 'الألبوم اتضاف للمفضلة' : 'الألبوم اتشال من المفضلة'); } } }, icon('star')),
      h('button.cbtn.glass', { 'aria-label': 'خيارات', on: { click: () => I.byAlbum[key] && albumMenu(I.byAlbum[key]) } }, icon('more'))],
    subs: [['library', pg => pg.refresh()]],
    build(body, pg) {
      const a = I.byAlbum[key]; if (!a) return;
      const [c1] = M.toneFor(a.title);
      const cov = M.trackCover(a.tracks[0], null, 640);
      body.append(h('div.hero', null, h('div.tint', { style: { background: 'linear-gradient(to bottom,' + c1 + ',transparent)' } }), cov, h('h1.bidi', null, a.title),
        h('div.by.bidi', { role: 'button', on: { click: () => M.push(M.artistPage(a.artist)) } }, a.artist), h('div.meta', null, [a.genre, a.year || ''].filter(Boolean).join(' • '))));
      M.artTint(cov, body.querySelector('.tint'));
      body.append(h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => P.playList(ids(a.tracks), 0, { type: 'album', key }, { restart: true, shuffle: false }) } }, icon('play'), 'تشغيل'), h('button.bigbtn.glass', { on: { click: () => P.playList(ids(a.tracks), 0, { type: 'album', key }, { shuffleAll: true, restart: true }) } }, icon('shuffle'), 'خلط')));
      body.append(h('div', { style: { height: '12px' } }));
      const discs = [...new Set(a.tracks.map(t => t.disc || 1))];
      const all = ids(a.tracks);
      discs.forEach(d => {
        if (discs.length > 1) body.append(h('div.sech', { style: { marginTop: '14px' } }, h('h2', { style: { fontSize: '17px' } }, ['الجزء الأول', 'الجزء الثاني', 'الجزء الثالث', 'الجزء الرابع'][d - 1] || ('الجزء ' + d))));
        const box = h('div.list');
        a.tracks.filter(t => (t.disc || 1) === d).forEach(t => { const i = all.indexOf(t.id); box.append(M.swipeRow(M.songRow(t, { num: t.track || i + 1, sub: M.tArtist(t) !== a.artist ? M.tArtist(t) : '', onPlay: () => P.playList(all, i, { type: 'album', key }), from: 'album' }), { start: () => { P.addNext([t.id]); M.toast('هتشتغل بعد الأغنية دي'); }, end: [['المفضلة', 'star', '#FF9500', () => M.setFav(t.id, !t.fav)]] })); });
        body.append(box);
      });
      const dur = a.tracks.reduce((s, t) => s + (t.dur || 0), 0);
      body.append(h('p.small-note', null, M.songs(a.tracks.length) + ' • ' + M.minutes(dur)));
      const more = I.albums.filter(x => x.artist === a.artist && x.key !== key);
      if (more.length) body.append(h('div.sec', null, M.secHead('ألبومات تانية لنفس الفنان'), h('div.hscroll', null, more.map(x => M.tile({ cover: M.trackCover(x.tracks[0], 164), title: x.title, sub: x.year || '', onClick: () => M.push(M.albumPage(x.key)) })))));
    }
  });
  /** Tint a header from the real artwork colours when available. */
  M.artTint = function (coverEl, tint) {
    const img = coverEl.querySelector('img'); if (!img || !tint) return;
    const go = () => M.colorsFrom(img).then(c => { if (c && c[0]) tint.style.background = 'linear-gradient(to bottom,' + c[0] + ',transparent)'; });
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
  };
  M.artistPage = name => () => M.page({
    title: name, large: false, back: true, hero: true,
    actions: [h('button.cbtn.glass', { 'aria-label': 'تثبيت', on: { click: () => M.togglePin('artist', name) } }, icon('pin'))],
    subs: [['library', pg => pg.refresh()]],
    onScroll: y => { const c = M.$('.artisthero .cover', M.curPage().el); if (c) c.style.transform = 'translateY(' + (y * 0.4) + 'px) scale(' + (1 + Math.max(0, -y) / 400) + ')'; },
    build(body, pg) {
      const a = I.byArtist[name]; if (!a) { body.append(emptyState('person', name, 'مفيش أغاني للفنان ده دلوقتي')); return; }
      const all = ids(a.tracks);
      const albums = I.albums.filter(x => x.artist === name || x.tracks.some(t => M.tArtist(t) === name));
      const coverSrcs = albums.slice(0, 4).map(x => ({ src: M.artUrl(x.tracks[0], 640), key: x.title, title: x.title }));
      const hero = coverSrcs.length >= 4 ? M.mosaic(coverSrcs, name, name) : M.cover({ src: M.artUrl(a.tracks[0], 640), key: name, title: name });
      body.append(h('div.artisthero', null, hero, h('h1.bidi', null, name), h('button.fab', { 'aria-label': 'شغّل محطة الفنان', on: { click: () => P.playList(ids(M.radioOrder(a.tracks)), 0, { type: 'artist', key: name }, { restart: true, shuffle: false }) } }, icon('play'))));
      const top = M.sortSongs(a.tracks, 'plays').slice(0, 5);
      body.append(h('div.sec', { style: { marginTop: '14px' } }, M.secHead('أكتر أغانيه اللي بتسمعها', () => M.push(listPage(name, () => M.sortSongs(a.tracks, 'plays'), { type: 'artist', key: name })))));
      const tIds = ids(top); const box = h('div.list'); top.forEach((t, i) => box.append(M.songRow(t, { onPlay: () => P.playList(tIds.concat(all.filter(x => !tIds.includes(x))), i, { type: 'artist', key: name }), from: 'artist' }))); body.append(box);
      const realAlbums = albums.filter(x => x.tracks.length > 1), singles = a.tracks.filter(t => { const al = M.albumOf(t); return !al || al.tracks.length === 1; });
      if (realAlbums.length) body.append(h('div.sec', null, M.secHead('الألبومات'), h('div.hscroll', null, realAlbums.map(x => M.tile({ cover: M.trackCover(x.tracks[0], 164), title: x.title, sub: x.year || '', onClick: () => M.push(M.albumPage(x.key)) })))));
      if (singles.length) { const sIds = ids(singles); body.append(h('div.sec', null, M.secHead('الأغاني المنفردة'), h('div.hscroll', null, singles.slice(0, 20).map((t, i) => M.tile({ cover: M.trackCover(t, 164), title: M.tTitle(t), sub: t.year || '', onClick: () => P.playList(sIds, i, { type: 'artist', key: name }) }))))); }
      const vids = D.videos.filter(v => M.norm(v.artist || v.title).includes(M.norm(name)));
      if (vids.length) body.append(h('div.sec', null, M.secHead('الفيديوهات'), h('div.hscroll', null, vids.map(v => M.tile({ cover: M.cover({ src: M.isNative ? '/art?s=640&u=' + encodeURIComponent(v.uri) : '', key: v.id, title: v.title, w: 164 }), title: M.cleanTitle(v.title), onClick: () => M.playVideo(v) })))));
      const note = h('textarea', { placeholder: 'اكتب ملاحظاتك عن الفنان… بتتحفظ على جهازك بس', style: { width: '100%', minHeight: '90px', border: 0, background: 'none', outline: 0, padding: '12px', resize: 'vertical' } });
      note.value = D.artistNotes[name] || '';
      note.addEventListener('input', M.debounce(() => { D.artistNotes[name] = note.value; M.save('artistNotes'); }, 400));
      body.append(h('div.sec', null, M.secHead('ملاحظاتك'), h('div.card', null, note)));
    }
  });

  M.playVideo = function (v) {
    M.P.playing && M.P.toggle();
    const src = M.isNative ? '/media?u=' + encodeURIComponent(v.uri) : v.uri;
    const el = h('div.video', null, h('video', { src, controls: true, autoplay: true, playsinline: true }), h('button.cbtn', { 'aria-label': 'إغلاق', on: { click: () => { el.remove(); M._video = null; } } }, icon('close')));
    document.body.append(el);
    M._video = () => { el.remove(); M._video = null; };
  };

  /* ============================ SEARCH ============================ */
  M.roots.search = () => {
    let input, filter = 'all', results, rendered = '';
    const pg = M.page({
      title: 'البحث',
      subs: [['library', p => doSearch(true)], ['pref:localOnly', p => doSearch(true)]],
      onShow: () => setTimeout(() => { if (input && !input.value && window.innerWidth < 900) input.focus(); }, 300),
      build(body) {
        input = h('input', { type: 'search', placeholder: M.prefs.localOnly ? 'ابحث عن أغنية أو فنان' : 'ابحث عن أغنية، فنان، أو محطة راديو', enterkeyhint: 'search', autocomplete: 'off' });
        const clr = h('button.clr.hidden', { 'aria-label': 'مسح', on: { pointerdown: e => { e.preventDefault(); input.value = ''; doSearch(); input.focus(); } } }, icon('close'));
        body.append(h('div.sfield', null, icon('search'), input, clr));
        const chips = h('div.chips', { style: { marginTop: '10px' } });
        const drawChips = () => { M.clear(chips); [['all', 'الكل'], ['songs', 'أغاني'], ['radio', 'محطات راديو']].filter(([k]) => !(k === 'radio' && M.prefs.localOnly)).forEach(([k, l]) => chips.append(h('button.chip' + (filter === k ? '.on' : ''), { on: { click: () => { filter = k; drawChips(); doSearch(true); } } }, l))); };
        drawChips();
        body.append(chips);
        results = h('div', { style: { marginTop: '8px' } });
        body.append(results);
        const ds = M.debounce(() => doSearch(), M.lite ? 90 : 40);
        input.addEventListener('input', () => { clr.classList.toggle('hidden', !input.value); ds(); });
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { input.blur(); remember(input.value); } });
        doSearch(true);
      }
    });
    M.searchSet = v => { if (input) { input.value = v; doSearch(); } };
    M.searchBlur = () => input && input.blur();
    function remember(v) { v = (v || '').trim(); if (!v) return; D.searches = [v].concat(D.searches.filter(x => x !== v)).slice(0, 8); M.save('searches'); }
    function doSearch(force) {
      if (!results) return;
      const q = input.value.trim();
      const sig = q + '|' + filter + '|' + I.version;
      if (!force && sig === rendered) return;
      rendered = sig;
      M.clear(results);
      if (!q) { idle(); return; }
      const songs = filter === 'radio' ? [] : M.searchSongs(q, 150);
      const sts = filter === 'songs' || M.prefs.localOnly ? [] : M.searchStations(q);
      const nq = M.norm(q);
      const arts = filter === 'all' ? I.artists.filter(a => M.norm(a.name).includes(nq)).slice(0, 8) : [];
      const albs = filter === 'all' ? I.albums.filter(a => M.norm(a.title + ' ' + a.artist).includes(nq)).slice(0, 10) : [];
      if (!songs.length && !sts.length && !arts.length && !albs.length) {
        results.append(h('div.empty', null, icon('search'), h('h3', null, 'ملقيناش حاجة بالاسم ده'), h('div.btnrow', { style: { flexDirection: 'column' } },
          h('button.bigbtn', { on: { click: () => M.addSongs() } }, icon('note'), 'ضيف أغنية من جهازك'),
          M.prefs.localOnly ? null : h('button.bigbtn', { on: { click: () => M.stationEditor(null, q) } }, icon('radio'), 'ضيف محطة راديو جديدة'))));
        return;
      }
      if (arts.length) results.append(h('div.sec', { style: { marginTop: '12px' } }, M.secHead('الفنانون'), h('div.hscroll', null, arts.map(a => h('button.tile', { style: { width: '96px', textAlign: 'center' }, on: { click: () => { remember(q); M.push(M.artistPage(a.name)); } } }, M.cover({ src: M.artUrl(a.tracks[0]), key: a.name, title: a.name, w: 88, round: true }), h('small.ell.bidi', { style: { marginTop: '6px', color: 'var(--t1)' } }, a.name))))));
      if (sts.length) {
        const box = h('div.list');
        sts.slice(0, filter === 'radio' ? 100 : 5).forEach(s => box.append(M.stationRow(s, () => remember(q))));
        results.append(h('div.sec', { style: { marginTop: '14px' } }, M.secHead('محطات راديو'), box));
      }
      if (albs.length) results.append(h('div.sec', null, M.secHead('الألبومات'), h('div.hscroll', null, albs.map(a => M.tile({ cover: M.trackCover(a.tracks[0], 164), title: a.title, sub: a.artist, onClick: () => { remember(q); M.push(M.albumPage(a.key)); } })))));
      if (songs.length) {
        const sIds = songs.map(r => r.t.id);
        const box = h('div.list');
        songs.forEach((r, i) => box.append(M.songRow(r.t, { line: r.line && r.line.text, onPlay: () => { remember(q); P.playList(sIds, i, { type: 'search', key: q }); if (r.line && r.line.t > 0) setTimeout(() => P.seek(r.line.t), 600); } })));
        results.append(h('div.sec', { style: { marginTop: '14px' } }, M.secHead('أغاني'), box));
      }
    }
    function idle() {
      if (D.searches.length) {
        const c = h('div.chips', { style: { flexWrap: 'wrap' } });
        D.searches.forEach(s => c.append(h('button.chip', { on: { click: () => { input.value = s; doSearch(); } } }, icon('clock'), s)));
        results.append(h('div.sec', { style: { marginTop: '18px' } }, M.secHead('دوّرت عليها قريب', null, h('button.lnk', { on: { click: () => { D.searches = []; M.save('searches'); doSearch(true); } } }, 'مسح الكل')), c));
      }
      const cards = [];
      I.genres.slice(0, 10).forEach(g => cards.push([g.name, () => M.push(M.genrePage(g.name)), g.tracks[0]]));
      if (!M.prefs.localOnly) M.stationCats().forEach(c => cards.push([c.label, () => { M.showTab('radio'); M.radioFilter && M.radioFilter(c.key); }, null]));
      if (cards.length) {
        const gg = h('div.ggrid');
        cards.forEach(([l, fn, t]) => { const [c1, c2] = M.toneFor('g' + l); gg.append(h('button.gcard', { style: { background: 'linear-gradient(135deg,' + c1 + ',' + c2 + ')' }, on: { click: fn } }, h('span', { style: { position: 'relative', zIndex: 1 } }, l), t ? M.trackCover(t, 64) : null)); });
        results.append(h('div.sec', null, M.secHead('تصفّح'), gg));
      }
    }
    return pg;
  };

  /* ============================ add sheet & import ============================ */
  M.addSheet = function (where) {
    const o = {
      songs: { icon: 'note', label: 'اختار أغاني من جهازك', fn: () => M.addSongs() },
      folder: { icon: 'folder', label: 'اختار مجلد كامل', fn: () => M.addFolder() },
      station: M.prefs.localOnly ? null : { icon: 'radio', label: 'ضيف محطة راديو جديدة', fn: () => M.stationEditor() },
      import: M.prefs.localOnly ? null : { icon: 'download', label: 'استيراد قائمة محطات جاهزة', fn: () => M.importStations() },
      playlist: { icon: 'playlist', label: 'قائمة تشغيل جديدة', fn: () => M.newPlaylistSheet() }
    };
    const order = where === 'radio' ? ['station', 'import', 'songs', 'folder', 'playlist'] : ['songs', 'folder', 'playlist', 'station'];
    M.sheet({ title: 'إضافة', options: order.map(k => o[k]) });
  };
  let progressClose = null;
  function progress(on) { if (on) { progressClose && progressClose(); progressClose = M.toast('بنرتّبلك أغانيك...', null, 60000); } else if (progressClose) { progressClose(); progressClose = null; } }
  M.scanProgress = progress;
  M.addSongs = function () {
    if (M.isNative) { progress(true); M.native.pickFiles('add', true); return; }
    const inp = h('input', { type: 'file', multiple: true, accept: 'audio/*,video/*' });
    inp.onchange = () => M.addWebFiles([...inp.files]);
    inp.click();
  };
  M.addFolder = function () {
    if (M.isNative) { M.native.pickFolder(); return; }
    const inp = h('input', { type: 'file', multiple: true, webkitdirectory: true });
    inp.onchange = () => M.addWebFiles([...inp.files].filter(f => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i.test(f.name)));
    inp.click();
  };
  M.addWebFiles = async function (files) {
    if (!files.length) return;
    progress(true);
    const items = [];
    for (const f of files) {
      const id = 'web:' + M.hash(f.name + f.size + f.lastModified);
      const dur = await new Promise(res => { const a = new Audio(); const u = URL.createObjectURL(f); a.preload = 'metadata'; a.onloadedmetadata = () => { res(a.duration * 1000 || 0); URL.revokeObjectURL(u); }; a.onerror = () => { res(0); URL.revokeObjectURL(u); }; a.src = u; setTimeout(() => res(0), 4000); });
      const rel = f.webkitRelativePath ? f.webkitRelativePath.split('/').slice(0, -1).join('/') : '';
      items.push({ id, uri: 'idb:' + id, file: f.name, title: '', artist: '', album: '', dur: Math.round(dur), size: f.size, added: Date.now(), folder: 'saf:' + (rel || 'ملفات اخترتها'), _f: f });
    }
    const r = M.mergeFiles(items.map(x => { const { _f, ...rest } = x; return rest; }));
    for (const x of items) if (M.track(x.id)) await M.fileSet(x.id, x._f);
    progress(false);
    M.toast(r.added ? (r.added === 1 ? 'تمت إضافة أغنية لمكتبتك' : 'تمت إضافة ' + M.songs(r.added) + ' لمكتبتك') : (r.dup === 1 ? 'الأغنية دي موجودة عندك بالفعل' : 'الأغاني دي موجودة عندك بالفعل'));
  };
})(window.M);
