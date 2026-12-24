'use strict';
/* Bridge to the Android side. In a desktop browser (development only) a small simulator stands in. */
window.__nb = (type, payload) => Bus.emit('nb:' + type, payload);

const N = (() => {
  if (window.MB) {
    const M = window.MB;
    const safe = (f, d) => { try { return f(); } catch (e) { console.warn(e); return d; } };
    return {
      real: true,
      insets: () => safe(() => M.insets(), '24,24,0,0'),
      hasPerm: () => safe(() => M.hasPerm(), false),
      askPerm: () => safe(() => M.askPerm()),
      sysDark: () => safe(() => M.sysDark(), true),
      ready: () => safe(() => M.ready(), false),
      haptic: () => safe(() => M.haptic()),
      saveUi: (bg, light) => safe(() => M.saveUi(bg, light)),
      online: () => safe(() => M.online(), navigator.onLine),
      scan: () => safe(() => M.scan()),
      scanResult: () => safe(() => JSON.parse(M.scanResult() || '[]'), []),
      pickFiles: (multi, tag) => safe(() => M.pickFiles(!!multi, tag || 'files')),
      pickFolder: () => safe(() => M.pickFolder()),
      setRingtone: u => safe(() => M.setRingtone(u), 'fail'),
      setAlarm: u => safe(() => M.setAlarm(u), 'fail'),
      httpGet: (id, url) => safe(() => M.httpGet(id, url)),
      testStream: (id, url) => safe(() => M.testStream(id, url)),
      state: () => safe(() => JSON.parse(M.state() || '{}'), {}),
      queueIds: () => safe(() => JSON.parse(M.queueIds() || '[]'), []),
      setQueue: (items, i, pos, play) => safe(() => M.setQueue(JSON.stringify(items), i | 0, +pos || 0, !!play)),
      setTail: (from, items) => safe(() => M.setTail(from | 0, JSON.stringify(items))),
      insert: (at, items) => safe(() => M.insert(at | 0, JSON.stringify(items))),
      replace: (at, item, play) => safe(() => M.replace(at | 0, JSON.stringify([item]), !!play)),
      move: (a, b) => safe(() => M.move(a | 0, b | 0)),
      remove: i => safe(() => M.remove(i | 0)),
      play: () => safe(() => M.play()), pause: () => safe(() => M.pause()),
      next: () => safe(() => M.next()), prev: () => safe(() => M.prev()), restart: () => safe(() => M.restart()),
      skip: i => safe(() => M.skip(i | 0)), seek: ms => safe(() => M.seek(+ms || 0)),
      setSpeed: v => safe(() => M.setSpeed(+v)), setRepeat: m => safe(() => M.setRepeat(m | 0)),
      setFade: ms => safe(() => M.setFade(ms | 0)), setPure: b => safe(() => M.setPure(!!b)),
      sleep: (min, end) => safe(() => M.sleep(min | 0, !!end)), sleepAdd: m => safe(() => M.sleepAdd(m | 0)), sleepCancel: () => safe(() => M.sleepCancel()),
      eqInfo: () => safe(() => JSON.parse(M.eqInfo() || '{}'), {}), eqEnable: b => safe(() => M.eqEnable(!!b)),
      eqBand: (b, l) => safe(() => M.eqBand(b | 0, l | 0)), eqPreset: p => safe(() => M.eqPreset(p | 0)),
      eqRestore: o => safe(() => M.eqRestore(JSON.stringify(o)))
    };
  }

  /* ---------- development simulator (never used inside the app) ---------- */
  const sim = { q: [], i: -1, pos: 0, playing: false, speed: 1, rep: 0, last: performance.now(), sleepAt: 0, sleepEnd: false, eq: { on: false, levels: [300, 0, 0, 0, 300], preset: -1 } };
  const emit = (t, p) => setTimeout(() => window.__nb(t, p), 0);
  const step = () => {
    const t = performance.now(), dt = t - sim.last; sim.last = t;
    const cur = sim.q[sim.i];
    if (sim.playing && cur) {
      if (cur.live) { sim.pos += dt; }
      else {
        sim.pos += dt * sim.speed;
        const d = cur.d || 180000;
        if (sim.pos >= d) {
          if (sim.rep === 1) sim.pos = 0;
          else if (sim.i < sim.q.length - 1 || sim.rep === 2) { sim.i = (sim.i + 1) % sim.q.length; sim.pos = 0; emit('trans', String(sim.i)); if (sim.sleepEnd) { sim.playing = false; sim.sleepEnd = false; emit('sleepDone', '1'); } }
          else { sim.playing = false; sim.pos = d; emit('ended', '1'); }
        }
      }
      if (sim.sleepAt && Date.now() > sim.sleepAt) { sim.playing = false; sim.sleepAt = 0; emit('sleepDone', '1'); }
    }
  };
  setInterval(step, 250);
  const fakeArtists = ['عمرو دياب', 'أنغام', 'محمد منير', 'شيرين', 'تامر حسني', 'Adele', 'Coldplay', 'فيروز', 'أم كلثوم', 'Daft Punk', 'ويجز', 'مروان بابلو', 'Norah Jones', 'كاظم الساهر', 'إليسا'];
  const fakeGenres = ['بوب', 'طرب', 'روك', 'Jazz', 'هيب هوب', 'كلاسيك', ''];
  const lib = [];
  const count = +(new URLSearchParams(location.search).get('n') || 600);
  for (let k = 0; k < count; k++) {
    const a = fakeArtists[k % fakeArtists.length];
    const al = (k % 3 ? 'ألبوم ' : 'Album ') + (1 + (k % 37));
    lib.push({ id: 'm' + (1000 + k), u: 'sim://' + k, t: (k % 4 ? 'أغنية رقم ' : 'Track ') + (k + 1) + (k % 9 === 0 ? ' — نسخة طويلة جدًا جدًا للتجربة مع اسم طويل' : ''), a, al, alid: 7000 + (k % 37), d: 140000 + (k * 7919 % 160000), tr: 1 + k % 12, dk: 0, y: 1975 + (k * 13 % 50), da: 1700000000 + k * 3600, dm: 1, f: ['Music', 'Download', 'WhatsApp Audio', 'Bluetooth'][k % 4], fk: 'k' + (k % 4), c: '', g: fakeGenres[k % fakeGenres.length], aa: '' });
  }
  let scanOut = '[]';
  return {
    real: false,
    insets: () => '24,24,0,0', hasPerm: () => true, askPerm: () => emit('perm', '1'), sysDark: () => matchMedia('(prefers-color-scheme: dark)').matches,
    ready: () => true, haptic: () => {}, saveUi: () => {}, online: () => navigator.onLine,
    scan: () => { let n = 0; const iv = setInterval(() => { n += 150; emit('scanp', String(Math.min(n, lib.length))); if (n >= lib.length) { clearInterval(iv); scanOut = JSON.stringify(lib); emit('scan', 'ok'); } }, 60); },
    scanResult: () => { const r = JSON.parse(scanOut); scanOut = '[]'; return r; },
    pickFiles: (multi, tag) => emit('picked', JSON.stringify({ tag, items: tag.startsWith('img') ? [] : [{ id: 'f' + Date.now(), u: 'sim://f', t: 'ملف مضاف', a: '', al: '', d: 200000, da: Date.now() / 1000 }] })),
    pickFolder: () => emit('picked', JSON.stringify({ tag: 'folder', name: 'Music', items: [] })),
    setRingtone: () => 'ok', setAlarm: () => 'ok',
    httpGet: (id, url) => fetch(url).then(r => r.text()).then(b => emit('http', JSON.stringify({ id, ok: true, body: b }))).catch(() => emit('http', JSON.stringify({ id, ok: false, body: '' }))),
    testStream: (id, url) => emit('test', id + '|' + (/^https?:\/\/\S+\.\S+/.test(url) ? '1' : '0')),
    state: () => { step(); const c = sim.q[sim.i]; return { i: sim.i, p: Math.round(sim.pos), d: c ? (c.live ? -1 : (c.d || 180000)) : -1, pl: sim.playing, pw: sim.playing, b: false, st: 3, n: sim.q.length, id: c ? c.id : '', sl: sim.sleepAt ? sim.sleepAt - Date.now() : (sim.sleepEnd ? -2 : 0), t: performance.now() }; },
    queueIds: () => sim.q.map(x => x.id),
    setQueue: (items, i, pos, play) => { sim.q = items.slice(); sim.i = items.length ? clamp(i, 0, items.length - 1) : -1; sim.pos = pos || 0; sim.playing = !!play && items.length > 0; sim.last = performance.now(); },
    setTail: (from, items) => { sim.q.splice(from, sim.q.length - from, ...items); },
    insert: (at, items) => { sim.q.splice(at, 0, ...items); if (at <= sim.i) sim.i += items.length; },
    replace: (at, item, play) => { sim.q[at] = item; if (at === sim.i) { sim.pos = 0; if (play) sim.playing = true; } },
    move: (a, b) => { const [x] = sim.q.splice(a, 1); sim.q.splice(b, 0, x); if (sim.i === a) sim.i = b; else if (a < sim.i && b >= sim.i) sim.i--; else if (a > sim.i && b <= sim.i) sim.i++; },
    remove: i => { sim.q.splice(i, 1); if (i < sim.i) sim.i--; },
    play: () => { sim.playing = sim.q.length > 0; sim.last = performance.now(); }, pause: () => { step(); sim.playing = false; },
    next: () => { if (sim.i < sim.q.length - 1) { sim.i++; sim.pos = 0; emit('trans', String(sim.i)); } },
    prev: () => { if (sim.pos > 3000 || sim.i === 0) sim.pos = 0; else { sim.i--; sim.pos = 0; emit('trans', String(sim.i)); } },
    restart: () => { sim.pos = 0; },
    skip: i => { sim.i = i; sim.pos = 0; sim.playing = true; emit('trans', String(i)); },
    seek: ms => { sim.pos = ms; }, setSpeed: v => { sim.speed = v; }, setRepeat: m => { sim.rep = m; },
    setFade: () => {}, setPure: () => {},
    sleep: (m, end) => { sim.sleepEnd = !!end; sim.sleepAt = m && !end ? Date.now() + m * 60000 : 0; }, sleepAdd: m => { sim.sleepAt = (sim.sleepAt || Date.now()) + m * 60000; }, sleepCancel: () => { sim.sleepAt = 0; sim.sleepEnd = false; },
    eqInfo: () => ({ on: sim.eq.on, min: -1500, max: 1500, levels: sim.eq.levels, freqs: [60000, 230000, 910000, 3600000, 14000000], presets: ['Normal', 'Classical', 'Dance', 'Flat', 'Folk', 'Heavy Metal', 'Hip Hop', 'Jazz', 'Pop', 'Rock'], preset: sim.eq.preset }),
    eqEnable: b => { sim.eq.on = b; }, eqBand: (b, l) => { sim.eq.levels[b] = l; sim.eq.preset = -1; }, eqPreset: p => { sim.eq.preset = p; sim.eq.levels = [p * 100 - 300, p * 50, 0, -p * 30, p * 80]; }, eqRestore: () => {}
  };
})();
