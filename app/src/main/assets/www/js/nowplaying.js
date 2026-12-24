/* Now Playing sheet: adaptive artwork background, breathing cover, scrubber, controls, volume,
   synced lyrics (+translation / pronunciation, sing mode, share card) and Up Next (drag, AutoMix). */
'use strict';
(function (M) {
  const { h, icon } = M;
  const D = M.data, P = M.P;
  let np, els = {}, isOpen = false, mode = 'art', lyr = null, followLyrics = true, progRaf = 0, bgAnim = 0, colors = null, bgFlip = false;

  /* ---------- palette extraction (48x48 downsample, skips near-white/black/greys) ---------- */
  M.colorsFrom = function (img) {
    return new Promise(res => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 48;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0, 48, 48);
        const d = x.getImageData(0, 0, 48, 48).data;
        const buckets = {};
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          if (mx > 245 && mn > 235) continue; if (mx < 18) continue; if (mx - mn < 18) continue;
          const k = (r >> 4) + ',' + (g >> 4) + ',' + (b >> 4);
          const o = buckets[k] || (buckets[k] = { n: 0, r: 0, g: 0, b: 0 });
          o.n++; o.r += r; o.g += g; o.b += b;
        }
        const list = Object.values(buckets).sort((a, b) => b.n - a.n).map(o => [o.r / o.n | 0, o.g / o.n | 0, o.b / o.n | 0]);
        const pick = [];
        for (const c1 of list) { if (pick.every(p => Math.abs(p[0] - c1[0]) + Math.abs(p[1] - c1[1]) + Math.abs(p[2] - c1[2]) > 70)) pick.push(c1); if (pick.length === 4) break; }
        while (pick.length && pick.length < 4) { const p = pick[pick.length % pick.length]; pick.push(p.map(v => Math.max(0, v * 0.7 | 0))); }
        res(pick.length ? pick.map(p => 'rgb(' + p.join(',') + ')') : null);
      } catch (e) { res(null); }
    });
  };
  function lum(rgb) { const m = rgb.match(/\d+/g); if (!m) return .2; const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(+m[0]) + .7152 * f(+m[1]) + .0722 * f(+m[2]); }
  function parseHsl(s) { return s; }

  function build() {
    np = h('div.np', { role: 'dialog', 'aria-label': 'شاشة التشغيل' });
    els.bgA = h('canvas.bgc', { width: 24, height: 48 });
    els.bgB = h('canvas.bgc.b', { width: 24, height: 48 });
    els.dim = h('div.dim');
    const wrap = h('div.npwrap');
    els.grab = h('div.grab', { 'aria-hidden': 'true' });
    els.art = h('div.art');
    els.heart = icon('starf', 'heart');
    els.headCover = h('div');
    els.headTitle = h('b.ell.bidi'); els.headSub = h('span.ell.bidi');
    els.favBtn = h('button.rb', { 'aria-label': 'المفضلة', on: { click: () => toggleFav() } }, h('span', null, icon('star')));
    els.favBtn2 = h('button.rb', { 'aria-label': 'المفضلة', on: { click: () => toggleFav() } }, h('span', null, icon('star')));
    els.moreBtn = h('button.rb', { 'aria-label': 'خيارات', on: { click: () => moreMenu() } }, h('span', null, icon('more')));
    els.moreBtn2 = h('button.rb', { 'aria-label': 'خيارات', on: { click: () => moreMenu() } }, h('span', null, icon('more')));
    els.head = h('div.head', null, els.headCover, h('div.tt', null, els.headTitle, els.headSub), els.favBtn2, els.moreBtn2);
    els.title = h('b.bidi'); els.sub = h('span.bidi', { role: 'button', on: { click: () => openArtist() } });
    els.info = h('div.info', null, h('div.tt', null, els.title, els.sub), els.favBtn, els.moreBtn);
    // scrubber (always LTR)
    els.fill = h('i'); els.abMark = h('em.hidden');
    els.trk = h('div.trk', null, els.abMark, els.fill);
    els.el = h('span.num', null, '0:00'); els.rem = h('span.num', null, '-0:00');
    els.livet = h('div.livet.hidden', null, 'بث مباشر دلوقتي');
    els.scrub = h('div.scrub', { role: 'slider', 'aria-label': 'موضع الأغنية' }, els.trk, h('div.tm', null, els.el, els.rem), els.livet);
    // controls (media icons are never mirrored)
    els.pp = h('button.pp', { 'aria-label': 'تشغيل', on: { click: () => { M.haptic(); P.toggle(); } } });
    els.ctrls = h('div.ctrls', { dir: 'ltr' },
      h('button', { 'aria-label': 'السابق', on: { click: () => { M.haptic(); P.prev(); } } }, icon('prev')), els.pp,
      h('button', { 'aria-label': 'التالي', on: { click: () => { M.haptic(); P.next(); } } }, icon('next')));
    els.vfill = h('i'); els.vt = h('div.vt', { role: 'slider', 'aria-label': 'مستوى الصوت' }, els.vfill);
    els.vol = h('div.volrow', null, icon('volLo'), els.vt, icon('volHi'));
    els.sleep = h('button.sleeppill.hidden', { on: { click: () => sleepSheet() } });
    els.bLyr = h('button', { 'aria-label': 'الكلمات', on: { click: () => setMode(mode === 'lyrics' ? 'art' : 'lyrics') } }, icon('lyrics'));
    els.bOut = h('button', { 'aria-label': 'مخرج الصوت', on: { click: () => M.isNative ? M.native.openOutputPicker() : M.toast('اختار السماعة من إعدادات جهازك') } }, icon('output'));
    els.bQ = h('button', { 'aria-label': 'القائمة الجاية', on: { click: () => setMode(mode === 'queue' ? 'art' : 'queue') } }, icon('queue'));
    els.bar = h('div.npbar', null, els.bLyr, els.bOut, els.bQ);
    els.lyrPanel = h('div.panel.lyr');
    els.qPanel = h('div.panel.que');
    wrap.append(els.grab, els.head, els.art, els.info, els.lyrPanel, els.qPanel, els.scrub, els.ctrls, els.vol, els.sleep, els.bar);
    np.append(els.bgA, els.bgB, els.dim, wrap);
    document.body.append(np);
    bindGestures(wrap);
    bindScrub();
    bindVolume();
    M.on('track', () => { if (isOpen) render(); });
    M.on('state', () => { if (isOpen) renderState(); });
    M.on('fav', () => { if (isOpen) renderFav(); });
    M.on('meta', () => { if (isOpen) renderInfo(); });
    M.on('queue', () => { if (isOpen && mode === 'queue') renderQueue(); });
    M.on('sleep', () => { if (isOpen) renderSleep(); });
    M.on('ab', () => { if (isOpen) renderPos(); });
    M.on('pref:npColor', () => { if (isOpen) paintBg(true); });
    setInterval(() => { if (isOpen) renderSleep(); }, 20000);
  }

  M.openNowPlaying = function () {
    if (!P.cur()) return;
    if (!np) build();
    isOpen = true;
    np.classList.add('anim');
    render();
    void np.offsetWidth;
    requestAnimationFrame(() => { np.classList.add('open'); setTimeout(() => np.classList.add('full'), 420); });
    loop();
    if (M.isNative) try { setVol(M.native.getVolume()); } catch (e) {}
    else setVol(M.E.getVolume());
  };
  M.closeNowPlaying = function () {
    if (!isOpen) return false;
    isOpen = false;
    np.classList.add('anim'); np.classList.remove('full'); np.style.transform = '';
    np.classList.remove('open');
    cancelAnimationFrame(progRaf); cancelAnimationFrame(bgAnim);
    setTimeout(() => { if (!isOpen) np.classList.remove('anim'); }, 450);
    return true;
  };
  M.npOpen = () => isOpen;
  M.npMode = () => mode;

  function setMode(m) {
    mode = m;
    np.classList.toggle('mode-lyrics', m === 'lyrics');
    np.classList.toggle('mode-queue', m === 'queue');
    els.bLyr.classList.toggle('on', m === 'lyrics');
    els.bQ.classList.toggle('on', m === 'queue');
    if (m === 'lyrics' || window.innerWidth >= 700) renderLyrics();
    if (m === 'queue') renderQueue();
  }

  /* ---------- rendering ---------- */
  function cur() { return P.curTrack(); }
  function render() {
    const id = P.cur(); if (!id) { M.closeNowPlaying(); return; }
    const radio = P.isRadio();
    const t = cur();
    M.clear(els.art);
    const big = radio ? M.stationCover(t) : M.trackCover(t, null, 640);
    big.querySelector('img') && (big.querySelector('img').loading = 'eager');
    els.art.append(big, els.heart);
    if (radio) els.art.append(h('span.livebadge.livepill.glass-clear', null, h('i'), 'مباشر'));
    els.cover = big;
    M.clear(els.headCover).append(radio ? M.stationCover(t, 46) : M.trackCover(t, 46));
    renderInfo(); renderFav(); renderState(); renderSleep();
    els.bLyr.classList.toggle('dim', !radio && !D.lyrics[id] ? false : radio);
    els.scrub.classList.toggle('live', radio);
    els.livet.classList.toggle('hidden', !radio);
    M.$('.tm', els.scrub).classList.toggle('hidden', radio);
    paintBg(false);
    if (mode === 'lyrics' || window.innerWidth >= 700) renderLyrics();
    if (mode === 'queue') renderQueue();
  }
  function renderInfo() {
    const t = cur(); if (!t) return;
    const radio = P.isRadio();
    const title = radio ? M.stName(t) : M.tTitle(t);
    const sub = radio ? (P.radioMeta || M.stSub(t)) : M.tArtist(t);
    els.title.textContent = title; els.sub.textContent = sub; els.headTitle.textContent = title; els.headSub.textContent = sub;
    els.title.classList.remove('marq');
    requestAnimationFrame(() => {
      const box = els.title.parentNode; const over = els.title.scrollWidth - box.clientWidth;
      if (over > 4) { els.title.classList.add('marq'); els.title.style.setProperty('--mx', (M.rtl() ? 1 : -1) * (over + 40) + 'px'); els.title.style.setProperty('--md', Math.max(6, over / 25) + 's'); }
    });
  }
  function renderFav() {
    const on = M.isFav(P.cur());
    [els.favBtn, els.favBtn2].forEach(b => { b.classList.toggle('on', on); M.clear(b.firstChild).append(icon(on ? 'starf' : 'star')); });
  }
  function renderState() {
    np.classList.toggle('paused', !P.playing);
    M.clear(els.pp).append(icon(P.playing ? 'pause' : 'play'));
    if (P.buffering && P.playing) els.pp.append(h('span.spin'));
    els.pp.setAttribute('aria-label', P.playing ? 'إيقاف مؤقت' : 'تشغيل');
    if (P.playing) animBg(); else cancelAnimationFrame(bgAnim);
  }
  function renderSleep() {
    const on = P.sleepAt > Date.now() || P.sleepEot;
    els.sleep.classList.toggle('hidden', !on);
    if (on) els.sleep.textContent = P.sleepEot ? 'هيقف بعد الأغنية دي' : 'هيقف بعد ' + Math.max(1, Math.ceil((P.sleepAt - Date.now()) / 60000)) + ' د';
  }
  function renderPos() {
    if (P.isRadio()) return;
    const d = P.dur || (cur() || {}).dur || 0, p = M.clamp(dragPos != null ? dragPos : P.livePos(), 0, d || 0);
    els.fill.style.transform = 'scaleX(' + (d ? p / d : 0) + ')';
    els.el.textContent = M.fmt(p); els.rem.textContent = '-' + M.fmt(Math.max(0, d - p));
    if (P.ab && d) { els.abMark.classList.remove('hidden'); els.abMark.style.left = (P.ab.a / d * 100) + '%'; els.abMark.style.width = ((P.ab.b - P.ab.a) / d * 100) + '%'; } else els.abMark.classList.add('hidden');
  }
  function loop() {
    cancelAnimationFrame(progRaf);
    let last = 0;
    const f = (ts) => {
      if (!isOpen) return;
      if (ts - last > (M.lite ? 200 : 100)) { last = ts; renderPos(); if (lyr && (mode === 'lyrics' || window.innerWidth >= 700)) tickLyrics(); }
      progRaf = requestAnimationFrame(f);
    };
    progRaf = requestAnimationFrame(f);
  }

  /* ---------- adaptive mesh background (tiny canvas upscaled = free blur) ---------- */
  function paintBg(force) {
    const t = cur(); if (!t) return;
    const fixed = M.prefs.npColor === 'theme';
    const setCols = (c) => {
      colors = c;
      const L = c.reduce((s, x) => s + lum(x), 0) / c.length;
      let dim = Math.max(0.18, 1 - 0.16 / Math.max(L, .01));
      if (document.documentElement.dataset.theme === 'oled') dim = Math.min(.92, dim + .12);
      els.dim.style.opacity = M.clamp(dim, .18, .85).toFixed(2);
      bgFlip = !bgFlip;
      const on = bgFlip ? els.bgB : els.bgA, off = bgFlip ? els.bgA : els.bgB;
      drawBg(on, 0);
      on.style.opacity = 1; off.style.opacity = 0;
    };
    if (fixed) { const cs = getComputedStyle(document.documentElement); setCols([cs.getPropertyValue('--acc').trim() || '#FA243C', cs.getPropertyValue('--acc2').trim() || '#FF4E6B', '#1c1c1e', cs.getPropertyValue('--acc').trim()]); return; }
    const img = els.cover && els.cover.querySelector('img');
    const fallback = () => { const [c1, c2, hue] = M.toneFor(P.isRadio() ? t.id + (t.accentColor || '') : (M.tAlbum(t) || M.tTitle(t))); setCols([c1, c2, 'hsl(' + ((hue + 60) % 360) + ',55%,40%)', 'hsl(' + ((hue + 200) % 360) + ',45%,30%)']); };
    if (P.isRadio() && t.accentColor && !img) { setCols([t.accentColor, '#111', t.accentColor, '#333']); return; }
    if (!img) { fallback(); return; }
    const go = () => M.colorsFrom(img).then(c => c ? setCols(c) : fallback());
    if (img.complete && img.naturalWidth) go(); else { fallback(); img.addEventListener('load', go, { once: true }); }
  }
  function drawBg(cv, phase) {
    if (!colors) return;
    const x = cv.getContext('2d'), W = cv.width, H = cv.height;
    x.fillStyle = '#121214'; x.fillRect(0, 0, W, H);
    const pts = [[.25, .2], [.8, .35], [.3, .75], [.75, .85]];
    colors.forEach((c, i) => {
      const a = phase * Math.PI * 2 + i * 1.7;
      const cx = (pts[i][0] + Math.sin(a) * .12) * W, cy = (pts[i][1] + Math.cos(a * .8) * .1) * H;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, W * .9);
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.globalAlpha = .9; x.fillStyle = g; x.fillRect(0, 0, W, H);
    });
    x.globalAlpha = 1;
  }
  function animBg() {
    cancelAnimationFrame(bgAnim);
    if (!isOpen) return;
    let last = 0;
    const step = ts => {
      if (!isOpen || !P.playing) return;
      if (ts - last > (M.lite ? 250 : 66)) { last = ts; drawBg(bgFlip ? els.bgB : els.bgA, (ts / 18000) % 1); }
      bgAnim = requestAnimationFrame(step);
    };
    bgAnim = requestAnimationFrame(step);
  }

  /* ---------- gestures ---------- */
  function bindGestures(wrap) {
    let y0 = null, x0 = 0, dy = 0, dx = 0, mode2 = null, target = null, t0 = 0, lastTap = 0, lp = null;
    wrap.addEventListener('pointerdown', e => {
      if (e.target.closest('.scrub,.vt,.ctrls,.npbar,.rb,.qlist,.lyrics,.vocal,.lyrtools,.qctl,button')) {
        if (!e.target.closest('.grab')) return;
      }
      y0 = e.clientY; x0 = e.clientX; dy = dx = 0; mode2 = null; target = e.target.closest('.art') ? 'art' : 'sheet'; t0 = performance.now();
      if (target === 'art') lp = setTimeout(() => { lp = null; M.haptic(1); moreMenu(); y0 = null; }, 600);
    });
    wrap.addEventListener('pointermove', e => {
      if (y0 == null) return;
      dy = e.clientY - y0; dx = e.clientX - x0;
      if (!mode2 && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) { mode2 = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x'; clearTimeout(lp); lp = null; }
      if (mode2 === 'y' && dy > 0) { np.classList.remove('anim'); np.style.transform = 'translateY(' + dy + 'px)'; np.classList.remove('full'); }
      if (mode2 === 'x' && target === 'art' && !P.isRadio() && els.cover) els.cover.style.transform = 'translateX(' + dx + 'px) rotate(' + dx / 40 + 'deg)';
    });
    const end = () => {
      if (y0 == null) return;
      clearTimeout(lp);
      const quick = performance.now() - t0 < 250;
      if (mode2 === 'y') {
        np.classList.add('anim');
        if (dy > 140 || (quick && dy > 50)) M.closeNowPlaying(); else { np.style.transform = ''; np.classList.add('full'); }
      } else if (mode2 === 'x' && target === 'art' && els.cover) {
        const w = els.art.clientWidth;
        if (Math.abs(dx) > w / 3 && !P.isRadio()) {
          const forward = M.rtl() ? dx > 0 : dx < 0;
          els.cover.style.transition = 'transform .22s ease-in'; els.cover.style.transform = 'translateX(' + (dx > 0 ? w : -w) + 'px)';
          M.haptic(); setTimeout(() => forward ? P.next() : P.prev(), 180);
        } else { els.cover.style.transition = 'transform .3s cubic-bezier(.3,1.4,.5,1)'; els.cover.style.transform = ''; setTimeout(() => els.cover && (els.cover.style.transition = ''), 320); }
      } else if (!mode2 && target === 'art') {
        const now = performance.now();
        if (now - lastTap < 300) { lastTap = 0; const id = P.cur(); M.setFav(id, !M.isFav(id)); els.heart.classList.remove('go'); void els.heart.offsetWidth; els.heart.classList.add('go'); M.haptic(); }
        else lastTap = now;
      }
      y0 = null; mode2 = null;
    };
    wrap.addEventListener('pointerup', end); wrap.addEventListener('pointercancel', end);
  }
  let dragPos = null;
  function bindScrub() {
    const s = els.scrub;
    const posAt = e => { const r = els.trk.getBoundingClientRect(); const d = P.dur || (cur() || {}).dur || 0; return M.clamp((e.clientX - r.left) / r.width, 0, 1) * d; };
    s.addEventListener('pointerdown', e => { if (P.isRadio()) return; s.setPointerCapture(e.pointerId); s.classList.add('drag'); dragPos = posAt(e); renderPos(); });
    s.addEventListener('pointermove', e => { if (dragPos == null) return; const np2 = posAt(e); const d = P.dur || 0; if ((np2 <= 0 || np2 >= d) && dragPos > 0 && dragPos < d) M.haptic(); dragPos = np2; renderPos(); });
    const up = () => { if (dragPos == null) return; s.classList.remove('drag'); P.seek(dragPos); dragPos = null; };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  }
  function setVol(v) { els.vfill.style.width = (M.clamp(v, 0, 1) * 100) + '%'; }
  function bindVolume() {
    const t = els.vt; let on = false;
    const apply = e => { const r = t.getBoundingClientRect(); const v = M.clamp((e.clientX - r.left) / r.width, 0, 1); setVol(v); M.E.setVolume(v); };
    t.addEventListener('pointerdown', e => { on = true; t.setPointerCapture(e.pointerId); t.classList.add('drag'); apply(e); });
    t.addEventListener('pointermove', e => on && apply(e));
    const up = () => { on = false; t.classList.remove('drag'); };
    t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
    M.on('native:visible', e => { if (e.v && isOpen && M.isNative) setVol(M.native.getVolume()); });
  }
  function toggleFav() {
    const id = P.cur(); if (!id) return;
    M.setFav(id, !M.isFav(id));
    [els.favBtn, els.favBtn2].forEach(b => { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); });
  }
  function openArtist() {
    const t = cur(); if (!t) return;
    if (P.isRadio()) { if (P.radioMeta) { M.closeNowPlaying(); M.showTab('search'); M.searchSet(P.radioMeta.split(' - ').pop()); } return; }
    M.closeNowPlaying(); M.push(M.artistPage(M.tArtist(t)));
  }

  /* ---------- More menu (Apple + Samsung tools) ---------- */
  function moreMenu() {
    const t = cur(); if (!t) return;
    const radio = P.isRadio();
    M.sheet({ title: radio ? M.stName(t) : M.tTitle(t), options: [
      { icon: 'moon', label: 'مؤقت النوم', fn: sleepSheet },
      radio ? null : { icon: 'speed', label: 'سرعة التشغيل', fn: speedSheet },
      radio ? null : { icon: 'abloop', label: P.ab ? 'إلغاء التكرار' : 'تكرار مقطع معيّن', fn: abSheet },
      radio ? { icon: 'edit', label: 'تعديل الاسم والصورة', fn: () => M.stationEditor(t) } : { icon: 'edit', label: 'تعديل الاسم والصورة', fn: () => M.editTrackSheet(t) },
      radio ? null : { icon: 'playlist', label: 'ضيفها لقائمة تشغيل', fn: () => M.addToPlaylistSheet([t.id]) },
      radio || !M.isNative ? null : { icon: 'bell', label: 'استخدمها كنغمة رنين أو منبه', fn: () => M.ringtoneSheet(t) },
      { icon: 'eq', label: 'معادل الصوت', fn: () => M.push(M.eqPage()) && M.closeNowPlaying() },
      radio ? null : { icon: 'lyrics', label: D.lyrics[t.id] ? 'تعديل الكلمات' : 'ضيف كلمات', fn: () => M.lyricsEditor(t) },
      radio ? null : { icon: 'album', label: 'افتح الألبوم', fn: () => { const a = M.albumOf(t); if (a) { M.closeNowPlaying(); M.push(M.albumPage(a.key)); } } }] });
  }
  M.sleepSheet = () => sleepSheet();
  function sleepSheet() {
    const opts = [['بعد نهاية الأغنية دي', -1], ['15 دقيقة', 15], ['30 دقيقة', 30], ['45 دقيقة', 45], ['ساعة', 60]];
    const custom = M.range(5, 180, 5, 25, v => lab.textContent = v + ' دقيقة');
    const lab = h('b', null, '25 دقيقة');
    const on = P.sleepAt > Date.now() || P.sleepEot;
    M.sheet({ title: 'الصوت هيقف لوحده بعد...', body: h('div', null,
      on ? h('div.btnrow', { style: { marginBottom: '10px' } }, h('button.bigbtn', { on: { click: () => { P.setSleep(P.sleepAt - Date.now() + 600000); M.closeSheet(); } } }, 'زوّد 10 دقايق'), h('button.bigbtn', { style: { color: '#FF3B30' }, on: { click: () => { P.setSleep(0); M.closeSheet(); M.toast('اتلغى المؤقت'); } } }, 'إلغاء المؤقت')) : null,
      ...opts.filter(o => !(o[1] === -1 && P.isRadio())).map(([l, m]) => h('button.opt', { on: { click: () => { M.closeSheet(); m < 0 ? P.setSleep(0, true) : P.setSleep(m * 60000); } } }, icon('moon'), l)),
      h('div.field', null, h('label', null, 'مدة مخصصة'), h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', padding: '0 4px' } }, custom, lab)),
      h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => { M.closeSheet(); P.setSleep(+custom.value * 60000); } } }, 'ابدأ المؤقت'))) });
  }
  function speedSheet() {
    const steps = [0.5, 0.75, 0.9, 1, 1.15, 1.25, 1.5, 2];
    const box = h('div.chips', { style: { flexWrap: 'wrap', justifyContent: 'center', padding: '8px 18px' } });
    const draw = () => { M.clear(box); steps.forEach(s => box.append(h('button.chip.num' + (Math.abs(M.prefs.speed - s) < .01 ? '.on' : ''), { on: { click: () => { P.setSpeed(s); draw(); } } }, s === 1 ? 'عادي 1.0x' : s + 'x'))); };
    draw();
    M.sheet({ title: 'سرعة الأغنية', body: h('div', null, box, h('p.small-note', null, 'صوت المغني والآلات بيفضل طبيعي في كل السرعات.' + (M.prefs.pure ? ' (السرعة متوقفة طول ما «أنقى صوت» شغّال)' : '')), h('div.btnrow', null, h('button.bigbtn', { on: { click: () => { P.setSpeed(1); M.closeSheet(); } } }, 'رجّعها عادي'))) });
  }
  function abSheet() {
    if (P.ab) { P.setAB(-1, -1); M.toast('اتلغى التكرار'); return; }
    let a = -1;
    const info = h('p.small-note', null, 'اضغط «البداية» عند أول المقطع، وبعدين «النهاية» عند آخره.');
    const bA = h('button.bigbtn.pri', { on: { click: () => { a = P.livePos(); info.textContent = 'البداية عند ' + M.fmt(a) + ' — دلوقتي اضغط النهاية'; bB.disabled = false; } } }, 'البداية');
    const bB = h('button.bigbtn', { disabled: true, on: { click: () => { const b = P.livePos(); if (b - a < 1000) { M.toast('المقطع قصير قوي'); return; } P.setAB(a, b); M.closeSheet(); M.toast('هنعيد الجزء ده'); } } }, 'النهاية');
    M.sheet({ title: 'عيد الجزء ده', body: h('div', null, info, h('div.btnrow', null, bA, bB)) });
  }

  /* ---------- Lyrics ---------- */
  function renderLyrics() {
    const id = P.cur();
    M.clear(els.lyrPanel); lyr = null;
    if (!id || P.isRadio()) { els.lyrPanel.append(h('div.lyrempty', null, h('p', null, P.isRadio() ? 'الكلمات مش متاحة أثناء البث المباشر' : ''))); return; }
    const text = D.lyrics[id];
    const t = M.track(id);
    if (!text) {
      els.lyrPanel.append(h('div.lyrempty', null, h('p', null, 'لسه مفيش كلمات للأغنية دي'),
        h('button', { on: { click: () => M.lyricsEditor(t) } }, 'اكتب أو الصق الكلمات'),
        h('button', { on: { click: () => M.pickText(txt => { D.lyrics[id] = txt; M.save('lyrics'); M.rebuild(); renderLyrics(); M.toast('اتحفظت الكلمات'); }) } }, 'اختار ملف كلمات من جهازك')));
      return;
    }
    const parsed = M.parseLrc(text);
    const box = h('div.lyrics' + (parsed.synced ? '' : '.plain'));
    const lines = parsed.lines.map((l, i) => {
      const el = h('div.ln.bidi' + (l.bg ? '.bg' : ''), { 'data-i': i });
      if (l.words && l.words.length) l.words.forEach(w => el.append(h('span.w', null, w.w))); else el.append(document.createTextNode(l.text));
      const tr = l.tr, pr = l.pr || (M.prefs.showPr ? M.translit(l.text) : '');
      if (M.prefs.showTr && tr) el.append(h('span.tr', null, tr));
      if (M.prefs.showPr && pr) el.append(h('span.pr', null, pr));
      el.addEventListener('click', () => { if (selecting) { toggleSel(i); return; } if (parsed.synced && l.t >= 0) { P.seek(l.t); followLyrics = true; backBtn.classList.add('hidden'); } });
      let lpT; el.addEventListener('pointerdown', () => { lpT = setTimeout(() => { M.haptic(1); startSel(i); }, 550); });
      ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(e => el.addEventListener(e, ev => { if (e === 'pointermove' && Math.abs(ev.movementY) < 3) return; clearTimeout(lpT); }));
      return el;
    });
    box.append(...lines);
    const backBtn = h('button.backline.glass-clear.hidden', { on: { click: () => { followLyrics = true; backBtn.classList.add('hidden'); tickLyrics(true); } } }, 'ارجع للسطر الحالي');
    let progScroll = false;
    box.addEventListener('scroll', () => { if (progScroll) return; if (parsed.synced) { followLyrics = false; backBtn.classList.remove('hidden'); } }, { passive: true });
    // translation / pronunciation toggle — bottom-left corner
    const trBtn = h('button.glass-clear' + (M.prefs.showTr || M.prefs.showPr ? '.on' : ''), { 'aria-label': 'الترجمة والنطق', on: { click: () => M.sheet({ title: 'تحت الكلمات', body: h('div', null,
      h('div.setrow', null, h('span.l', null, 'الترجمة', h('small', null, parsed.lines.some(l => l.tr) ? 'متاحة للأغنية دي' : 'مفيش ترجمة محفوظة للأغنية دي — تقدر تضيفها من تعديل الكلمات')), M.sw(M.prefs.showTr, v => { M.setPref('showTr', v); renderLyrics(); })),
      h('div.setrow', null, h('span.l', null, 'النطق', h('small', null, 'بنكتبه تلقائياً بالحروف التانية لو مش محفوظ')), M.sw(M.prefs.showPr, v => { M.setPref('showPr', v); renderLyrics(); }))) }) } }, icon('translate'));
    const mic = h('button.glass-clear', { 'aria-label': 'وطّي صوت المغني', on: { click: () => toggleVocal() } }, icon('mic'));
    els.lyrPanel.append(box, backBtn, h('div.lyrtools', { style: { left: '0' } }, trBtn), h('div.lyrtools.r', null, mic));
    let vocal = null;
    function toggleVocal() {
      if (vocal) { vocal.remove(); vocal = null; mic.classList.remove('on'); return; }
      mic.classList.add('on');
      const f = h('i', { style: { height: ((M.prefs.eq.vocal || 0) * 100) + '%' } });
      vocal = h('div.vocal.glass-clear', { role: 'slider', 'aria-label': 'تخفيض صوت المغني' }, f);
      const set = e => { const r = vocal.getBoundingClientRect(); const v = M.clamp((r.bottom - e.clientY) / r.height, 0, 1); f.style.height = (v * 100) + '%'; M.setPref('eq', Object.assign({}, M.prefs.eq, { vocal: Math.round(v * 100) / 100 })); M.E.setEq(M.prefs.eq); };
      vocal.addEventListener('pointerdown', e => { vocal.setPointerCapture(e.pointerId); set(e); });
      vocal.addEventListener('pointermove', e => { if (e.buttons) set(e); });
      els.lyrPanel.append(vocal);
      M.toast('اسحب لتحت ولفوق عشان توطّي صوت المغني');
    }
    // selection → share card
    let selecting = false; const sel = new Set();
    function startSel(i) { selecting = true; sel.clear(); toggleSel(i); shareBar(); }
    function toggleSel(i) { if (sel.has(i)) sel.delete(i); else if (sel.size < 5) sel.add(i); else M.toast('أقصى حاجة 5 سطور'); lines.forEach((el, k) => el.classList.toggle('sel', sel.has(k))); }
    function shareBar() {
      M.sheet({ title: 'بطاقة كلمات', onClose: () => { selecting = false; sel.clear(); lines.forEach(el => el.classList.remove('sel')); }, body: h('div', null, h('p.small-note', null, 'اختار من سطر لحد 5 سطور متتالية من الكلمات اللي ورا، وبعدين:'),
        h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => shareCard(false) } }, icon('download'), 'احفظها في الصور'), h('button.bigbtn', { on: { click: () => shareCard(true) } }, icon('share'), 'ابعتها لحد'))) });
    }
    function shareCard(send) {
      const chosen = [...sel].sort((a, b) => a - b).map(i => parsed.lines[i].text);
      if (!chosen.length) { M.toast('اختار سطر الأول'); return; }
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
      const x = c.getContext('2d');
      const cols = colors || ['#FA243C', '#7c3aed', '#111', '#333'];
      const g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1] || '#111');
      x.fillStyle = g; x.fillRect(0, 0, 1080, 1350); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, 1080, 1350);
      const img = els.cover && els.cover.querySelector('img');
      try { if (img && img.complete) x.drawImage(img, 90, 90, 150, 150); } catch (e) {}
      x.fillStyle = '#fff'; x.direction = 'rtl'; x.textAlign = 'right';
      const font = getComputedStyle(document.body).fontFamily;
      x.font = '700 44px ' + font; x.fillText(M.tTitle(t), 990, 150, 700);
      x.font = '400 34px ' + font; x.globalAlpha = .8; x.fillText(M.tArtist(t), 990, 205, 700); x.globalAlpha = 1;
      x.font = '700 64px ' + font;
      let y = 420;
      chosen.forEach(line => { const words = line.split(' '); let cur2 = ''; words.forEach(w => { const test = cur2 ? cur2 + ' ' + w : w; if (x.measureText(test).width > 880) { x.fillText(cur2, 990, y); y += 88; cur2 = w; } else cur2 = test; }); x.fillText(cur2, 990, y); y += 110; });
      x.font = '600 30px ' + font; x.globalAlpha = .7; x.fillText('Musicy', 990, 1270); x.globalAlpha = 1;
      const data = c.toDataURL('image/png');
      M.closeSheet();
      if (M.isNative) M.native.saveImage(data, send);
      else { const a = h('a', { href: data, download: 'musicy-lyrics.png' }); a.click(); }
    }
    lyr = { parsed, lines, box, last: -1, setProg: v => { progScroll = v; } };
    followLyrics = true;
    tickLyrics(true);
  }
  M.on('native:imageSaved', e => M.toast(e.ok ? 'اتحفظت في الصور' : 'معرفناش نحفظ الصورة'));
  function tickLyrics(force) {
    if (!lyr || !lyr.parsed.synced) return;
    const p = P.livePos() + 150;
    const L = lyr.parsed.lines;
    let i = -1;
    for (let k = 0; k < L.length; k++) { if (L[k].t <= p) i = k; else break; }
    if (i !== lyr.last || force) {
      if (lyr.last >= 0 && lyr.lines[lyr.last]) lyr.lines[lyr.last].classList.remove('on');
      lyr.last = i;
      if (i >= 0) {
        const el = lyr.lines[i]; el.classList.add('on');
        if (followLyrics) { lyr.setProg(true); lyr.box.scrollTo({ top: el.offsetTop - lyr.box.clientHeight * 0.3, behavior: M.lite || force ? 'auto' : 'smooth' }); setTimeout(() => lyr && lyr.setProg(false), 650); }
      }
    }
    if (i >= 0 && L[i].words && L[i].words.length) { const spans = lyr.lines[i].querySelectorAll('.w'); L[i].words.forEach((w, k) => spans[k] && spans[k].classList.toggle('on', w.t <= p)); }
  }
  M.lyricsEditor = function (t) {
    const ta = h('textarea', { placeholder: 'الصق الكلمات هنا. لو فيها توقيت زي [01:23.45] هتتزامن مع الأغنية. السطر اللي بعده بنفس التوقيت = ترجمة، والتالت = نطق.' });
    ta.value = D.lyrics[t.id] || '';
    M.sheet({ title: 'كلمات «' + M.tTitle(t) + '»', body: h('div', null, h('div.field', null, h('div.in', null, ta)),
      h('div.btnrow', null,
        h('button.bigbtn', { on: { click: () => M.pickText(txt => { ta.value = txt; }) } }, icon('folder'), 'من ملف'),
        h('button.bigbtn.pri', { on: { click: () => { const v = ta.value.trim(); if (v) D.lyrics[t.id] = v; else delete D.lyrics[t.id]; M.save('lyrics'); M.rebuild(); M.closeSheet(); M.toast('اتحفظت الكلمات'); if (isOpen && P.cur() === t.id) renderLyrics(); } } }, 'حفظ'))) });
  };

  /* ---------- Up Next ---------- */
  function renderQueue() {
    M.clear(els.qPanel);
    const pure = M.prefs.pure;
    const ctl = h('div.qctl', null,
      h('button' + (P.shuffle ? '.on' : ''), { 'aria-label': 'خلط', on: { click: () => { P.setShuffle(!P.shuffle); renderQueue(); } } }, icon('shuffle')),
      h('button' + (P.repeat ? '.on' : ''), { 'aria-label': ['التكرار مقفول', 'تكرار القائمة كلها', 'تكرار الأغنية الحالية'][P.repeat], on: { click: () => { P.setRepeat((P.repeat + 1) % 3); M.toast(['التكرار اتقفل', 'هنكرر القائمة كلها', 'هنكرر الأغنية دي'][P.repeat]); renderQueue(); } } }, icon(P.repeat === 2 ? 'repeat1' : 'repeat')),
      h('button' + (P.infinity ? '.on' : ''), { 'aria-label': 'كمّل بأغاني شبهها', on: { click: () => { P.setInfinity(!P.infinity); M.toast(P.infinity ? 'هنكمّل بأغاني شبهها من مكتبتك' : 'اتقفل التشغيل التلقائي'); renderQueue(); } } }, icon('infinity')),
      h('button' + (M.prefs.automix && !pure ? '.on' : ''), { 'aria-label': 'دمج تلقائي', disabled: pure, on: { click: () => { const v = !M.prefs.automix; M.setPref('automix', v); if (v && !M.prefs.mixSec) M.setPref('mixSec', 6); P.applyMix(); M.toast(v ? 'الدمج التلقائي شغّال' : 'الدمج التلقائي اتقفل'); renderQueue(); } } }, icon('automix')));
    els.qPanel.append(ctl);
    if (pure) els.qPanel.append(h('small', { style: { opacity: .7, margin: '-4px 0 6px', fontSize: '12px' } }, 'الدمج التلقائي متوقف طول ما «أنقى صوت» شغّال'));
    const list = h('div.qlist');
    const hist = P.list.slice(Math.max(0, P.index - 20), P.index);
    if (hist.length) {
      list.append(h('h5', null, 'سمعتها للتو'));
      hist.forEach((id, k) => { const t = M.track(id); if (!t) return; const at = P.index - hist.length + k; const r = M.songRow(t, { menu: false, onPlay: () => P.playAt(at) }); r.classList.add('hist'); list.append(r); });
    }
    list.append(h('h5', null, h('span', null, 'اللي شغّال بعد كده'), P.ctx && P.ctx.type ? h('small', { style: { opacity: .7 } }, P.list.length - P.index - 1 + '') : null));
    const box = h('div.list');
    const upcoming = P.list.slice(P.index + 1, P.index + 1 + 300);
    upcoming.forEach((id, k) => {
      const t = M.track(id); if (!t) return;
      const at = P.index + 1 + k;
      const r = M.songRow(t, { menu: false, handle: true, onPlay: () => P.playAt(at) });
      box.append(M.swipeRow(r, { startLabel: 'بعد دي', start: () => { const x = P.removeAt(at); P.insertAt(P.index + 1, x); }, end: [['إزالة', 'trash', '#FF3B30', () => { const x = P.removeAt(at); M.toast('اتشالت من القائمة الجاية', [['تراجع', () => P.insertAt(at, x)]], 4000); }]] }));
    });
    if (!upcoming.length) box.append(h('p', { style: { opacity: .7, padding: '0 26px' } }, P.infinity ? 'هنكمّل بأغاني شبهها...' : 'مفيش أغاني جاية — فعّل ∞ عشان نكمّل بأغاني شبهها'));
    M.sortable(box, { item: '.swipewrap', handle: '.handle', scroller: () => list, onMove: (a, b) => P.move(P.index + 1 + a, P.index + 1 + b) });
    list.append(box);
    if (P.list.length - P.index - 1 > 300) list.append(h('p', { style: { opacity: .6, padding: '0 26px' } }, 'و ' + (P.list.length - P.index - 301) + ' أغنية كمان'));
    els.qPanel.append(list);
    requestAnimationFrame(() => { const hh = list.querySelector('h5:nth-of-type(' + (hist.length ? 2 : 1) + ')'); if (hh) list.scrollTop = hh.offsetTop - 4; });
  }
})(window.M);
