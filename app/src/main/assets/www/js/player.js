'use strict';
/* Playback controller: keeps the queue, talks to the native player, saves the session continuously. */
const Player = {
  q: [], i: -1, orig: null,
  shuffle: false, repeat: 0, speed: S.speed || 1,
  playing: false, pos: 0, dur: 0, buffering: false, polledAt: 0, sleepLeft: 0,
  curKey: '', listened: 0, counted: false,

  ent(k, id) { return { k, id }; },
  resolve(e) { if (!e) return null; return e.k === 'r' ? Radio.byId(e.id) : Lib.byId.get(e.id); },
  cur() { return this.resolve(this.q[this.i]); },
  curEnt() { return this.q[this.i] || null; },
  isRadio() { const e = this.curEnt(); return !!e && e.k === 'r'; },

  toNative(e) {
    if (e.k === 'r') {
      const st = Radio.byId(e.id);
      return { id: 'r:' + e.id, u: (st && st._url) || (st && st.u) || '', t: st ? st.name : '', a: st ? (st.genre || 'راديو') : '', al: '', art: '' };
    }
    const s = Lib.byId.get(e.id);
    return s ? { id: 's:' + s.id, u: s.u, t: s.t, a: s.a, al: s.al, art: s.artUri || '' } : { id: 's:' + e.id, u: '', t: '', a: '', al: '', art: '' };
  },

  /* plays the tapped song right away; the rest of the list follows it without restarting from the top */
  playList(songs, index = 0, opts = {}) {
    if (!songs || !songs.length) return;
    let list = songs.map(s => this.ent('s', s.id));
    this.orig = null;
    if (opts.shuffle) {
      this.orig = list.slice();
      list = shuffleArr(list);
      if (opts.startWith != null) { const k = list.findIndex(e => e.id === songs[opts.startWith].id); if (k > 0) { const [x] = list.splice(k, 1); list.unshift(x); } }
      index = 0; this.shuffle = true;
    } else this.shuffle = false;
    this.q = list; this.i = clamp(index, 0, list.length - 1);
    N.setQueue(list.map(e => this.toNative(e)), this.i, 0, true);
    this.optimistic(true);
    if (opts.ctx) Stats.pushRecent(opts.ctx.k, opts.ctx.id);
    this.changed();
  },

  playStation(st, url) {
    st._url = url;
    const e = this.ent('r', st.id);
    this.q = [e]; this.i = 0; this.orig = null; this.shuffle = false;
    N.setQueue([this.toNative(e)], 0, 0, true);
    this.optimistic(true);
    Stats.pushRecent('station', st.id);
    this.changed();
  },

  optimistic(play) { this.cmdAt = performance.now(); this.playing = play; this.pos = 0; this.dur = 0; this.polledAt = performance.now(); this.emitTrack(); Bus.emit('play', play); },

  toggle() {
    if (!this.q.length) { if (Lib.songs.length) this.playList(Lib.songs, 0, { shuffle: true }); return; }
    this.cmdAt = performance.now();
    if (this.playing) { N.pause(); this.playing = false; }
    else { N.play(); this.playing = true; this.polledAt = performance.now(); }
    Bus.emit('play', this.playing);
    this.save();
  },
  next() {
    if (this.isRadio()) return Radio.adjacent(1);
    if (this.i < this.q.length - 1 || this.repeat === 2) N.next();
  },
  prev() {
    if (this.isRadio()) return Radio.adjacent(-1);
    if (this.livePos() > 3000 || this.i <= 0) { N.restart(); this.pos = 0; this.polledAt = performance.now(); Bus.emit('seek'); }
    else N.prev();
  },
  seek(ms) { this.cmdAt = performance.now(); N.seek(ms); this.pos = ms; this.polledAt = performance.now(); Bus.emit('seek'); this.save(); },
  skipTo(i) { if (i < 0 || i >= this.q.length) return; N.skip(i); this.i = i; this.optimistic(true); },

  playNext(songs) {
    if (!songs.length) return;
    if (!this.q.length || this.isRadio()) return this.playList(songs, 0);
    const ents = songs.map(s => this.ent('s', s.id));
    this.q.splice(this.i + 1, 0, ...ents);
    if (this.orig) this.orig.push(...ents);
    N.insert(this.i + 1, ents.map(e => this.toNative(e)));
    this.changed(); Toast.show(songs.length === 1 ? 'هتشتغل بعد الأغنية دي' : nSongs(songs.length) + ' هيشتغلوا بعد الأغنية دي');
  },
  addToQueue(songs) {
    if (!songs.length) return;
    if (!this.q.length || this.isRadio()) return this.playList(songs, 0);
    const ents = songs.map(s => this.ent('s', s.id));
    const at = this.q.length;
    this.q.push(...ents);
    if (this.orig) this.orig.push(...ents);
    N.insert(at, ents.map(e => this.toNative(e)));
    this.changed(); Toast.show('اتضافت لآخر قائمة الانتظار');
  },
  move(a, b) {
    if (a === b || a < 0 || b < 0 || a >= this.q.length || b >= this.q.length) return;
    const [x] = this.q.splice(a, 1); this.q.splice(b, 0, x);
    if (this.i === a) this.i = b; else if (a < this.i && b >= this.i) this.i--; else if (a > this.i && b <= this.i) this.i++;
    N.move(a, b); this.changed(false);
  },
  removeAt(k) {
    if (k === this.i || k < 0 || k >= this.q.length) return;
    this.q.splice(k, 1); if (k < this.i) this.i--;
    N.remove(k); this.changed(false);
  },

  toggleShuffle() {
    if (this.isRadio() || !this.q.length) return;
    const cur = this.q[this.i];
    if (!this.shuffle) {
      this.orig = this.q.slice();
      const rest = this.q.filter((_, k) => k !== this.i);
      const tail = shuffleArr(rest);
      this.q = this.q.slice(0, this.i + 1).concat(tail);
      N.setTail(this.i + 1, tail.map(e => this.toNative(e)));
      this.shuffle = true;
    } else {
      const base = this.orig || this.q;
      const at = base.findIndex(e => e.k === cur.k && e.id === cur.id);
      const tail = at >= 0 ? base.slice(at + 1) : [];
      this.q = this.q.slice(0, this.i + 1).concat(tail);
      N.setTail(this.i + 1, tail.map(e => this.toNative(e)));
      this.shuffle = false; this.orig = null;
    }
    this.changed(false);
  },
  cycleRepeat() { this.repeat = this.repeat === 0 ? 2 : this.repeat === 2 ? 1 : 0; N.setRepeat(this.repeat); this.changed(false); },
  setSpeed(v) { this.speed = clamp(Math.round(v * 20) / 20, 0.5, 2); S.speed = this.speed; saveSettings(); N.setSpeed(this.speed); Bus.emit('speed', this.speed); },

  applyMixing() {
    const on = S.autoMix && !S.pure;
    N.setFade(on ? 6000 : (S.pure ? 0 : S.fade || 0));
    N.setPure(!!S.pure);
  },

  livePos() {
    if (!this.playing || this.dur <= 0) return this.pos;
    return Math.min(this.dur, this.pos + (performance.now() - this.polledAt) * this.speed);
  },

  /* ---------- polling native state (cheap; nothing re-renders except what listens) ---------- */
  poll() {
    const st = N.state();
    if (!st || st.n == null) return;
    const t = performance.now();
    const prevPos = this.pos, prevPlaying = this.playing;
    const fresh = t - (this.cmdAt || 0) > 900;   // ignore a snapshot taken before our last command landed
    if (fresh && st.i >= 0 && st.i !== this.i && st.i < this.q.length && st.n === this.q.length) { this.i = st.i; this.emitTrack(); this.save(); }
    if (fresh) {
      this.pos = st.p || 0; this.dur = st.d > 0 ? st.d : (this.isRadio() ? -1 : this.dur);
      this.playing = !!st.pw && st.st !== 4 && st.st !== 1;
    }
    this.buffering = !!st.b;
    if (fresh) this.polledAt = t;
    this.sleepLeft = st.sl || 0;
    if (this.playing !== prevPlaying) Bus.emit('play', this.playing);
    /* listening stats */
    if (this.playing && !this.isRadio()) {
      const d = this.pos - prevPos;
      if (d > 0 && d < 2500 * this.speed) {
        this.listened += d; Stats.add(this.cur(), d);
        const s = this.cur();
        if (s && !this.counted && this.listened >= Math.min(30000, (s.d || 60000) / 2)) { this.counted = true; Lib.markPlayed(s.id); Stats.countPlay(s); }
      }
    }
    Bus.emit('tick');
    if (this.playing && t - (this._savedAt || 0) > 2000) this.save();
  },

  adoptNative() {
    const ids = N.queueIds();
    if (!ids.length) return;
    this.q = ids.map(x => ({ k: x.startsWith('r:') ? 'r' : 's', id: x.slice(2) }));
    const st = N.state();
    this.i = clamp(st.i || 0, 0, this.q.length - 1);
    this.emitTrack(); Bus.emit('queue');
  },

  emitTrack() {
    const e = this.curEnt(), key = e ? e.k + ':' + e.id : '';
    if (key !== this.curKey) { this.curKey = key; this.listened = 0; this.counted = false; }
    Bus.emit('track', this.cur());
  },
  changed(track = true) { if (track) this.emitTrack(); Bus.emit('queue'); this.save(); },

  save() {
    this._savedAt = performance.now();
    Store.set('session', {
      q: this.q.map(e => e.k + ':' + e.id), i: this.i, pos: Math.round(this.livePos()),
      shuffle: this.shuffle, repeat: this.repeat, orig: this.orig ? this.orig.map(e => e.k + ':' + e.id) : null
    });
  },

  restore() {
    N.setSpeed(this.speed);
    this.applyMixing();
    const ids = N.queueIds();
    const sess = Store.get('session', null);
    if (sess) { this.repeat = sess.repeat || 0; this.shuffle = !!sess.shuffle; N.setRepeat(this.repeat); }
    if (ids.length) { this.adoptNative(); if (sess && sess.orig) this.orig = sess.orig.map(parseEnt); this.poll(); return; }
    if (!sess || !sess.q || !sess.q.length) return;
    const ents = sess.q.map(parseEnt).filter(e => this.resolve(e));
    if (!ents.length) return;
    const curId = sess.q[sess.i];
    let i = ents.findIndex(e => e.k + ':' + e.id === curId); if (i < 0) i = 0;
    this.q = ents; this.i = i; this.orig = sess.orig ? sess.orig.map(parseEnt).filter(e => this.resolve(e)) : null;
    if (ents[i].k === 'r') { this.pos = 0; this.emitTrack(); return; }   // radio is resolved again when the user presses play
    this.pos = sess.pos || 0;
    N.setQueue(ents.map(e => this.toNative(e)), i, this.pos, false);
    this.emitTrack(); Bus.emit('queue');
  },

  onError(idx) {
    const e = this.q[idx];
    if (!e) return;
    if (e.k === 'r') return Radio.onError(e.id);
    const s = Lib.byId.get(e.id);
    Toast.show(MSG.moved, {
      ms: 9000, icon: 'note', actions: [
        { label: 'اختار مكانها الجديد', primary: true, fn: () => App.relocate(s) },
        { label: 'شيلها من القائمة', fn: () => { this.removeAtAny(idx); Lib.hide(e.id); } }
      ]
    });
    if (idx < this.q.length - 1) N.skip(idx + 1);
  },
  removeAtAny(k) {
    if (k < 0 || k >= this.q.length) return;
    this.q.splice(k, 1); if (k < this.i) this.i--; N.remove(k);
    if (this.i >= this.q.length) this.i = this.q.length - 1;
    this.changed();
  }
};
function parseEnt(x) { return { k: x[0] === 'r' ? 'r' : 's', id: x.slice(2) }; }
function shuffleArr(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

Bus.on('nb:trans', v => { const i = +v; if (i >= 0 && i < Player.q.length) { Player.i = i; Player.pos = 0; Player.polledAt = performance.now(); Player.emitTrack(); Player.save(); } });
Bus.on('nb:error', v => Player.onError(+v));
Bus.on('nb:sleepDone', () => { Player.playing = false; Player.sleepLeft = 0; Bus.emit('play', false); Bus.emit('sleep'); });
