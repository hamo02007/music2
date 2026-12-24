/* Unified audio engine facade + queue controller.
   Native (Android service) when available, HTML audio fallback in a browser. */
'use strict';
(function (M) {
  const N = M.native;

  /* ======================= Web (browser) engine ======================= */
  function WebEngine() {
    const a = new Audio();
    a.preload = 'auto';
    let q = [], i = -1, repeat = 0, speed = 1, ab = null, sleepAt = 0, sleepEot = false, fadeT = null, radioIdx = 0, radioTimer = null, pure = false;
    let lastPos = 0;
    const self = this;
    function cur() { return q[i]; }
    function emitState() {
      M.emit('engine', { t: 'state', playing: !a.paused, buffering: a.readyState < 3 && !a.paused, index: i, id: cur() ? cur().id : '', pos: a.currentTime * 1000 || 0, dur: cur() && cur().radio ? 0 : (a.duration * 1000 || (cur() ? cur().dur : 0)), speed });
    }
    async function srcFor(it) {
      if (it.radio) return it.urls[radioIdx % it.urls.length];
      if (it.uri.startsWith('idb:')) { const f = await M.fileGet(it.uri.slice(4)); return f ? URL.createObjectURL(f) : ''; }
      return it.uri;
    }
    let loadId = 0, expected = '';
    async function load(startMs, play) {
      const it = cur(); if (!it) return;
      const my = ++loadId;
      clearTimeout(radioTimer);
      if (a.src && a.src.startsWith('blob:')) URL.revokeObjectURL(a.src);
      const src = await srcFor(it);
      if (my !== loadId) return;
      a.src = src;
      expected = a.src;
      a.playbackRate = it.radio || pure ? 1 : speed;
      a.preservesPitch = true;
      if (startMs) a.addEventListener('loadedmetadata', () => { a.currentTime = startMs / 1000; }, { once: true });
      if (it.radio) radioTimer = setTimeout(() => { if (my === loadId && a.readyState < 3) fail(); }, 5000);
      if (play) a.play().catch(() => {});
      emitState();
    }
    function fail() {
      const it = cur(); if (!it || !it.radio) { self.next(); return; }
      radioIdx++;
      if (radioIdx < it.urls.length) { load(0, true); return; }
      a.pause(); a.removeAttribute('src'); a.load();
      M.emit('engine', { t: 'radio', ok: false, id: it.id });
      emitState();
    }
    a.addEventListener('playing', () => { clearTimeout(radioTimer); const it = cur(); if (it && it.radio) M.emit('engine', { t: 'radio', ok: true, id: it.id }); emitState(); });
    a.addEventListener('pause', emitState);
    a.addEventListener('waiting', emitState);
    a.addEventListener('error', () => { const it = cur(); if (!it || a.src !== expected) return; if (it.radio) fail(); else { M.emit('engine', { t: 'err', id: it.id }); setTimeout(() => self.next(), 300); } });
    a.addEventListener('ended', () => {
      if (sleepEot) { sleepEot = false; emitState(); M.emit('engine', { t: 'sleepdone' }); return; }
      if (repeat === 2) { a.currentTime = 0; a.play(); return; }
      if (i + 1 < q.length || repeat === 1) { i = (i + 1) % q.length; load(0, true); M.emit('engine', { t: 'index', i, id: cur().id }); }
      else { emitState(); M.emit('engine', { t: 'ended' }); }
    });
    a.addEventListener('timeupdate', () => {
      const p = a.currentTime * 1000;
      if (ab && ab.b > 0 && p >= ab.b) a.currentTime = ab.a / 1000;
      if (Math.abs(p - lastPos) > 400) { lastPos = p; M.emit('engine', { t: 'pos', pos: p, dur: cur() && cur().radio ? 0 : a.duration * 1000 || 0 }); }
    });
    setInterval(() => {
      if (!sleepAt) return;
      const rem = sleepAt - Date.now();
      if (rem <= 0) { sleepAt = 0; a.pause(); a.volume = 1; M.emit('engine', { t: 'sleepdone' }); }
      else a.volume = rem < 15000 ? rem / 15000 : 1;
    }, 250);
    this.setQueue = (items, idx, start, play) => { q = items; i = idx; radioIdx = 0; ab = null; load(start, play); };
    this.updateQueue = (items, idx) => { const before = cur(); q = items; i = idx; if (!before || !cur() || before.id !== cur().id) load(0, !a.paused); };
    this.playIndex = (idx) => { i = idx; radioIdx = 0; ab = null; load(0, true); };
    this.toggle = () => { if (a.paused) this.play(); else this.pause(); };
    this.play = () => { const it = cur(); if (!it) return; if (it.radio && (!a.src || a.error)) { radioIdx = 0; load(0, true); return; } a.play().catch(() => {}); };
    this.pause = () => { a.pause(); const it = cur(); if (it && it.radio) { a.removeAttribute('src'); a.load(); } emitState(); };
    this.next = () => { if (!q.length) return; i = (i + 1 < q.length) ? i + 1 : 0; ab = null; load(0, true); M.emit('engine', { t: 'index', i, id: cur().id }); };
    this.prev = () => { if (a.currentTime > 3) { a.currentTime = 0; return; } if (!q.length) return; i = i > 0 ? i - 1 : (repeat === 1 ? q.length - 1 : 0); ab = null; load(0, true); M.emit('engine', { t: 'index', i, id: cur().id }); };
    this.stop = () => { a.pause(); };
    this.seek = (ms) => { if (isFinite(a.duration)) a.currentTime = ms / 1000; emitState(); };
    this.setSpeed = (v) => { speed = v; if (cur() && !cur().radio && !pure) a.playbackRate = v; };
    this.setRepeat = (r) => { repeat = r; };
    this.setCrossfade = () => {};
    this.setAB = (x, y) => { ab = x >= 0 ? { a: x, b: y } : null; };
    this.setSleep = (ms, eot) => { sleepEot = eot; sleepAt = ms > 0 ? Date.now() + ms : 0; if (!sleepAt) a.volume = 1; };
    this.setEq = () => {}; this.setNormalize = () => {}; this.setFav = () => {};
    this.setPure = (v) => { pure = v; a.playbackRate = v ? 1 : speed; };
    this.requestState = emitState;
    this.testStream = (url) => new Promise(res => {
      const t = new Audio(); let done = false;
      const fin = ok => { if (done) return; done = true; t.removeAttribute('src'); t.load(); res(ok); };
      t.oncanplay = () => fin(true); t.onerror = () => fin(false); setTimeout(() => fin(false), 8000);
      t.src = url; t.load();
    });
    this.getVolume = () => a.volume; this.setVolume = v => { a.volume = M.clamp(v, 0, 1); };
    this.audio = a;
  }

  /* ======================= Native engine ======================= */
  function NativeEngine() {
    const tests = {};
    this.setQueue = (items, idx, start, play) => N.setQueue(JSON.stringify(items), idx, start || 0, !!play);
    this.updateQueue = (items, idx) => N.updateQueue(JSON.stringify(items), idx);
    this.playIndex = i => N.playIndex(i);
    this.toggle = () => N.toggle(); this.play = () => N.play(); this.pause = () => N.pause();
    this.next = () => N.next(); this.prev = () => N.prev(); this.stop = () => N.stop();
    this.seek = ms => N.seek(ms); this.setSpeed = v => N.setSpeed(v); this.setRepeat = r => N.setRepeat(r);
    this.setCrossfade = ms => N.setCrossfade(ms); this.setAB = (a, b) => N.setAB(a, b);
    this.setSleep = (ms, eot) => N.setSleep(ms, !!eot); this.setEq = o => N.setEq(JSON.stringify(o));
    this.setNormalize = v => N.setNormalize(!!v); this.setPure = v => N.setPure(!!v); this.setFav = v => N.setFav(!!v);
    this.requestState = () => N.requestState();
    this.getVolume = () => N.getVolume(); this.setVolume = v => N.setVolume(v);
    this.testStream = url => new Promise(res => { const tk = M.uid(); tests[tk] = res; N.testStream(url, tk); setTimeout(() => { if (tests[tk]) { tests[tk](false); delete tests[tk]; } }, 12000); });
    M.on('native:test', e => { const f = tests[e.token]; if (f) { delete tests[e.token]; f(e.ok); } });
  }

  const E = N ? new NativeEngine() : new WebEngine();
  M.E = E;

  /* Events coming from the Android side */
  window.__nativeEvent = function (e) {
    if (!e || !e.t) return;
    if (['state', 'pos', 'index', 'ended', 'radio', 'err', 'meta', 'sleepdone', 'fav'].includes(e.t)) M.emit('engine', e);
    else M.emit('native:' + e.t, e);
  };

  /* ======================= Player / queue controller ======================= */
  const P = M.P = {
    list: [], orig: [], index: -1, playing: false, buffering: false, pos: 0, dur: 0, posAt: 0,
    shuffle: false, repeat: 0, infinity: false, ctx: null, sleepAt: 0, sleepEot: false, ab: null,
    radioMeta: '', heard: [], listened: 0, lastTick: 0
  };

  P.cur = () => P.list[P.index];
  P.curTrack = () => { const id = P.cur(); return id ? (M.track(id) || M.stationById(id)) : null; };
  P.isRadio = () => { const id = P.cur(); return !!id && id.startsWith('st:'); };
  P.livePos = () => P.playing && !P.buffering ? P.pos + (performance.now() - P.posAt) * (P.isRadio() ? 1 : (M.prefs.pure ? 1 : M.prefs.speed)) : P.pos;

  function engineItem(id) {
    if (id.startsWith('st:')) {
      const s = M.stationById(id);
      if (!s) return null;
      return { id, radio: true, uri: s.streamUrl, urls: [s.streamUrl].concat(s.fallbackUrls || []).filter(Boolean), title: M.stName(s), artist: M.stSub(s), album: '', art: s.art || (s.artwork ? '/' + s.artwork : ''), fav: !!s.fav, dur: 0 };
    }
    const t = M.track(id);
    if (!t) return null;
    return { id, uri: t.uri, title: M.tTitle(t), artist: M.tArtist(t), album: M.tAlbum(t), art: t.e && t.e.art ? t.e.art : t.uri, dur: t.dur || 0, fav: !!t.fav };
  }
  P.items = () => P.list.map(engineItem).filter(Boolean);
  function sanitizeList() { P.list = P.list.filter(id => id.startsWith('st:') ? M.stationById(id) : M.track(id)); }

  function persist() {
    M.data.session = { list: P.list, orig: P.orig, index: P.index, pos: Math.round(P.livePos()), shuffle: P.shuffle, repeat: P.repeat, infinity: P.infinity, ctx: P.ctx };
    M.save('session', 300);
  }
  P.persist = persist;

  /** Start playback of exactly the tapped item; everything after it follows in the visible order. */
  P.playList = function (ids, index, ctx, opts) {
    opts = opts || {};
    ids = ids.slice();
    index = M.clamp(index || 0, 0, ids.length - 1);
    if (!ids.length) return;
    const tapped = ids[index];
    if (P.cur() === tapped && !opts.restart && !opts.shuffle) {
      if (!P.playing) E.play();
      else M.openNowPlaying && M.openNowPlaying();
      return;
    }
    flushListen();
    P.orig = ids.slice();
    let shuffle = opts.shuffle != null ? opts.shuffle : P.shuffle;
    if (opts.shuffleAll) { shuffle = true; index = Math.floor(Math.random() * ids.length); }
    if (shuffle) {
      const first = ids[index];
      const rest = ids.filter((_, i) => i !== index);
      M.shuffleArr(rest);
      P.list = [first].concat(rest);
      P.index = 0;
    } else { P.list = ids; P.index = index; }
    P.shuffle = shuffle;
    P.ctx = ctx || null;
    if (ctx) M.noteContext(ctx);
    P.pos = 0; P.dur = 0; P.posAt = performance.now(); P.playing = true; P.ab = null; P.radioMeta = '';
    E.setQueue(P.items(), P.index, 0, true);
    persist();
    M.emit('queue'); M.emit('track');
    bgPrompt();
  };
  P.playStation = function (st) {
    if (M.prefs.localOnly) return;
    const id = st.id.startsWith('st:') ? st.id : 'st:' + st.id;
    if (P.cur() === id && P.playing) { M.openNowPlaying && M.openNowPlaying(); return; }
    if (!M.online()) M.offlineBanner(true);
    st.lastPlayed = Date.now(); M.save('stations');
    P.playList([id], 0, { type: 'station', key: id }, { shuffle: false, restart: true });
  };
  P.toggle = () => { if (!P.cur()) return; P.playing ? E.pause() : E.play(); P.playing = !P.playing; P.posAt = performance.now(); M.emit('state'); };
  P.next = () => { if (!P.cur()) return; flushListen(); if (P.index + 1 >= P.list.length && P.infinity) extendSimilar(true); E.next(); };
  P.prev = () => { if (!P.cur()) return; if (P.livePos() > 3000) { P.seek(0); return; } flushListen(); E.prev(); };
  P.seek = ms => { P.pos = ms; P.posAt = performance.now(); E.seek(ms); M.emit('pos'); };
  P.playAt = i => { if (i < 0 || i >= P.list.length) return; flushListen(); P.index = i; P.pos = 0; P.ab = null; E.playIndex(i); persist(); M.emit('track'); M.emit('queue'); };
  function sync() { E.updateQueue(P.items(), P.index); persist(); M.emit('queue'); }
  P.addNext = ids => {
    if (!P.cur()) { P.playList(ids, 0, null); return; }
    ids = ids.filter(id => id !== P.cur());
    P.list.splice(P.index + 1, 0, ...ids);
    P.orig.splice(P.orig.indexOf(P.cur()) + 1, 0, ...ids);
    sync();
  };
  P.addEnd = ids => { if (!P.cur()) { P.playList(ids, 0, null); return; } P.list.push(...ids); P.orig.push(...ids); sync(); };
  P.move = (from, to) => {
    if (from === to || from <= P.index || to <= P.index) return;
    const [x] = P.list.splice(from, 1); P.list.splice(to, 0, x); sync();
  };
  P.removeAt = i => { if (i === P.index || i < 0) return; const [x] = P.list.splice(i, 1); if (i < P.index) P.index--; const oi = P.orig.indexOf(x); if (oi >= 0) P.orig.splice(oi, 1); sync(); return x; };
  P.insertAt = (i, id) => { P.list.splice(i, 0, id); if (i <= P.index) P.index++; P.orig.push(id); sync(); };
  P.setShuffle = on => {
    const cur = P.cur(); if (!cur) { P.shuffle = on; return; }
    if (on) { const rest = P.list.filter((x, i) => i !== P.index); M.shuffleArr(rest); P.list = [cur].concat(rest); P.index = 0; }
    else { P.list = P.orig.slice(); P.index = Math.max(0, P.list.indexOf(cur)); }
    P.shuffle = on; sync(); M.emit('state');
  };
  P.setRepeat = r => { P.repeat = r; E.setRepeat(r); persist(); M.emit('state'); };
  P.setInfinity = on => { P.infinity = on; if (on && P.index >= P.list.length - 2) extendSimilar(false); persist(); M.emit('state'); };
  P.setSpeed = v => { M.setPref('speed', v); E.setSpeed(v); };
  P.setAB = (a, b) => { P.ab = a >= 0 ? { a, b } : null; E.setAB(a >= 0 ? a : -1, b >= 0 ? b : -1); M.emit('ab'); };
  P.setSleep = (ms, eot) => {
    P.sleepAt = ms > 0 ? Date.now() + ms : 0; P.sleepEot = !!eot;
    E.setSleep(ms, eot);
    M.emit('sleep');
    if (ms > 0) M.toast('الصوت هيقف لوحده بعد ' + M.minutes(ms), [['زوّد 10 دقايق', () => P.setSleep(P.sleepAt - Date.now() + 600000)], ['إلغاء المؤقت', () => P.setSleep(0)]], 4200);
    else if (eot) M.toast('الصوت هيقف بعد نهاية الأغنية دي');
  };
  P.stop = () => { E.stop(); P.playing = false; M.emit('state'); };

  /* AutoMix / crossfade — off automatically while pure (lossless) mode is on. */
  P.applyMix = () => { const p = M.prefs; E.setCrossfade(p.automix && !p.pure ? Math.max(1, p.mixSec) * 1000 : 0); };
  P.applyEffects = () => {
    const p = M.prefs;
    E.setPure(!!p.pure); E.setEq(p.eq); E.setNormalize(p.normalize); E.setSpeed(p.speed); P.applyMix();
  };

  /* "Continue with similar" from the local library */
  function extendSimilar(now) {
    const t = M.track(P.cur()); if (!t) return;
    const recent = new Set(P.list.slice(Math.max(0, P.index - 20), P.index + 1).concat(M.data.history.slice(-20).map(h => h.id)));
    const ids = M.similarTo(t, recent, 15);
    if (!ids.length) return;
    P.list.push(...ids); P.orig.push(...ids);
    if (!now) sync(); else { E.updateQueue(P.items(), P.index); persist(); M.emit('queue'); }
  }

  /* listening history (local only) */
  function flushListen() {
    const id = P.cur(); if (!id) return;
    const ms = P.listened; P.listened = 0;
    if (ms < 1000) return;
    M.logListen(id, ms);
  }
  P.flushListen = flushListen;
  setInterval(() => {
    const now = performance.now();
    if (P.playing && !P.buffering && P.lastTick) P.listened += Math.min(2000, now - P.lastTick);
    P.lastTick = now;
    if (P.playing && P.cur() && !P.isRadio()) { M.data.session && (M.data.session.pos = Math.round(P.livePos())); M.save('session', 0); }
  }, 2000);

  /* ---------- engine events ---------- */
  M.on('engine', e => {
    switch (e.t) {
      case 'state': {
        const wasId = P.cur();
        if (e.index >= 0 && e.id && P.list[e.index] === e.id && e.index !== P.index) {
          if (wasId && P.listened >= 1000) M.logListen(wasId, P.listened);
          P.listened = 0; P.index = e.index; P.ab = null; P.radioMeta = '';
          if (P.infinity && P.index >= P.list.length - 2) extendSimilar(false);
          persist();
        }
        P.playing = e.playing; P.buffering = e.buffering;
        if (e.pos != null) { P.pos = e.pos; P.posAt = performance.now(); }
        if (e.dur) P.dur = e.dur;
        M.emit('state');
        if (wasId !== P.cur()) { M.emit('track'); M.emit('queue'); }
        break;
      }
      case 'pos': P.pos = e.pos; P.dur = e.dur || P.dur; P.posAt = performance.now(); M.emit('pos'); break;
      case 'index': {
        flushListen();
        if (P.list[e.i] === e.id) P.index = e.i; else { const k = P.list.indexOf(e.id); if (k >= 0) P.index = k; }
        P.pos = 0; P.posAt = performance.now(); P.ab = null; P.radioMeta = '';
        if (P.infinity && P.index >= P.list.length - 2) extendSimilar(false);
        persist(); M.emit('track'); M.emit('queue');
        break;
      }
      case 'ended':
        flushListen();
        if (P.infinity) { extendSimilar(false); if (P.index + 1 < P.list.length) E.playIndex(P.index + 1); }
        P.playing = false; M.emit('state');
        break;
      case 'radio':
        if (!e.ok) { P.playing = false; P.buffering = false; M.toast(M.online() ? 'المحطة مش متاحة دلوقتي، جرّب محطة تانية أو حاول بعد شوية' : 'مفيش نت دلوقتي — تقدر تسمع أغانيك المحفوظة على الجهاز'); M.emit('state'); }
        M.emit('radio', e);
        break;
      case 'meta': P.radioMeta = M.safe(e.text || ''); M.emit('meta'); break;
      case 'err': M.missingTrack && M.missingTrack(e.id); break;
      case 'sleepdone': P.sleepAt = 0; P.sleepEot = false; M.emit('sleep'); break;
      case 'fav': M.setFav(e.id, e.on, true); break;
    }
  });

  function bgPrompt() {
    if (!M.isNative || M.prefs.bgPromptShown) return;
    M.setPref('bgPromptShown', true);
    setTimeout(() => M.sheet({
      title: 'خلّي الصوت شغّال على طول',
      body: M.h('div', null,
        M.h('p', { style: { margin: '0 20px 14px', color: 'var(--t2)', lineHeight: 1.6 } }, 'عشان الأغاني والراديو يفضلوا شغّالين حتى لما تقفل الشاشة، اسمح للتطبيق يشتغل بحرية'),
        M.h('div.btnrow', null,
          M.h('button.bigbtn.pri', { on: { click: () => { N.openBackgroundSettings(); M.closeSheet(); } } }, 'خلّي الصوت شغّال على طول'),
          M.h('button.bigbtn', { on: { click: () => M.closeSheet() } }, 'مش دلوقتي')))
    }), 1500);
  }

  /** Restore last session exactly (same song, same second) without auto-playing. */
  P.restore = function () {
    const s = M.data.session;
    if (!s || !s.list || !s.list.length) return;
    P.list = s.list; P.orig = s.orig || s.list.slice(); P.index = s.index || 0; P.shuffle = !!s.shuffle; P.repeat = s.repeat || 0; P.infinity = !!s.infinity; P.ctx = s.ctx;
    sanitizeList();
    if (!P.list.length) { P.index = -1; return; }
    P.index = M.clamp(P.index, 0, P.list.length - 1);
    P.pos = s.pos || 0; P.posAt = performance.now();
    const t = P.curTrack(); P.dur = t && t.dur || 0;
    let adopted = false;
    if (M.isNative) {
      const off = M.on('engine', e => { if (e.t === 'state' && e.id && P.list[e.index] === e.id) adopted = true; });
      E.requestState();
      setTimeout(() => {
        off();
        if (!adopted) { E.setQueue(P.items(), P.index, P.isRadio() ? 0 : P.pos, false); }
        E.setRepeat(P.repeat);
        P.applyEffects();
      }, 450);
    } else { E.setQueue(P.items(), P.index, P.isRadio() ? 0 : P.pos, false); E.setRepeat(P.repeat); P.applyEffects(); }
    M.emit('track'); M.emit('state');
  };
})(window.M);
