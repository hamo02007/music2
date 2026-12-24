/* Shell: floating Liquid-Glass tab bar + search bubble, mini player, per-tab navigation stacks,
   collapsing headers, sheets, toasts, dialogs, swipe rows, drag-to-reorder, virtual lists. */
'use strict';
(function (M) {
  const { h, icon } = M;
  const D = M.data, P = M.P;

  /* ======================= toasts / dialogs / sheets ======================= */
  let toastBox;
  M.toast = function (msg, actions, ms) {
    if (!toastBox) document.body.append(toastBox = h('div.toasts', { 'aria-live': 'polite' }));
    msg = M.safe(msg);
    const t = h('div.toast.glass', null, h('span', null, msg));
    (actions || []).forEach(([label, fn]) => t.append(h('button', { on: { click: () => { fn(); close(); } } }, label)));
    while (toastBox.children.length > 1) toastBox.firstChild.remove();
    toastBox.append(t);
    let done = false;
    const close = () => { if (done) return; done = true; t.classList.add('out'); setTimeout(() => t.remove(), 360); };
    setTimeout(close, ms || 2600);
    return close;
  };
  M.dialog = function (title, text, buttons, cancelLabel) {
    const scrim = h('div.scrim'), dlg = h('div.dialog.glass', { role: 'dialog' }, h('h3', null, title), text ? h('p', null, text) : null);
    const acts = h('div.acts');
    const close = () => { scrim.classList.remove('on'); dlg.classList.remove('on'); setTimeout(() => { scrim.remove(); dlg.remove(); }, 250); M._dialog = null; };
    buttons.forEach(([l, fn, danger]) => acts.append(h('button' + (danger ? '.danger' : ''), { on: { click: () => { close(); fn && fn(); } } }, l)));
    acts.append(h('button', { style: { background: 'none', color: 'var(--t2)' }, on: { click: close } }, cancelLabel || 'إلغاء'));
    dlg.append(acts);
    scrim.addEventListener('click', close);
    document.body.append(scrim, dlg);
    requestAnimationFrame(() => { scrim.classList.add('on'); dlg.classList.add('on'); });
    M._dialog = close;
  };
  const sheets = [];
  M.sheet = function (o) {
    const scrim = h('div.scrim'), sh = h('div.sheet', { role: 'dialog' });
    sh.append(h('div.grab'));
    if (o.title || o.right) sh.append(h('div.sh-h', null, h('h3', null, o.title || ''), o.right || null));
    if (o.preview) sh.append(o.preview);
    const body = h('div.sh-b');
    if (o.body) body.append(o.body);
    (o.options || []).forEach(op => { if (!op) return; body.append(h('button.opt' + (op.danger ? '.danger' : ''), { on: { click: () => { if (!op.keep) M.closeSheet(); setTimeout(op.fn, op.keep ? 0 : 120); } } }, icon(op.icon || 'chev'), h('span', null, op.label))); });
    sh.append(body);
    document.body.append(scrim, sh);
    const rec = { scrim, sh, onClose: o.onClose };
    sheets.push(rec);
    requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add('on'); sh.classList.add('on'); }));
    scrim.addEventListener('click', () => M.closeSheet());
    // drag-down to dismiss from the grab area / header
    let y0 = null, dy = 0;
    sh.addEventListener('pointerdown', e => { if (e.target.closest('.sh-b') && body.scrollTop > 0) return; if (e.target.closest('input,textarea,button,.sw,input[type=range]')) return; y0 = e.clientY; dy = 0; sh.style.transition = 'none'; });
    sh.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); if (dy > 4) sh.style.transform = 'translateY(' + dy + 'px)'; });
    const end = () => { if (y0 == null) return; y0 = null; sh.style.transition = ''; sh.style.transform = ''; if (dy > 90) M.closeSheet(); };
    sh.addEventListener('pointerup', end); sh.addEventListener('pointercancel', end);
    return { el: sh, body, close: () => M.closeSheet() };
  };
  M.closeSheet = function () {
    const r = sheets.pop(); if (!r) return false;
    r.scrim.classList.remove('on'); r.sh.classList.remove('on');
    setTimeout(() => { r.scrim.remove(); r.sh.remove(); }, 340);
    r.onClose && r.onClose();
    return true;
  };
  M.sheetOpen = () => sheets.length > 0;
  M.sw = (on, fn) => { const s = h('button.sw' + (on ? '.on' : ''), { role: 'switch', 'aria-checked': String(!!on) }); s.addEventListener('click', e => { e.stopPropagation(); const v = !s.classList.contains('on'); s.classList.toggle('on', v); s.setAttribute('aria-checked', String(v)); M.haptic(); fn(v); }); return s; };
  M.range = (min, max, step, val, fn, onEnd) => {
    const r = h('input', { type: 'range', min, max, step, value: val });
    const paint = () => r.style.setProperty('--p', ((r.value - min) / (max - min) * 100) + '%');
    paint(); r.addEventListener('input', () => { paint(); fn && fn(+r.value); }); if (onEnd) r.addEventListener('change', () => onEnd(+r.value));
    return r;
  };

  /* ======================= navigation shell ======================= */
  const TABDEF = {
    home: { label: 'الرئيسية', icon: 'home' }, new: { label: 'جديد', icon: 'grid' }, radio: { label: 'الراديو', icon: 'radio' },
    library: { label: 'المكتبة', icon: 'library' }, folders: { label: 'المجلدات', icon: 'folder' }, favorites: { label: 'المفضلة', icon: 'star' },
    playlists: { label: 'القوائم', icon: 'playlist' }, search: { label: 'البحث', icon: 'search' }
  };
  M.TABDEF = TABDEF;
  const S = M.shell = { tab: null, stacks: {}, views: {} };
  M.visibleTabs = function () {
    let t = M.prefs.tabs.filter(k => TABDEF[k] && k !== 'search');
    if (M.prefs.localOnly) t = t.filter(k => k !== 'radio');
    if (!t.includes('library')) t.push('library');
    return t.slice(0, 4);
  };

  M.buildShell = function () {
    const app = M.$('#app');
    M.clear(app);
    S.sidebar = h('nav.sidebar.glass');
    S.main = h('main.main');
    S.dock = h('div.dock');
    app.append(S.sidebar, S.main, S.dock);
    S.tabbar = h('div.tabbar.glass', { role: 'tablist' });
    S.search = h('button.searchbub.glass', { 'aria-label': 'البحث', on: { click: () => M.showTab('search') } }, icon('search'));
    S.mini = buildMini();
    S.dock.append(S.mini, S.tabbar, S.search);
    renderTabs();
    M.on('pref:tabs', renderTabs); M.on('pref:localOnly', renderTabs);
    M.on('library', renderSidebar); M.on('playlists', renderSidebar);
    setInsets();
  };
  function renderTabs() {
    M.clear(S.tabbar);
    for (const k of M.visibleTabs()) {
      S.tabbar.append(h('button.tab' + (S.tab === k ? '.on' : ''), { role: 'tab', 'data-k': k, on: { click: () => tabTap(k) } }, icon(TABDEF[k].icon), h('span.ell', null, TABDEF[k].label)));
    }
    if (S.tab && S.tab !== 'search' && !M.visibleTabs().includes(S.tab)) M.showTab(M.visibleTabs()[0]);
    renderSidebar();
  }
  function renderSidebar() {
    if (!S.sidebar) return;
    M.clear(S.sidebar);
    const inp = h('input', { placeholder: 'ابحث', on: { focus: () => M.showTab('search'), input: e => { M.showTab('search'); M.searchSet && M.searchSet(e.target.value); } } });
    S.sidebar.append(h('div.sfield', null, icon('search'), inp));
    for (const k of M.visibleTabs()) S.sidebar.append(h('button.sitem' + (S.tab === k ? '.on' : ''), { on: { click: () => tabTap(k) } }, icon(TABDEF[k].icon), TABDEF[k].label));
    S.sidebar.append(h('h4', null, 'المكتبة'));
    [['songs', 'الأغاني', 'note'], ['albums', 'الألبومات', 'album'], ['artists', 'الفنانون', 'person'], ['folders', 'المجلدات', 'folder'], ['favorites', 'المفضلة', 'star']].forEach(([k, l, ic]) =>
      S.sidebar.append(h('button.sitem', { on: { click: () => { M.showTab('library'); M.push(M.libPage(k)); } } }, icon(ic), l)));
    S.sidebar.append(h('h4', null, h('span', null, 'قوائم التشغيل'), h('button.cbtn.acc', { 'aria-label': 'قائمة جديدة', on: { click: () => M.newPlaylistSheet() } }, icon('plus'))));
    D.playlists.filter(p => !p.folder).slice(0, 30).forEach(p => S.sidebar.append(h('button.sitem', { on: { click: () => { M.showTab('library'); M.push(M.playlistPage(p.id)); } } }, icon('playlist'), h('span.ell', null, p.name))));
  }
  function tabTap(k) {
    if (S.tab === k) {
      const st = S.stacks[k];
      if (st.length > 1) M.pop(); else { const sc = st[0].scroller; sc.scrollTo({ top: 0, behavior: 'smooth' }); }
      return;
    }
    M.showTab(k);
  }
  M.showTab = function (k) {
    if (!S.stacks[k]) {
      const view = h('div.tabview', { 'data-tab': k });
      S.main.append(view);
      S.views[k] = view; S.stacks[k] = [];
      const root = M.roots[k] ? M.roots[k]() : M.libPage(k)();
      pushInto(k, root, true);
    }
    S.tab = k;
    for (const key in S.views) S.views[key].classList.toggle('on', key === k);
    M.$$('.tab', S.tabbar).forEach(b => b.classList.toggle('on', b.dataset.k === k));
    S.search.classList.toggle('on', k === 'search');
    renderSidebar();
    expandDock();
    const top = S.stacks[k][S.stacks[k].length - 1];
    top && top.onShow && top.onShow();
  };

  /** page factory: def = {title, large, back, actions:[el], build(body, page), onShow, destroy} */
  M.page = function (def) {
    const el = h('section.page');
    const scroller = h('div.scroller');
    const bg = h('div.bg.glass');
    const ctitle = h('div.ctitle.ell', null, def.title || '');
    const topbar = h('header.topbar', null, bg);
    const pg = { def, el, scroller, topbar, title: def.title };
    if (def.back) topbar.append(h('button.cbtn.glass', { 'aria-label': 'رجوع', on: { click: () => M.pop() } }, icon('back')));
    topbar.append(ctitle, h('div.sp'));
    (def.actions || []).forEach(a => topbar.append(a));
    if (def.large !== false && def.title) {
      const bt = h('div.bigtitle', null, h('h1', null, def.title, def.sub ? h('span.sub', null, def.sub) : null));
      scroller.append(bt);
      pg.big = bt;
    } else if (def.title && !def.hero) topbar.classList.add('solid');
    el.append(scroller, topbar);
    let lastY = 0;
    const onScroll = M.raf(() => {
      const y = scroller.scrollTop;
      const solid = def.large === false && !def.hero ? true : y > (def.hero ? 220 : 44);
      topbar.classList.toggle('solid', solid);
      if (def.onScroll) def.onScroll(y);
      if (y > lastY + 6 && y > 80) compactDock(); else if (y < lastY - 6) expandDock();
      lastY = y;
    });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    pg.refresh = () => { M.clear(scroller); if (pg.big) scroller.append(pg.big); def.build(scroller, pg); };
    def.build(scroller, pg);
    return pg;
  };
  function pushInto(tab, pg, root) {
    const st = S.stacks[tab];
    const prev = st[st.length - 1];
    st.push(pg);
    S.views[tab].append(pg.el);
    if (!root) { pg.el.classList.add('enter'); setTimeout(() => { pg.el.classList.remove('enter'); prev && prev.el.classList.add('under'); }, 330); }
    if (pg.def.subs) pg.unsubs = pg.def.subs.map(([ch, fn]) => M.on(ch, () => fn(pg)));
    pg.def.onShow && pg.def.onShow(pg);
  }
  M.push = function (pgOrFactory) {
    const pg = typeof pgOrFactory === 'function' ? pgOrFactory() : pgOrFactory;
    if (S.tab === 'search' && M.searchBlur) M.searchBlur();
    pushInto(S.tab, pg, false);
    expandDock();
    return pg;
  };
  M.pop = function () {
    const st = S.stacks[S.tab];
    if (!st || st.length < 2) return false;
    const pg = st.pop();
    const prev = st[st.length - 1];
    prev.el.classList.remove('under');
    pg.el.classList.add('leave');
    setTimeout(() => pg.el.remove(), 260);
    (pg.unsubs || []).forEach(f => f());
    pg.def.destroy && pg.def.destroy(pg);
    prev.def.onShow && prev.def.onShow(prev);
    return true;
  };
  M.curPage = () => { const st = S.stacks[S.tab]; return st && st[st.length - 1]; };
  M.refreshAll = function () { for (const k in S.stacks) for (const pg of S.stacks[k]) pg.refresh(); };

  /* dock compaction (iOS 26 behaviour) */
  function compactDock() { if (window.innerWidth < 900) S.dock && S.dock.classList.add('compact'); }
  function expandDock() { S.dock && S.dock.classList.remove('compact'); }
  M.expandDock = expandDock;
  function setInsets() {
    const hasMini = !!P.cur();
    const wide = window.innerWidth >= 900;
    const inset = wide ? (hasMini ? 100 : 20) : (hasMini ? 10 + 62 + 8 + 58 + 18 : 10 + 62 + 18);
    document.documentElement.style.setProperty('--bottom-inset', inset + 'px');
  }
  M.setInsets = setInsets;
  window.addEventListener('resize', M.debounce(() => { setInsets(); }, 120));

  /* ======================= Mini player (bottom accessory) ======================= */
  function buildMini() {
    const cv = h('div.cv');
    const tt = h('b.ell.bidi'), sub = h('small.ell.bidi');
    const slide = h('div.slide', null, cv, h('div.meta', null, tt, sub));
    const pp = h('button.mb', { 'aria-label': 'تشغيل' , on: { click: e => { e.stopPropagation(); M.haptic(); P.toggle(); } } });
    const nx = h('button.mb', { 'aria-label': 'التالي', on: { click: e => { e.stopPropagation(); M.haptic(); if (P.isRadio()) M.setFav(P.cur(), !M.isFav(P.cur())); else P.next(); } } });
    const wide = h('div.wide', null,
      h('button.mb', { 'aria-label': 'السابق', on: { click: e => { e.stopPropagation(); P.prev(); } } }, icon('prev')));
    const prog = h('div.prog', null, h('i'));
    const el = h('div.mini.glass.off', { role: 'button', 'aria-label': 'افتح شاشة التشغيل' }, slide, wide, pp, nx, prog);
    el.addEventListener('click', () => M.openNowPlaying());
    // gestures: horizontal swipe = change track, swipe up = open
    let x0, y0, dx = 0, dy = 0, mode = null;
    el.addEventListener('pointerdown', e => { if (e.target.closest('.mb')) return; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; mode = null; });
    el.addEventListener('pointermove', e => {
      if (x0 == null) return;
      dx = e.clientX - x0; dy = e.clientY - y0;
      if (!mode && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) mode = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (mode === 'x' && !P.isRadio()) slide.style.transform = 'translateX(' + dx + 'px)';
    });
    const end = () => {
      if (x0 == null) return;
      const w = el.offsetWidth; x0 = null;
      if (mode === 'x' && !P.isRadio()) {
        if (Math.abs(dx) > w * 0.28) {
          const forward = M.rtl() ? dx > 0 : dx < 0;
          slide.style.transition = 'transform .2s'; slide.style.transform = 'translateX(' + (dx > 0 ? w : -w) + 'px)';
          M.haptic(); setTimeout(() => { slide.style.transition = 'none'; slide.style.transform = 'translateX(' + (dx > 0 ? -w : w) + 'px)'; forward ? P.next() : P.prev();
            requestAnimationFrame(() => { slide.style.transition = 'transform .28s cubic-bezier(.3,1.3,.5,1)'; slide.style.transform = ''; }); }, 200);
        } else { slide.style.transition = 'transform .3s cubic-bezier(.3,1.4,.5,1)'; slide.style.transform = ''; }
        setTimeout(() => { slide.style.transition = ''; }, 520);
        el.addEventListener('click', stop, { capture: true, once: true });
      } else if (mode === 'y' && dy < -36) { el.addEventListener('click', stop, { capture: true, once: true }); M.openNowPlaying(); }
      else if (mode) el.addEventListener('click', stop, { capture: true, once: true });
      mode = null;
    };
    const stop = e => e.stopPropagation();
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);

    const render = () => {
      const id = P.cur();
      el.classList.toggle('off', !id);
      setInsets();
      if (!id) return;
      const radio = P.isRadio();
      if (radio) {
        const s = M.stationById(id);
        M.clear(cv).append(M.stationCover(s, 42), h('span.live'));
        tt.textContent = M.stName(s); sub.textContent = P.radioMeta || M.stSub(s);
      } else {
        const t = M.track(id);
        if (!t) return;
        M.clear(cv).append(M.trackCover(t, 42));
        tt.textContent = M.tTitle(t); sub.textContent = M.tArtist(t);
      }
      prog.classList.toggle('live', radio);
      M.clear(nx).append(radio ? icon(M.isFav(id) ? 'starf' : 'star') : icon('next'));
      nx.setAttribute('aria-label', radio ? 'المفضلة' : 'التالي');
      renderState();
    };
    const renderState = () => { M.clear(pp).append(icon(P.playing ? 'pause' : 'play')); pp.setAttribute('aria-label', P.playing ? 'إيقاف مؤقت' : 'تشغيل'); };
    const bar = prog.firstChild;
    const renderPos = () => { if (P.isRadio()) return; const d = P.dur || (P.curTrack() || {}).dur || 0; bar.style.transform = 'scaleX(' + (d ? M.clamp(P.livePos() / d, 0, 1) : 0) + ')'; };
    M.on('track', render); M.on('fav', render); M.on('meta', render); M.on('library', render);
    M.on('state', () => { renderState(); renderPos(); });
    setInterval(() => { if (P.playing && !document.hidden) renderPos(); }, 500);
    M.renderMini = render;
    return el;
  }

  /* ======================= list building blocks ======================= */
  /** Song row. opts: {onPlay, idx, num, menu, handle, ctxList} */
  M.songRow = function (t, opts) {
    opts = opts || {};
    const playing = P.cur() === t.id;
    const cov = opts.num != null ? h('span.idx.num', null, playing ? M.eqbars(P.playing) : String(opts.num)) : M.trackCover(t, 48);
    if (opts.num == null && playing) cov.append(h('span.eq', null, M.eqbars(P.playing)));
    const sub = opts.line ? h('small.ell.lyr.bidi', null, '«' + opts.line + '»') : h('small.ell.bidi', null, opts.sub != null ? opts.sub : (M.tArtist(t) + (M.tAlbum(t) && !opts.noAlbum ? ' • ' + M.tAlbum(t) : '')));
    const right = h('div.tr');
    if (t.fav) right.append(icon('starf', 'star'));
    if (opts.right) right.append(opts.right);
    if (opts.menu !== false) right.append(h('button.more', { 'aria-label': 'خيارات', on: { click: e => { e.stopPropagation(); M.songMenu(t, opts); } } }, icon('more')));
    if (opts.handle) right.append(h('span.handle', { 'aria-label': 'اسحب لإعادة الترتيب' }, icon('lines')));
    const row = h('div.row' + (playing ? '.playing' : ''), { role: 'button', tabindex: 0, 'data-id': t.id }, cov, h('div.tx', null, h('b.ell.bidi', null, M.tTitle(t)), sub), right);
    row.addEventListener('click', () => { M.haptic(); opts.onPlay && opts.onPlay(); });
    let lp;
    row.addEventListener('pointerdown', e => { if (e.target.closest('.handle,.more')) return; lp = setTimeout(() => { lp = null; M.haptic(1); M.songMenu(t, opts); row.addEventListener('click', ev => ev.stopImmediatePropagation(), { capture: true, once: true }); }, 520); });
    ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(ev => row.addEventListener(ev, e => { if (ev === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return; clearTimeout(lp); }));
    return row;
  };
  M.markPlaying = function () {
    const id = P.cur();
    M.$$('.row[data-id]').forEach(r => {
      const on = r.dataset.id === id;
      if (on === r.classList.contains('playing') && !on) return;
      r.classList.toggle('playing', on);
      const old = r.querySelector('.cover .eq'); if (old) old.remove();
      const idx = r.querySelector('.idx');
      if (on) {
        if (idx) { idx.dataset.n = idx.dataset.n || idx.textContent; M.clear(idx).append(M.eqbars(P.playing)); }
        else { const c = r.querySelector('.cover'); c && c.append(h('span.eq', null, M.eqbars(P.playing))); }
      } else if (idx && idx.dataset.n) { idx.textContent = idx.dataset.n; }
    });
  };
  M.on('track', M.markPlaying);
  M.on('state', () => M.$$('.row.playing .eqbars').forEach(b => b.classList.toggle('paused', !P.playing)));

  /** Swipe on a row: toward start = play next; toward end = reveal favourite / remove (+ undo). */
  M.swipeRow = function (row, o) {
    const wrap = h('div.swipewrap');
    wrap.append(row);
    let startAct = null, endActs = null; // created lazily on first swipe (keeps long lists light)
    function ensure() {
      if (startAct) return;
      endActs = h('div.acts.end');
      startAct = h('div.acts.start', null, h('button', { style: { background: 'var(--acc)' } }, icon('queue'), o.startLabel || 'بعد دي'));
      (o.end || []).forEach(([label, ic, color, fn]) => endActs.append(h('button', { style: { background: color }, on: { click: e => { e.stopPropagation(); reset(); fn(); } } }, icon(ic), label)));
      wrap.prepend(startAct, endActs);
    }
    let x0, y0, dx = 0, mode = null, open = 0;
    const W = () => (o.end || []).length * 78;
    const sgn = () => M.rtl() ? 1 : -1; // + = toward start in RTL (finger to the right)
    function set(x, anim) { ensure(); row.style.transition = anim ? 'transform .25s cubic-bezier(.3,.9,.3,1)' : 'none'; row.style.transform = x ? 'translateX(' + x + 'px)' : ''; startAct.style.visibility = (x * sgn() > 0) ? 'visible' : 'hidden'; endActs.style.visibility = (x * sgn() < 0) ? 'visible' : 'hidden'; }
    function reset() { open = 0; set(0, true); }
    row.addEventListener('pointerdown', e => { if (e.target.closest('.handle')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; mode = null; });
    row.addEventListener('pointermove', e => {
      if (x0 == null) return;
      const ddx = e.clientX - x0, ddy = e.clientY - y0;
      if (!mode && (Math.abs(ddx) > 12 || Math.abs(ddy) > 10)) mode = Math.abs(ddx) > Math.abs(ddy) * 1.3 ? 'x' : 'y';
      if (mode !== 'x') return;
      dx = ddx + open;
      const toStart = dx * sgn();
      set(toStart > 0 ? Math.min(toStart, 110) * sgn() : Math.max(toStart, -W() - 30) * sgn());
    });
    const end = () => {
      if (x0 == null) return; x0 = null;
      if (mode !== 'x') { mode = null; return; }
      row.addEventListener('click', ev => ev.stopImmediatePropagation(), { capture: true, once: true });
      const toStart = dx * sgn();
      if (toStart > 70) { M.haptic(); o.start && o.start(); reset(); }
      else if (toStart < -W() / 2 && W()) { open = -W() * sgn(); set(open, true); }
      else reset();
      mode = null;
    };
    row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
    return wrap;
  };

  /** Drag to reorder (handle or long-press). For small/medium lists. */
  M.sortable = function (box, o) {
    let drag = null;
    box.addEventListener('pointerdown', e => {
      const item = e.target.closest(o.item); if (!item || !box.contains(item)) return;
      const viaHandle = o.handle && e.target.closest(o.handle);
      if (o.handle && !viaHandle && !o.longPress) return;
      const start = () => {
        const items = M.$$(o.item, box).filter(x => x.parentNode === item.parentNode);
        const from = items.indexOf(item); if (from < 0 || (o.canMove && !o.canMove(from))) return;
        const r = item.getBoundingClientRect();
        drag = { item, items, from, to: from, y0: e.clientY, x0: e.clientX, hgt: r.height + (o.gap || 0), wid: r.width + (o.gap || 0), grid: !!o.grid, cols: o.cols || 1 };
        item.classList.add('lift'); M.haptic(1);
        try { item.setPointerCapture(e.pointerId); } catch (_) {}
        o.onStart && o.onStart();
      };
      if (viaHandle) { e.preventDefault(); start(); }
      else { const t = setTimeout(start, 450); const cancel = ev => { if (ev.type !== 'pointermove' || Math.abs(ev.clientY - e.clientY) + Math.abs(ev.clientX - e.clientX) > 8) { clearTimeout(t); cleanup(); } }; const cleanup = () => ['pointermove', 'pointerup', 'pointercancel'].forEach(x => box.removeEventListener(x, cancel)); ['pointermove', 'pointerup', 'pointercancel'].forEach(x => box.addEventListener(x, cancel)); }
    });
    box.addEventListener('pointermove', e => {
      if (!drag) return; e.preventDefault();
      const dy = e.clientY - drag.y0, dxx = e.clientX - drag.x0;
      drag.item.style.transform = 'translate(' + (drag.grid ? dxx : 0) + 'px,' + dy + 'px) scale(1.03)';
      let to;
      if (drag.grid) { const rtl = M.rtl() ? -1 : 1; to = drag.from + Math.round(dy / drag.hgt) * drag.cols + Math.round(dxx * rtl / drag.wid); }
      else to = drag.from + Math.round(dy / drag.hgt);
      to = M.clamp(to, o.min ? o.min() : 0, drag.items.length - 1);
      if (to !== drag.to) { drag.to = to; M.haptic(); }
      drag.items.forEach((it, i) => {
        if (it === drag.item) return;
        let shift = 0;
        if (drag.from < to && i > drag.from && i <= to) shift = -1; else if (drag.from > to && i >= to && i < drag.from) shift = 1;
        if (drag.grid) { it.style.transition = 'transform .2s'; it.style.transform = shift ? 'translateX(' + (-shift * (M.rtl() ? -1 : 1) * drag.wid) + 'px)' : ''; }
        else { it.style.transition = 'transform .2s'; it.style.transform = shift ? 'translateY(' + shift * drag.hgt + 'px)' : ''; }
      });
      const sc = o.scroller && o.scroller();
      if (sc) { const r = sc.getBoundingClientRect(); if (e.clientY < r.top + 60) sc.scrollTop -= 8; else if (e.clientY > r.bottom - 120) sc.scrollTop += 8; }
    });
    const fin = () => {
      if (!drag) return;
      const d = drag; drag = null;
      d.items.forEach(it => { it.style.transform = ''; it.style.transition = ''; });
      d.item.classList.remove('lift');
      if (d.to !== d.from) o.onMove(d.from, d.to);
      d.item.addEventListener('click', ev => ev.stopImmediatePropagation(), { capture: true, once: true });
    };
    box.addEventListener('pointerup', fin); box.addEventListener('pointercancel', fin);
  };

  /** Virtual list: renders only visible rows (smooth with 15k+ songs). */
  M.vlist = function (scroller, items, render, opts) {
    opts = opts || {};
    const rowH = Math.round(60 * (1 + (M.prefs.fs - 1) * 0.85));
    const box = h('div.list', { style: { height: items.length * rowH + 'px', '--rowh': rowH + 'px' } });
    let shown = new Map(), raf = 0;
    function paint() {
      raf = 0;
      if (!box.isConnected) return;
      const top = box.offsetTop;
      const st = scroller.scrollTop - top, vh = scroller.clientHeight;
      const a = Math.max(0, Math.floor(st / rowH) - 8), b = Math.min(items.length, Math.ceil((st + vh) / rowH) + 8);
      for (const [i, el] of shown) if (i < a || i >= b) { el.remove(); shown.delete(i); }
      for (let i = a; i < b; i++) if (!shown.has(i)) {
        const el = render(items[i], i);
        el.style.position = 'absolute'; el.style.left = '0'; el.style.right = '0'; el.style.top = (i * rowH) + 'px'; el.style.height = rowH + 'px';
        box.append(el); shown.set(i, el);
      }
    }
    const sched = () => { if (!raf) raf = requestAnimationFrame(paint); };
    scroller.addEventListener('scroll', sched, { passive: true });
    window.addEventListener('resize', sched);
    requestAnimationFrame(paint);
    box.repaint = () => { for (const [, el] of shown) el.remove(); shown.clear(); paint(); };
    box.rowH = rowH;
    box.scrollToIndex = i => { scroller.scrollTop = box.offsetTop + i * rowH - 120; };
    return box;
  };

  /** Alphabet fast-scroll strip (Arabic + Latin) with magnified bubble + haptic ticks. */
  M.alphaIndex = function (page, items, keyOf, vl) {
    const letters = [];
    const firstIdx = {};
    items.forEach((t, i) => { const k = M.initial(keyOf(t)); if (!(k in firstIdx)) { firstIdx[k] = i; letters.push(k); } });
    if (letters.length < 6) return;
    const strip = h('div.alpha', null, letters.map(l => h('span', null, l)));
    const bub = h('div.alphabub.glass');
    page.el.append(strip, bub);
    let hideT, last = '';
    page.scroller.addEventListener('scroll', () => { strip.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(() => strip.classList.remove('show'), 1400); }, { passive: true });
    const pick = e => {
      const r = strip.getBoundingClientRect();
      const i = M.clamp(Math.floor((e.clientY - r.top) / r.height * letters.length), 0, letters.length - 1);
      const l = letters[i];
      if (l !== last) { last = l; M.haptic(); bub.textContent = l; vl.scrollToIndex(firstIdx[l]); }
    };
    strip.addEventListener('pointerdown', e => { strip.setPointerCapture(e.pointerId); bub.classList.add('show'); clearTimeout(hideT); pick(e); });
    strip.addEventListener('pointermove', e => { if (e.buttons || e.pressure) pick(e); });
    const up = () => { bub.classList.remove('show'); last = ''; hideT = setTimeout(() => strip.classList.remove('show'), 1200); };
    strip.addEventListener('pointerup', up); strip.addEventListener('pointercancel', up);
  };

  M.secHead = (title, onMore, extra) => h('div.sech', null, h('h2', { on: onMore ? { click: onMore } : null, role: onMore ? 'button' : null }, title, onMore ? icon('chev') : null), extra || null);
  M.navRow = (ic, label, count, fn) => h('button.navrow', { on: { click: fn } }, icon(ic), h('span.lab', null, h('span', null, label), count != null ? h('span.cnt.num', null, String(count)) : null, icon('chev', 'chev')));
  M.tile = function (o) {
    const el = h('button.tile', { on: { click: o.onClick } }, o.cover, h('b.ell.bidi', null, o.title), o.sub ? h('small.ell.bidi', null, o.sub) : null);
    if (o.onLong) { let t; el.addEventListener('pointerdown', () => { t = setTimeout(() => { t = null; M.haptic(1); o.onLong(); el.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true }); }, 520); }); ['pointerup', 'pointercancel', 'pointerleave'].forEach(e => el.addEventListener(e, () => clearTimeout(t))); }
    return el;
  };

  /* ======================= shared sheets ======================= */
  M.songMenu = function (t, opts) {
    opts = opts || {};
    const pinned = D.pins.some(p => p.type === 'song' && p.key === t.id);
    const al = M.albumOf(t);
    M.sheet({
      preview: h('div.preview', null, M.trackCover(t, 52), h('div', { style: { flex: 1, minWidth: 0 } }, h('b.ell.bidi', { style: { display: 'block' } }, M.tTitle(t)), h('small.t2.ell.bidi', { style: { display: 'block' } }, M.tArtist(t) + (t.dur ? ' • ' : ''), t.dur ? h('span.num', null, M.fmt(t.dur)) : null))),
      options: [
        { icon: t.fav ? 'starf' : 'star', label: t.fav ? 'شيلها من المفضلة' : 'إضافة للمفضلة', fn: () => M.setFav(t.id, !t.fav) },
        { icon: 'queue', label: 'شغّلها بعد الأغنية دي', fn: () => { P.addNext([t.id]); M.toast('هتشتغل بعد الأغنية دي'); } },
        { icon: 'lines', label: 'حطّها في آخر القائمة الجاية', fn: () => { P.addEnd([t.id]); M.toast('اتحطت في آخر القائمة'); } },
        { icon: 'playlist', label: 'ضيفها لقائمة تشغيل', fn: () => M.addToPlaylistSheet([t.id]) },
        al && opts.from !== 'album' ? { icon: 'album', label: 'افتح الألبوم', fn: () => M.push(M.albumPage(al.key)) } : null,
        opts.from !== 'artist' ? { icon: 'person', label: 'افتح صفحة الفنان', fn: () => M.push(M.artistPage(M.tArtist(t).split(/\s*(?:,|،|&| feat\.? | ft\.? )\s*/i)[0])) } : null,
        { icon: 'pin', label: pinned ? 'شيلها من المثبّتة' : 'ثبّتها في المكتبة', fn: () => M.togglePin('song', t.id) },
        { icon: 'edit', label: 'تعديل الاسم والصورة', fn: () => M.editTrackSheet(t) },
        { icon: 'lyrics', label: D.lyrics[t.id] ? 'تعديل الكلمات' : 'ضيف كلمات', fn: () => M.lyricsEditor(t) },
        M.isNative ? { icon: 'bell', label: 'استخدمها كنغمة رنين أو منبه', fn: () => M.ringtoneSheet(t) } : null,
        opts.onRemove ? { icon: 'close', label: opts.removeLabel || 'شيلها من القائمة دي', fn: opts.onRemove } : null,
        { icon: 'trash', label: 'شيلها من المكتبة', danger: true, fn: () => M.removeTrack(t) }
      ]
    });
  };
  M.removeTrack = function (t) {
    M.dialog('تشيل الأغنية دي؟', '«إخفاء من التطبيق» بيشيلها من المكتبة بس والملف بيفضل على جهازك. «حذف نهائي» بيمسح الملف نفسه.', [
      ['إخفاء من التطبيق بس', () => { t.hidden = true; M.save('tracks'); M.rebuild(); M.toast('اتشالت من المكتبة', [['تراجع', () => { t.hidden = false; M.save('tracks'); M.rebuild(); }]], 4000); }],
      M.isNative ? ['حذف نهائي من الجهاز', () => M.native.deleteFile(t.id, t.uri), true] : null
    ].filter(Boolean));
  };
  M.on('native:deleted', e => {
    if (e.ok) { delete D.tracks[e.id]; M.save('tracks'); M.rebuild(); M.toast('اتمسحت الأغنية'); }
    else M.toast('معرفناش نمسحها دلوقتي');
  });
  M.addToPlaylistSheet = function (ids) {
    const body = h('div');
    body.append(h('button.opt', { on: { click: () => { M.closeSheet(); setTimeout(() => M.newPlaylistSheet(ids), 150); } } }, icon('plus'), h('span.acc', null, 'قائمة جديدة')));
    D.playlists.filter(p => !p.folder).forEach(p => body.append(h('button.opt', { on: { click: () => { M.closeSheet(); M.addToPlaylist(p.id, ids); } } }, M.plCover(p, 36), h('span.ell', null, p.name))));
    M.sheet({ title: 'ضيف لقائمة تشغيل', body });
  };
  M.newPlaylistSheet = function (ids, asFolder) {
    let art = '';
    const name = h('input', { placeholder: asFolder ? 'اسم المجلد' : 'اسم القائمة', maxlength: 60 });
    const desc = h('input', { placeholder: 'وصف قصير (اختياري)', maxlength: 140 });
    const img = h('button.minibtn.ghost', { on: { click: () => M.pickImage(u => { art = u; img.textContent = 'تم اختيار صورة ✓'; }) } }, 'صورة غلاف');
    const body = h('div', null,
      h('div.field', null, h('div.in', null, name)),
      asFolder ? null : h('div.field', null, h('div.in', null, desc)),
      asFolder ? null : h('div.field', null, h('div.in', null, icon('image'), h('span', { style: { flex: 1, color: 'var(--t2)' } }, 'من صور جهازك'), img)),
      h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => {
        const p = M.newPlaylist(name.value || (asFolder ? 'مجلد قوائم' : 'قائمة جديدة'), desc.value, art, asFolder);
        M.closeSheet();
        if (ids && ids.length) M.addToPlaylist(p.id, ids); else M.toast(asFolder ? 'اتعمل المجلد' : 'اتعملت القائمة');
      } } }, 'حفظ')));
    M.sheet({ title: asFolder ? 'مجلد قوائم جديد' : 'قائمة تشغيل جديدة', body });
    setTimeout(() => name.focus(), 350);
  };
  M.editTrackSheet = function (t) {
    const e = t.e || {};
    const ti = h('input', { value: M.tTitle(t) }), ar = h('input', { value: M.tArtist(t) === 'فنان غير معروف' ? '' : M.tArtist(t) }), al = h('input', { value: M.tAlbum(t) });
    let art = e.art || '';
    const prev = M.trackCover(t, 72);
    const pickBtn = h('button.cbtn.glass', { 'aria-label': 'اختار صورة', style: { position: 'absolute', bottom: '-6px', insetInlineEnd: '-6px' }, on: { click: () => M.pickImage(u => { art = u; M.clear(prev).append(M.cover({ src: u, key: t.id, w: 72 })); }) } }, icon('image'));
    const body = h('div', null,
      h('div', { style: { position: 'relative', width: '72px', margin: '0 auto 8px' } }, prev, pickBtn),
      h('div.field', null, h('label', null, 'اسم الأغنية'), h('div.in', null, ti)),
      h('div.field', null, h('label', null, 'اسم الفنان'), h('div.in', null, ar)),
      h('div.field', null, h('label', null, 'اسم الألبوم'), h('div.in', null, al)),
      h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => {
        t.e = { title: ti.value.trim(), artist: ar.value.trim(), album: al.value.trim(), art }; M.touch(t);
        M.save('tracks'); M.rebuild(); M.closeSheet(); M.toast('اتحفظت التعديلات');
        if (P.cur() === t.id) { M.E.updateQueue(P.items(), P.index); M.emit('track'); }
      } } }, 'حفظ')));
    M.sheet({ title: 'تعديل الاسم والصورة', body });
  };
  M.ringtoneSheet = function (t) {
    M.sheet({ title: 'استخدمها كنغمة', options: [
      { icon: 'phone', label: 'نغمة للموبايل', fn: () => M.native.setRingtone(t.uri, 'ring', M.tTitle(t)) },
      { icon: 'bell', label: 'نغمة للمنبه', fn: () => M.native.setRingtone(t.uri, 'alarm', M.tTitle(t)) }] });
  };
  M.on('native:ringtone', e => M.toast(e.ok ? 'اتظبطت النغمة' : e.perm ? 'اسمح للتطبيق يغيّر النغمات وبعدين جرّب تاني' : 'معرفناش نظبط النغمة دلوقتي'));

  /* pickers (native or browser) */
  const pend = {};
  M.pickImage = function (cb) {
    if (M.isNative) { const tag = 'img' + M.uid(); pend[tag] = cb; M.native.pickImage(tag); return; }
    const inp = h('input', { type: 'file', accept: 'image/*' });
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => shrink(r.result, cb); r.readAsDataURL(f); };
    inp.click();
  };
  function shrink(dataUrl, cb) { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'), s = Math.min(640, img.width, img.height); c.width = c.height = s; const m = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s); cb(c.toDataURL('image/jpeg', .85)); }; img.src = dataUrl; }
  M.pickText = function (cb) {
    if (M.isNative) { const tag = 'txt' + M.uid(); pend[tag] = cb; M.native.pickText(tag); return; }
    const inp = h('input', { type: 'file' });
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; f.text().then(t => cb(t, f.name)); };
    inp.click();
  };
  M.on('native:image', e => { const f = pend[e.tag]; delete pend[e.tag]; f && f(e.url); });
  M.on('native:text', e => { const f = pend[e.tag]; delete pend[e.tag]; f && f(e.text, e.name); });
  M.on('native:cancel', e => { delete pend[e.tag]; });

  /* missing file → friendly choice */
  M.missingTrack = function (id) {
    const t = M.track(id); if (!t) return;
    M.sheet({ title: 'الأغنية دي اتنقلت من مكانها على الجهاز', preview: h('div.preview', null, M.trackCover(t, 52), h('b.ell.bidi', null, M.tTitle(t))), options: [
      M.isNative ? { icon: 'folder', label: 'اختار مكانها الجديد', fn: () => { M.relocate = t.id; M.native.pickFiles('relocate', false); } } : null,
      { icon: 'trash', label: 'شيلها من القائمة', danger: true, fn: () => { delete D.tracks[id]; M.save('tracks'); M.rebuild(); } }] });
  };

  /* offline banner */
  let banner;
  M.online = () => { try { return M.isNative ? M.native.isOnline() : navigator.onLine; } catch (e) { return navigator.onLine; } };
  M.offlineBanner = function (show) {
    if (!show || M.prefs.localOnly) { banner && banner.remove(); banner = null; return; }
    if (banner) return;
    banner = h('div.banner.glass', { role: 'status' }, icon('wifioff'), h('span', { style: { flex: 1 } }, 'مفيش نت دلوقتي — تقدر تسمع أغانيك المحفوظة على الجهاز'),
      h('button', { on: { click: () => { M.offlineBanner(false); M.showTab('radio'); M.radioMode && M.radioMode('local'); } } }, 'افتح محطات أغانيك'));
    document.body.append(banner);
    setTimeout(() => M.offlineBanner(false), 9000);
  };
  window.addEventListener('online', () => M.offlineBanner(false));
})(window.M);
