'use strict';
/* =================== palette from artwork (48x48 sample, off the critical path) =================== */
const Palette = {
  cache: new Map(),
  fromHue(h) { const c = (hh, s, l) => hsl2rgb((hh % 360 + 360) % 360, s, l); return [c(h, .7, .5), c(h + 35, .75, .38), c(h - 30, .6, .45), c(h + 70, .55, .32)]; },
  get(src, name) {
    const key = src || 'h:' + name;
    if (this.cache.has(key)) return Promise.resolve(this.cache.get(key));
    if (!src || Art.failed.has(src)) { const p = this.fromHue(hueOf(name)); this.cache.set(key, p); return Promise.resolve(p); }
    return new Promise(res => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        setTimeout(() => {
          try {
            const c = document.createElement('canvas'); c.width = c.height = 48;
            const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 48, 48);
            const d = x.getImageData(0, 0, 48, 48).data;
            const buckets = new Map();
            for (let i = 0; i < d.length; i += 4) {
              const r = d[i], g = d[i + 1], b = d[i + 2];
              const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
              if (l > .93 || l < .07 || s < .12) continue;           // skip pure white, pure black and washed-out tones
              const k = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5);
              const e = buckets.get(k) || [0, 0, 0, 0]; e[0] += r; e[1] += g; e[2] += b; e[3]++; buckets.set(k, e);
            }
            let list = [...buckets.values()].sort((a, b) => b[3] - a[3]).map(e => [e[0] / e[3], e[1] / e[3], e[2] / e[3]]);
            const out = [];
            for (const c1 of list) { if (out.every(c2 => Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]) > 48)) out.push(c1); if (out.length === 4) break; }
            const fb = this.fromHue(hueOf(name));
            while (out.length < 4) out.push(out.length ? out[out.length - 1].map(v => v * .7) : fb[out.length]);
            this.cache.set(key, out); res(out);
          } catch (e) { const p = this.fromHue(hueOf(name)); this.cache.set(key, p); res(p); }
        }, 0);
      };
      img.onerror = () => { const p = this.fromHue(hueOf(name)); this.cache.set(key, p); res(p); };
      img.src = src;
    });
  }
};
function hsl2rgb(h, s, l) { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; }
function relLum(c) { const t = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * t(c[0]) + .7152 * t(c[1]) + .0722 * t(c[2]); }
function hexToRgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }

/* =================== moving blurred background (tiny canvas, scaled up = free blur) =================== */
const Mesh = {
  cv: null, x: null, from: null, to: null, mixAt: 0, running: false, frozen: Store.get('meshFrozen', false), last: 0, frames: [], t0: performance.now(), phase: 0,
  init(cv) { this.cv = cv; this.x = cv.getContext('2d', { alpha: false }); },
  setPalette(p) { this.from = this.current(); this.to = p; this.mixAt = performance.now(); if (!this.from) this.from = p; this.kick(); },
  current() {
    if (!this.to) return null;
    const k = clamp((performance.now() - this.mixAt) / 650, 0, 1);
    if (!this.from || k >= 1) return this.to;
    return this.to.map((c, i) => c.map((v, j) => this.from[i][j] + (v - this.from[i][j]) * k));
  },
  allowAnim() { return NP.isOpen && Player.playing && !document.documentElement.hasAttribute('data-lite') && !(this.frozen && S.effects !== 'full'); },
  kick() { if (!this.running) { this.running = true; raf(t => this.loop(t)); } },
  loop(t) {
    const anim = this.allowAnim(), mixing = performance.now() - this.mixAt < 700;
    if (!NP.isOpen || (!anim && !mixing)) { this.draw(t); this.running = false; return; }
    if (t - this.last >= 32) {
      const dt = t - this.last; this.last = t;
      if (anim) {
        this.phase += Math.min(dt, 100);
        this.frames.push(dt); if (this.frames.length > 90) this.frames.shift();
        if (this.frames.length === 90 && S.effects === 'auto') {
          const avg = this.frames.reduce((a, b) => a + b, 0) / 90;
          if (avg > 52) { this.frozen = true; Store.set('meshFrozen', true); }   // the device is struggling: keep it still
        }
      }
      this.draw(t);
    }
    raf(tt => this.loop(tt));
  },
  draw() {
    const p = this.current(); if (!p || !this.x) return;
    const W = this.cv.width, H = this.cv.height, x = this.x;
    const avg = [0, 1, 2].map(j => p.reduce((a, c) => a + c[j], 0) / 4 * .35);
    x.fillStyle = `rgb(${avg[0] | 0},${avg[1] | 0},${avg[2] | 0})`; x.fillRect(0, 0, W, H);
    const ph = this.phase / 18000 * Math.PI * 2;   // one full cycle every 18 seconds
    const spots = [[.25, .2, .3, .2], [.8, .35, .25, .3], [.3, .75, .28, .22], [.75, .85, .22, .26]];
    p.forEach((c, i) => {
      const s = spots[i];
      const cx = (s[0] + Math.cos(ph + i * 1.7) * s[2] * .5) * W, cy = (s[1] + Math.sin(ph * .9 + i * 2.1) * s[3] * .5) * H;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, W * .95);
      g.addColorStop(0, `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},.95)`); g.addColorStop(1, `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},0)`);
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    });
  }
};

/* =================== Now Playing =================== */
const NP = {
  isOpen: false, mode: 'art', built: false, lyr: null, lyIdx: -1, dragging: false,

  build() {
    const r = $('#np');
    r.innerHTML = `<div class="np-sheet"><canvas class="bg" width="36" height="64"></canvas><div class="dim"></div>
      <div class="np-in">
        <div class="grab"></div>
        <div class="stage">
          <div class="bigart"></div>
          <div class="mode-panel p-lyrics"><div class="chead"></div><div class="ly-wrap"><div class="ly"></div></div>
            <div class="ly-tools"><button class="t-tr">${ic('translate')}ترجمة</button><button class="t-pr">${ic('mic')}النطق</button></div></div>
          <div class="mode-panel p-queue"><div class="chead"></div>
            <div class="q-tools"><button class="q-sh">${ic('shuffle')}عشوائي</button><button class="q-rp">${ic('repeat')}تكرار</button><button class="q-am">${ic('automix')}مزج تلقائي</button></div>
            <div class="q-h">اللي جاي</div><div class="q-list rows"></div></div>
        </div>
        <div class="info"><div class="titles"><div class="ttl"><span dir="auto"></span></div><div class="art-n" dir="auto"></div></div>
          <button class="cbtn fav" aria-label="المفضلة">${ic('heart')}</button><button class="cbtn more" aria-label="خيارات">${ic('more')}</button></div>
        <div class="prog"><div class="track"><div class="fill"></div></div><div class="times"><span class="el num">0:00</span><span class="rm num">-0:00</span></div></div>
        <div class="livebar hidden"><i></i>بث مباشر</div>
        <div class="ctrls"><button class="pv" aria-label="السابق">${ic('prev')}</button><button class="pp" aria-label="تشغيل">${ic('play')}</button><button class="nx" aria-label="التالي">${ic('next')}</button></div>
        <div class="bottom"><button class="b-ly" aria-label="الكلمات">${ic('lyrics')}</button><button class="b-sp" aria-label="السرعة">${ic('speed')}<span class="tag num"></span></button><button class="b-sl" aria-label="مؤقت النوم">${ic('moon')}<span class="tag num"></span></button><button class="b-q" aria-label="قائمة الانتظار">${ic('queue')}</button></div>
      </div></div>`;
    this.r = r; this.sheet = $('.np-sheet', r);
    Mesh.init($('canvas', r));
    $('.pp', r).onclick = () => { Player.toggle(); N.haptic(); };
    $('.nx', r).onclick = () => Player.next();
    $('.pv', r).onclick = () => Player.prev();
    $('.fav', r).onclick = () => { const c = Player.cur(); if (!c) return; if (Player.isRadio()) Radio.setState(c, 'fav', !c.fav); else Lib.toggleFav(c.id); this.updFav(); N.haptic(); };
    $('.more', r).onclick = () => { const c = Player.cur(); if (!c) return; Player.isRadio() ? Radio.menu(c) : this.moreMenu(c); };
    $('.art-n', r).onclick = () => { const c = Player.cur(); if (c && !Player.isRadio()) { this.close(); App.go('artist', { key: c.artKey }); } };
    $('.b-ly', r).onclick = () => this.setMode(this.mode === 'lyrics' ? 'art' : 'lyrics');
    $('.b-q', r).onclick = () => this.setMode(this.mode === 'queue' ? 'art' : 'queue');
    $('.b-sp', r).onclick = () => Speed.open();
    $('.b-sl', r).onclick = () => Sleep.open();
    $('.t-tr', r).onclick = () => { S.showTr = !S.showTr; saveSettings(); this.updLyTools(); };
    $('.t-pr', r).onclick = () => { S.showPr = !S.showPr; saveSettings(); this.updLyTools(); };
    $('.q-sh', r).onclick = () => { Player.toggleShuffle(); this.updQTools(); };
    $('.q-rp', r).onclick = () => { Player.cycleRepeat(); this.updQTools(); };
    $('.q-am', r).onclick = () => {
      if (S.pure) return Toast.show('المزج التلقائي بيتقفل لوحده لما «الصوت الأصلي» يكون شغّال');
      S.autoMix = !S.autoMix; saveSettings(); Player.applyMixing(); this.updQTools();
      Toast.show(S.autoMix ? 'المزج التلقائي شغّال: الأغاني هتدخل على بعض بنعومة' : 'المزج التلقائي اتقفل');
    };
    $('.ly', r).addEventListener('click', e => { const l = e.target.closest('.ln'); if (l && this.lyr && this.lyr.timed) Player.seek(+l.dataset.t); });
    this.wireProgress(); this.wireDrag(); this.wireQueue();
    Bus.on('track', () => this.isOpen && this.updTrack());
    Bus.on('play', () => this.updPlay());
    Bus.on('queue', () => { if (this.isOpen && this.mode === 'queue') this.renderQueue(); });
    Bus.on('fav', () => this.isOpen && this.updFav());
    Bus.on('speed', () => this.updBottom());
    Bus.on('sleep', () => this.updBottom());
    this.built = true;
  },

  open() {
    if (!Player.cur()) return;
    if (!this.built) this.build();
    this.isOpen = true;
    this.r.classList.add('on'); this.r.setAttribute('aria-hidden', 'false');
    this.updTrack(); this.updPlay(); this.updBottom();
    if (this.mode === 'queue') this.renderQueue();
    this.loop();
  },
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.r.classList.remove('on'); this.r.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    const t = $('.ttl', this.r); if (t) t.classList.remove('mq');
  },

  setMode(m) {
    if (m === 'lyrics' && Player.isRadio()) return;
    this.mode = m;
    this.r.classList.toggle('m-lyrics', m === 'lyrics');
    this.r.classList.toggle('m-queue', m === 'queue');
    $('.b-ly', this.r).classList.toggle('on', m === 'lyrics');
    $('.b-q', this.r).classList.toggle('on', m === 'queue');
    if (m === 'lyrics') { this.loadLyrics(); }
    if (m === 'queue') { this.renderQueue(); this.updQTools(); }
  },

  updTrack() {
    const c = Player.cur(); if (!c) return this.close();
    const radio = Player.isRadio(), r = this.r;
    const name = radio ? c.name : c.t, sub = radio ? (c.genre || 'راديو') : c.ar;
    const artH = radio ? Radio.artHTML(c, '') : Art.html(c.art, c.alb || c.t);
    $('.bigart', r).innerHTML = artH;
    $$('.chead', r).forEach(h => { h.innerHTML = (radio ? Radio.artHTML(c, '') : Art.html(c.art, c.alb || c.t)) + `<div style="min-width:0;flex:1"><div class="t ell" dir="auto">${esc(name)}</div><div class="s ell" dir="auto">${esc(sub)}</div></div>`; });
    const ttl = $('.ttl', r), sp = $('span', ttl);
    sp.textContent = name; ttl.classList.remove('mq');
    $('.art-n', r).textContent = sub;
    $('.prog', r).classList.toggle('hidden', radio);
    $('.livebar', r).classList.toggle('hidden', !radio);
    $('.b-ly', r).style.visibility = radio ? 'hidden' : '';
    $('.b-sp', r).style.visibility = radio ? 'hidden' : '';
    if (radio && this.mode === 'lyrics') this.setMode('art');
    this.updFav();
    /* marquee for long titles: starts after a 2s pause */
    raf(() => {
      const over = sp.scrollWidth - ttl.clientWidth;
      if (over > 4) {
        const rtl = /[\u0590-\u08FF]/.test(name.trim()[0] || '');
        ttl.style.setProperty('--mqx', (rtl ? 1 : -1) * (over + 48) + 'px');
        ttl.style.setProperty('--mqd', Math.max(8, (over + 48) / 28) + 's');
        ttl.classList.add('mq');
      }
    });
    /* adaptive background */
    const fixed = S.npColor === 'theme';
    const src = radio ? (c.img || '') : c.art;
    const pal = fixed ? Promise.resolve(this.themePalette()) : (radio && !c.img ? Promise.resolve(c.color && c.color[0] === '#' ? [hexToRgb(c.color), ...Palette.fromHue(hueOf(c.name)).slice(1)] : Palette.fromHue(hueOf(c.name))) : Palette.get(src, radio ? c.name : (c.alb || c.t)));
    const key = Player.curKey;
    pal.then(p => {
      if (key !== Player.curKey) return;
      Mesh.setPalette(p);
      const lmax = Math.max(...p.map(relLum));
      let a = clamp(1 - 0.16 / Math.max(lmax, .01), .22, .8);   // keep white text at 4.5:1 or better
      if (document.documentElement.dataset.theme === 'oled') a = Math.min(.9, a + .12);
      $('.dim', r).style.opacity = a.toFixed(2);
    });
    if (this.mode === 'lyrics') this.loadLyrics();
    if (this.mode === 'queue') this.renderQueue();
  },
  themePalette() {
    const cs = getComputedStyle(document.documentElement);
    const a = cs.getPropertyValue('--accent').trim(), b = cs.getPropertyValue('--accent2').trim();
    if (!a.startsWith('#')) return Palette.fromHue(220).map(c => c.map(v => v * .5));
    const c1 = hexToRgb(a), c2 = b.startsWith('#') ? hexToRgb(b) : c1;
    return [c1, c2, c1.map(v => v * .6), c2.map(v => v * .5)];
  },
  updPlay() {
    if (!this.built) return;
    $('.pp', this.r).innerHTML = ic(Player.playing ? 'pause' : 'play');
    $('.pp', this.r).setAttribute('aria-label', Player.playing ? 'إيقاف مؤقت' : 'تشغيل');
    this.r.classList.toggle('paused', !Player.playing);
    if (this.isOpen) { Mesh.kick(); this.loop(); }
  },
  updFav() {
    const c = Player.cur(); if (!c) return;
    const on = Player.isRadio() ? !!c.fav : Lib.isFav(c.id);
    const b = $('.fav', this.r); b.innerHTML = ic(on ? 'heart-f' : 'heart'); b.classList.toggle('on', on);
  },
  updBottom() {
    if (!this.built) return;
    const sp = Player.speed;
    $('.b-sp .tag', this.r).textContent = sp !== 1 ? sp + '×' : '';
    $('.b-sp', this.r).classList.toggle('on', sp !== 1);
    const sl = Player.sleepLeft;
    $('.b-sl', this.r).classList.toggle('on', !!sl);
    $('.b-sl .tag', this.r).textContent = sl > 0 ? Math.ceil(sl / 60000) + 'د' : sl === -2 ? '♪' : '';
  },
  updLyTools() {
    this.r.classList.toggle('show-tr', !!S.showTr); this.r.classList.toggle('show-pr', !!S.showPr);
    $('.t-tr', this.r).classList.toggle('on', !!S.showTr); $('.t-pr', this.r).classList.toggle('on', !!S.showPr);
    const has = this.lyr && this.lyr.lines.some(l => l.tr), hasP = this.lyr && this.lyr.lines.some(l => l.pr);
    $('.t-tr', this.r).classList.toggle('hidden', !has); $('.t-pr', this.r).classList.toggle('hidden', !hasP);
  },
  updQTools() {
    const r = this.r;
    $('.q-sh', r).classList.toggle('on', Player.shuffle);
    $('.q-rp', r).classList.toggle('on', Player.repeat > 0);
    $('.q-rp', r).innerHTML = ic(Player.repeat === 1 ? 'repeat1' : 'repeat') + (Player.repeat === 1 ? 'تكرار الأغنية' : 'تكرار');
    $('.q-am', r).classList.toggle('on', S.autoMix && !S.pure);
    $('.q-am', r).disabled = !!S.pure;
    $('.q-sh', r).disabled = Player.isRadio();
  },

  /* ---------- per-frame updates, only while visible ---------- */
  loop() {
    if (this._loop) return;
    this._loop = true;
    let lastSec = -1;
    const fill = $('.fill', this.r), el = $('.el', this.r), rm = $('.rm', this.r);
    const tick = () => {
      if (!this.isOpen) { this._loop = false; return; }
      const d = Player.dur, p = this.dragging ? this.dragPos : Player.livePos();
      if (d > 0) {
        fill.style.transform = `scaleX(${clamp(p / d, 0, 1).toFixed(4)})`;
        const s = Math.floor(p / 1000);
        if (s !== lastSec) { lastSec = s; el.textContent = fmt(p); rm.textContent = '-' + fmt(Math.max(0, d - p)); }
      }
      if (this.mode === 'lyrics' && this.lyr && this.lyr.timed) this.syncLyrics(p);
      if (!Player.playing && !this.dragging) { this._loop = false; return; }
      raf(tick);
    };
    raf(tick);
  },

  wireProgress() {
    const pr = $('.prog', this.r), tr = $('.track', pr);
    const at = x => { const r = tr.getBoundingClientRect(); return clamp((x - r.left) / r.width, 0, 1) * Math.max(0, Player.dur); };
    pr.addEventListener('pointerdown', e => {
      if (Player.dur <= 0) return;
      e.stopPropagation();
      this.dragging = true; this.dragPos = at(e.clientX); pr.classList.add('active');
      try { pr.setPointerCapture(e.pointerId); } catch (_) {}
      this.loop();
    });
    pr.addEventListener('pointermove', e => { if (this.dragging) this.dragPos = at(e.clientX); });
    const up = e => { if (!this.dragging) return; this.dragging = false; pr.classList.remove('active'); Player.seek(at(e.clientX)); this.loop(); };
    pr.addEventListener('pointerup', up); pr.addEventListener('pointercancel', () => { this.dragging = false; pr.classList.remove('active'); });
  },

  /* swipe down anywhere (outside lists) to close smoothly back into the mini player */
  wireDrag() {
    const s = this.sheet; let y0 = null, x0 = 0, dy = 0, t0 = 0, active = false;
    s.addEventListener('pointerdown', e => {
      if (e.target.closest('.prog,.q-list,.handle,button,.ly-wrap,input')) return;
      y0 = e.clientY; x0 = e.clientX; dy = 0; t0 = performance.now(); active = false;
    });
    s.addEventListener('pointermove', e => {
      if (y0 == null) return;
      dy = e.clientY - y0;
      if (!active && dy > 10 && Math.abs(dy) > Math.abs(e.clientX - x0)) { active = true; this.r.classList.add('drag'); try { s.setPointerCapture(e.pointerId); } catch (_) {} }
      if (active) s.style.transform = `translateY(${Math.max(0, dy)}px)`;
    });
    const up = () => {
      if (y0 == null) return; y0 = null;
      this.r.classList.remove('drag');
      if (!active) return;
      const v = dy / Math.max(1, performance.now() - t0);
      s.style.transform = '';
      if (dy > 140 || v > .6) this.close();
    };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  },

  /* ---------- lyrics ---------- */
  loadLyrics() {
    const c = Player.cur(); const wrap = $('.ly-wrap', this.r), ly = $('.ly', this.r);
    $$('.ly-empty', this.r).forEach(x => x.remove());
    this.lyIdx = -1;
    if (!c || Player.isRadio()) return;
    this.lyr = Lyrics.parse(Lyrics.get(c.id));
    if (!this.lyr) {
      ly.innerHTML = ''; wrap.classList.add('hidden');
      const e = el('div', 'ly-empty'); e.innerHTML = `${ic('lyrics')}<div>مفيش كلمات للأغنية دي لسه</div><button class="btn small tap" style="background:rgba(255,255,255,.9);color:#111">ضيف الكلمات</button>`;
      $('button', e).onclick = () => this.editLyrics(c);
      wrap.after(e); this.updLyTools(); return;
    }
    wrap.classList.remove('hidden');
    ly.classList.toggle('plain', !this.lyr.timed);
    ly.innerHTML = this.lyr.lines.map((l, i) => `<div class="ln" data-i="${i}" data-t="${l.t}" dir="auto">${esc(l.x || '♪')}${l.tr ? `<div class="tr">${esc(l.tr)}</div>` : ''}${l.pr ? `<div class="pr">${esc(l.pr)}</div>` : ''}</div>`).join('');
    ly.style.transform = '';
    this.lines = $$('.ln', ly);
    this.updLyTools();
    if (!this.lyr.timed) { wrap.style.overflowY = 'auto'; ly.style.position = 'relative'; ly.style.padding = '8px 4px 80px'; }
    else { wrap.style.overflowY = ''; ly.style.position = ''; ly.style.padding = ''; this.syncLyrics(Player.livePos(), true); }
  },
  syncLyrics(p, force) {
    const L = this.lyr.lines; let lo = 0, hi = L.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t <= p + 250) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k === this.lyIdx && !force) return;
    const prev = this.lyIdx; this.lyIdx = k;
    if (prev >= 0 && this.lines[prev]) this.lines[prev].classList.remove('on');
    const cur = this.lines[Math.max(0, k)];
    if (k >= 0 && cur) cur.classList.add('on');
    this.lines.forEach((e, i) => e.classList.toggle('far', Math.abs(i - k) > 1));
    const wrap = $('.ly-wrap', this.r), ly = $('.ly', this.r);
    if (cur) ly.style.transform = `translateY(${-(cur.offsetTop - wrap.clientHeight * .32)}px)`;
  },
  editLyrics(s) {
    Sheet.prompt({
      title: 'كلمات «' + s.t + '»', value: Lyrics.get(s.id), multiline: true, placeholder: 'الصق الكلمات هنا',
      hint: 'لو الكلمات معاها توقيت لكل سطر هتمشي مع الأغنية لوحدها. ولو كتبت السطر مرتين بنفس التوقيت، التاني هيظهر كترجمة والتالت كنطق.'
    }).then(v => { if (v == null) return; Lyrics.set(s.id, v); if (this.isOpen && this.mode === 'lyrics') this.loadLyrics(); Toast.show(v ? 'الكلمات اتحفظت' : 'الكلمات اتشالت', { icon: 'lyrics' }); });
  },

  /* ---------- queue with drag & drop ---------- */
  renderQueue() {
    const host = $('.q-list', this.r), q = Player.q, i = Player.i;
    const up = q.slice(i + 1, i + 101);
    host.innerHTML = up.map((e, k) => {
      const it = Player.resolve(e); if (!it) return '';
      const radio = e.k === 'r';
      return `<div class="row" data-k="${k}">${radio ? Radio.artHTML(it, 'sm') : Art.html(it.art, it.alb || it.t, 'sm')}<div class="rt"><div class="t" dir="auto">${esc(radio ? it.name : it.t)}</div><div class="s" dir="auto">${esc(radio ? 'راديو' : it.ar)}</div></div><div class="handle">${ic('handle')}</div></div>`;
    }).join('') + (q.length - i - 1 > 100 ? `<div class="q-more">و${nSongs(q.length - i - 101)} كمان</div>` : '') + (!up.length ? `<div class="q-more">مفيش حاجة بعد الأغنية دي${Player.repeat === 2 ? '، والقائمة هتعيد من الأول' : ''}</div>` : '');
    this.updQTools();
  },
  wireQueue() {
    const host = $('.q-list', this.r);
    sortable(host, { itemSel: '.row', handleSel: '.handle', scroller: host, onDrop: (a, b) => { Player.move(Player.i + 1 + a, Player.i + 1 + b); } });
    host.addEventListener('click', e => { const r = e.target.closest('.row'); if (!r || e.target.closest('.handle')) return; Player.skipTo(Player.i + 1 + +r.dataset.k); });
    onLongPress(host, '.row', r => {
      const idx = Player.i + 1 + +r.dataset.k, it = Player.resolve(Player.q[idx]); if (!it) return;
      Sheet.menu({ title: it.t || it.name, sub: it.ar || '' }, [
        { icon: 'play', label: 'شغّلها دلوقتي', fn: () => Player.skipTo(idx) },
        { icon: 'next1', label: 'خليها اللي بعد دي', fn: () => Player.move(idx, Player.i + 1) },
        { icon: 'trash', label: 'شيلها من قائمة الانتظار', danger: true, fn: () => Player.removeAt(idx) }
      ]);
    });
  },

  moreMenu(c) {
    Menus.song(c);
  }
};

/* =================== speed =================== */
const Speed = {
  open() {
    const body = el('div');
    const presets = [0.5, 0.75, 1, 1.25, 1.5, 2];
    body.innerHTML = `<div style="text-align:center;font-size:40px;font-weight:700;margin:4px 0 6px" class="num sv"></div>
      <div style="padding:0 24px"><input type="range" min="0.5" max="2" step="0.05" class="sr"></div>
      <div class="chips" style="justify-content:center;flex-wrap:wrap;margin:14px 0">${presets.map(p => `<button class="pill tap" data-v="${p}">${p}×</button>`).join('')}</div>
      <div class="hint" style="text-align:center">طبقة الصوت بتفضل طبيعية مهما غيّرت السرعة.</div>`;
    const sv = $('.sv', body), sr = $('.sr', body);
    const show = v => { sv.textContent = v.toFixed(2).replace(/0$/, '') + '×'; sr.value = v; sr.style.setProperty('--v', ((v - .5) / 1.5 * 100) + '%'); $$('.pill', body).forEach(b => b.classList.toggle('on', +b.dataset.v === v)); };
    show(Player.speed);
    sr.addEventListener('input', () => { const v = +sr.value; show(v); Player.setSpeed(v); });
    body.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { Player.setSpeed(+b.dataset.v); show(Player.speed); N.haptic(); } });
    if (S.pure) body.insertAdjacentHTML('beforeend', `<div class="hint" style="text-align:center">السرعة مش هتتغيّر طول ما «الصوت الأصلي» شغّال.</div>`);
    Sheet.open({ title: 'سرعة التشغيل', body });
  }
};

/* =================== sleep timer =================== */
const Sleep = {
  open() {
    const left = Player.sleepLeft;
    const items = [15, 30, 45, 60, 90].map(m => ({ icon: 'moon', label: m === 60 ? 'ساعة' : m === 90 ? 'ساعة ونص' : nMin(m), fn: () => this.set(m) }));
    items.push({ icon: 'note', label: 'لما الأغنية دي تخلص', fn: () => this.set(0, true) });
    items.push({ icon: 'edit', label: 'مدة تانية', fn: () => this.custom() });
    if (left) items.unshift({ icon: 'plus', label: 'زوّد 10 دقايق', fn: () => this.add(10) }, { icon: 'x', label: 'إلغاء المؤقت', danger: true, fn: () => this.cancel() }, null);
    Sheet.menu({ title: 'مؤقت النوم', sub: left > 0 ? 'باقي ' + nMin(Math.ceil(left / 60000)) : left === -2 ? 'هيقف لما الأغنية تخلص' : 'الصوت هيوطى بالراحة لحد ما يقف' }, items);
  },
  custom() {
    const body = el('div');
    body.innerHTML = `<div style="text-align:center;font-size:36px;font-weight:700;margin:6px 0" class="cv"></div><div style="padding:0 24px 18px"><input type="range" min="5" max="180" step="5" value="25" class="cr"></div>`;
    const cv = $('.cv', body), cr = $('.cr', body);
    const show = () => { cv.textContent = fmtLong(+cr.value * 60000); cr.style.setProperty('--v', ((cr.value - 5) / 175 * 100) + '%'); };
    cr.addEventListener('input', show); show();
    Sheet.open({ title: 'اختار المدة', body, left: { label: 'إلغاء', fn: h => h.close() }, right: { label: 'تشغيل', bold: true, fn: h => { h.close(); this.set(+cr.value); } } });
  },
  set(min, end) {
    N.sleep(min, !!end);
    Player.sleepLeft = end ? -2 : min * 60000; Bus.emit('sleep');
    Toast.show(end ? MSG.sleepEnd : MSG.sleep(min), { icon: 'moon', ms: 6000, actions: [{ label: 'زوّد 10 دقايق', fn: () => this.add(10) }, { label: 'إلغاء المؤقت', fn: () => this.cancel() }] });
  },
  add(m) {
    N.sleepAdd(m);
    const left = Math.max(0, Player.sleepLeft) + m * 60000; Player.sleepLeft = left; Bus.emit('sleep');
    Toast.show(MSG.sleep(Math.ceil(left / 60000)), { icon: 'moon', actions: [{ label: 'زوّد 10 دقايق', fn: () => this.add(10) }, { label: 'إلغاء المؤقت', fn: () => this.cancel() }] });
  },
  cancel() { N.sleepCancel(); Player.sleepLeft = 0; Bus.emit('sleep'); Toast.show('المؤقت اتلغى', { icon: 'moon' }); }
};
