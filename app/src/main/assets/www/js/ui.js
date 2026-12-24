'use strict';
/* =================== gestures helpers =================== */
function onLongPress(host, sel, fn, ms = 430) {
  let timer = 0, sx = 0, sy = 0, target = null, fired = false;
  host.addEventListener('pointerdown', e => {
    const t = e.target.closest(sel); if (!t || !host.contains(t) || e.button > 0) return;
    if (e.target.closest('.handle')) return;
    target = t; sx = e.clientX; sy = e.clientY; fired = false;
    clearTimeout(timer);
    timer = setTimeout(() => { fired = true; N.haptic(); fn(target, e); }, ms);
  }, { passive: true });
  const cancel = () => clearTimeout(timer);
  host.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) cancel(); }, { passive: true });
  host.addEventListener('pointerup', cancel, { passive: true });
  host.addEventListener('pointercancel', cancel, { passive: true });
  host.addEventListener('click', e => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
  host.addEventListener('contextmenu', e => e.preventDefault());
}

/* Drag & drop reordering for lists and grids. Starts from a handle, or by long-press when longPress=true. */
function sortable(container, opts) {
  const { itemSel, handleSel, longPress, onDrop, scroller } = opts;
  let drag = null, lpTimer = 0, pend = null;
  const items = () => $$(itemSel, container);

  function start(item, e) {
    const list = items();
    drag = { item, from: list.indexOf(item), px: e.clientX, py: e.clientY, ox: 0, oy: 0, id: e.pointerId };
    const r = item.getBoundingClientRect();
    drag.slotX = r.left; drag.slotY = r.top; drag.baseX = r.left; drag.baseY = r.top; drag.startPX = e.clientX; drag.startPY = e.clientY;
    item.classList.add('dragging');
    try { item.setPointerCapture(e.pointerId); } catch (_) {}
    N.haptic();
    autoScroll();
  }
  function move(e) {
    if (!drag) return;
    drag.px = e.clientX; drag.py = e.clientY;
    position();
    const list = items();
    let best = -1, bd = Infinity;
    list.forEach((it, k) => {
      const r = it === drag.item ? { left: drag.slotX, top: drag.slotY, width: it.offsetWidth, height: it.offsetHeight } : it.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const d = Math.hypot(cx - e.clientX, cy - e.clientY);
      if (d < bd) { bd = d; best = k; }
    });
    const curIdx = list.indexOf(drag.item);
    if (best >= 0 && best !== curIdx) {
      const before = new Map(list.map(it => [it, it.getBoundingClientRect()]));
      const ref = list[best];
      if (best > curIdx) ref.after(drag.item); else ref.before(drag.item);
      const r = drag.item.getBoundingClientRect();
      // keep under finger: compensate for the slot jump
      const t = drag.item.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
      const tx = t ? +t[1] : 0, ty = t ? +t[2] : 0;
      drag.slotX = r.left - tx; drag.slotY = r.top - ty;
      position();
      for (const it of items()) {
        if (it === drag.item) continue;
        const a = before.get(it), b = it.getBoundingClientRect();
        if (!a) continue;
        const dx = a.left - b.left, dy = a.top - b.top;
        if (!dx && !dy) continue;
        it.style.transition = 'none'; it.style.transform = `translate(${dx}px,${dy}px)`;
        raf(() => { it.style.transition = 'transform .22s cubic-bezier(.32,.72,0,1)'; it.style.transform = ''; });
      }
      N.haptic();
    }
  }
  function position() {
    const r = { x: drag.px - drag.startPX, y: drag.py - drag.startPY };
    drag.item.style.transform = `translate(${(drag.baseX + r.x - drag.slotX).toFixed(1)}px, ${(drag.baseY + r.y - drag.slotY).toFixed(1)}px)`;
  }
  function end() {
    if (!drag) return;
    const it = drag.item, from = drag.from, to = items().indexOf(it);
    it.style.transition = 'transform .25s cubic-bezier(.32,.72,0,1)'; it.style.transform = '';
    setTimeout(() => { it.style.transition = ''; it.classList.remove('dragging'); }, 260);
    drag = null;
    container._justDragged = true; setTimeout(() => { container._justDragged = false; }, 80);
    if (from !== to && to >= 0) onDrop(from, to);
  }
  function autoScroll() {
    if (!drag || !scroller) return;
    const r = scroller.getBoundingClientRect();
    let v = 0;
    if (drag.py < r.top + 70) v = -Math.ceil((r.top + 70 - drag.py) / 6);
    else if (drag.py > r.bottom - 110) v = Math.ceil((drag.py - (r.bottom - 110)) / 6);
    if (v) { scroller.scrollTop += v; drag.slotY -= v; position(); }
    raf(autoScroll);
  }
  container.addEventListener('pointerdown', e => {
    const item = e.target.closest(itemSel); if (!item || !container.contains(item)) return;
    const begin = () => start(item, e);
    if (handleSel && e.target.closest(handleSel)) { e.preventDefault(); begin(); return; }
    if (longPress && (!opts.enabled || opts.enabled())) {
      pend = { x: e.clientX, y: e.clientY };
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => { pend = null; begin(); if (opts.onStart) opts.onStart(); }, 380);
    }
  });
  container.addEventListener('pointermove', e => {
    if (pend && (Math.abs(e.clientX - pend.x) > 9 || Math.abs(e.clientY - pend.y) > 9)) { clearTimeout(lpTimer); pend = null; }
    move(e);
  });
  container.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  const up = () => { clearTimeout(lpTimer); pend = null; end(); };
  container.addEventListener('pointerup', up);
  container.addEventListener('pointercancel', up);
  container.addEventListener('click', e => { if (container._justDragged) { e.stopPropagation(); e.preventDefault(); } }, true);
  return { active: () => !!drag };
}

/* =================== virtual list (thousands of rows, constant cost) =================== */
function rowH() { return Math.round(64 + (S.fontScale - 1) * 64); }
class VList {
  constructor(scroller, host, o) {
    this.sc = scroller; this.host = host; this.o = o; this.items = o.items || [];
    this.h = rowH(); this.pool = []; this.map = new Map(); this.top = 0;
    host.classList.add('vlist');
    this.onScroll = () => { if (!this.ticking) { this.ticking = true; raf(() => { this.ticking = false; this.draw(); }); } };
    scroller.addEventListener('scroll', this.onScroll, { passive: true });
    this.ro = new ResizeObserver(() => { this.measure(); this.draw(); });
    this.ro.observe(scroller);
    this.set(this.items);
  }
  measure() {
    let t = 0, n = this.host;
    while (n && n !== this.sc) { t += n.offsetTop; n = n.offsetParent; }
    this.top = t;
  }
  set(items) {
    this.items = items; this.host.style.height = (items.length * this.h) + 'px';
    for (const e of this.pool) { e._i = -1; e._id = null; e.style.display = 'none'; }
    this.map.clear();
    this.measure(); this.draw(true);
  }
  draw() {
    const st = this.sc.scrollTop - this.top, vh = this.sc.clientHeight || 800;
    const first = Math.max(0, Math.floor(st / this.h) - 6), last = Math.min(this.items.length - 1, Math.ceil((st + vh) / this.h) + 6);
    for (const [i, e] of this.map) if (i < first || i > last) { this.map.delete(i); e._i = -1; e.style.display = 'none'; this.free = this.free || []; }
    const free = this.pool.filter(e => e._i === -1);
    for (let i = first; i <= last; i++) {
      if (this.map.has(i)) continue;
      let e = free.pop();
      if (!e) { e = el('div', 'row'); this.pool.push(e); this.host.appendChild(e); }
      e._i = i; e.dataset.i = i; e.style.display = '';
      e.style.transform = `translateY(${i * this.h}px)`;
      const it = this.items[i];
      if (e._id !== (this.o.key ? this.o.key(it) : it.id)) { this.o.render(e, it, i); e._id = this.o.key ? this.o.key(it) : it.id; }
      else if (this.o.update) this.o.update(e, it, i);
      this.map.set(i, e);
    }
  }
  refresh() { for (const e of this.pool) e._id = null; this.map.clear(); for (const e of this.pool) e._i = -1; this.draw(); }
  rows() { return [...this.map.values()]; }
  destroy() { this.sc.removeEventListener('scroll', this.onScroll); this.ro.disconnect(); }
}

/* =================== song row rendering =================== */
function songRowHTML(s, o = {}) {
  const lead = o.num != null ? `<div class="num-i num">${o.num}</div>` : Art.html(s.art, s.alb || s.t, 'sm');
  const sub = o.sub ? o.sub(s) : esc(s.ar) + (o.showAlbum && s.al ? ' · ' + esc(s.al) : '');
  return `${lead}<div class="rt"><div class="t" dir="auto">${esc(s.t)}</div><div class="s" dir="auto">${sub}</div></div>` +
    `<div class="eqbars"><i></i><i></i><i></i></div>` +
    (o.trail || `<button class="more" aria-label="خيارات">${ic('more')}</button>`);
}
function markCur(rowEl, id) { const c = Player.curEnt(); rowEl.classList.toggle('cur', !!c && c.k === 's' && c.id === id); }

/* A full song list (virtualized) with tap-to-play from the tapped song and long-press menu */
function songList(pg, host, songs, o = {}) {
  host.classList.add('rows');
  const v = new VList(pg.scroller, host, {
    items: songs,
    render: (e, s, i) => { e.className = 'row song'; e.innerHTML = songRowHTML(s, { num: o.numbers ? (s.tr || i + 1) : null, showAlbum: o.showAlbum }); markCur(e, s.id); },
    update: (e, s) => markCur(e, s.id)
  });
  host.addEventListener('click', e => {
    const r = e.target.closest('.row'); if (!r) return;
    const i = +r.dataset.i, s = v.items[i]; if (!s) return;
    if (e.target.closest('.more')) return Menus.song(s, o.menuCtx ? o.menuCtx(i) : null);
    Player.playList(v.items, i, { ctx: o.ctx });
  });
  onLongPress(host, '.row', r => { const s = v.items[+r.dataset.i]; if (s) Menus.song(s, o.menuCtx ? o.menuCtx(+r.dataset.i) : null); });
  const off = Bus.on('track', () => { for (const e of v.rows()) { const s = v.items[e._i]; if (s) markCur(e, s.id); } });
  const offp = Bus.on('play', p => host.classList.toggle('paused', !p));
  host.classList.toggle('paused', !Player.playing);
  pg.cleanup.push(() => { v.destroy(); off(); offp(); });
  return v;
}

/* =================== toasts =================== */
const Toast = {
  cur: null,
  show(text, o = {}) {
    if (this.cur) this.cur.close(true);
    const t = el('div', 'toast glass');
    t.innerHTML = `<div class="tt">${o.icon ? ic(o.icon) : ''}<span></span></div>` + (o.progress ? `<div class="prog ind"><i></i></div>` : '') + (o.actions ? `<div class="ta"></div>` : '');
    $('span', t).textContent = text;
    if (o.actions) for (const a of o.actions) {
      const b = el('button', a.primary ? 'primary' : ''); b.textContent = a.label;
      b.onclick = () => { h.close(); a.fn && a.fn(); };
      $('.ta', t).appendChild(b);
    }
    $('#toasts').appendChild(t);
    raf(() => raf(() => t.classList.add('on')));
    let timer = 0;
    const h = {
      el: t,
      update(s) { $('span', t).textContent = s; return h; },
      prog(p) { const pr = $('.prog', t); if (pr) { pr.classList.toggle('ind', p == null); $('i', pr).style.width = p == null ? '30%' : (p * 100) + '%'; } return h; },
      close(fast) { clearTimeout(timer); if (Toast.cur === h) Toast.cur = null; t.classList.remove('on'); setTimeout(() => t.remove(), fast ? 0 : 300); },
      later(ms) { clearTimeout(timer); timer = setTimeout(() => h.close(), ms); return h; }
    };
    this.cur = h;
    if (!o.sticky) h.later(o.ms || (o.actions ? 6000 : 2600));
    return h;
  }
};

/* =================== bottom sheets =================== */
const Sheet = {
  stack: [],
  open(o) {
    const layer = $('#layer');
    const scrim = el('div', 'scrim'), sh = el('div', 'sheet' + (o.full ? ' full' : ''));
    sh.setAttribute('role', 'dialog');
    sh.innerHTML = `<div class="grab"></div>` + (o.title != null || o.left || o.right ? `<div class="sh"><div class="l"></div><div class="st"></div><div class="r"></div></div>` : '') + `<div class="sb-body"></div>`;
    if (o.title != null) $('.st', sh).textContent = o.title;
    const mkBtn = (cfg, slot) => {
      const b = el('button', 'nb-btn'); b.textContent = cfg.label; if (cfg.bold) b.style.fontWeight = 700;
      b.onclick = () => cfg.fn(handle); $(slot, sh).appendChild(b); return b;
    };
    const body = $('.sb-body', sh);
    if (typeof o.body === 'string') body.innerHTML = o.body; else if (o.body) body.appendChild(o.body);
    layer.append(scrim, sh); layer.style.pointerEvents = 'auto';
    const handle = {
      el: sh, body, closed: false,
      close(v) {
        if (handle.closed) return; handle.closed = true;
        sh.classList.remove('on'); scrim.classList.remove('on');
        Sheet.stack = Sheet.stack.filter(x => x !== handle);
        setTimeout(() => { sh.remove(); scrim.remove(); if (!Sheet.stack.length) layer.style.pointerEvents = 'none'; }, 420);
        o.onClose && o.onClose(v);
      },
      btnL: o.left ? mkBtn(o.left, '.l') : null,
      btnR: o.right ? mkBtn(o.right, '.r') : null
    };
    scrim.onclick = () => handle.close();
    this.stack.push(handle);
    raf(() => raf(() => { sh.classList.add('on'); scrim.classList.add('on'); }));
    /* drag down to dismiss */
    let y0 = null, dy = 0;
    sh.addEventListener('pointerdown', e => {
      if (e.target.closest('input,textarea,.handle,input[type=range]')) return;
      const inBody = e.target.closest('.sb-body');
      if (inBody && inBody.scrollTop > 0) return;
      y0 = e.clientY; dy = 0;
    });
    sh.addEventListener('pointermove', e => {
      if (y0 == null) return;
      dy = e.clientY - y0;
      if (dy > 8) { sh.style.transition = 'none'; sh.style.transform = `translateY(${dy}px)`; }
    });
    const up = () => {
      if (y0 == null) return; y0 = null;
      sh.style.transition = ''; sh.style.transform = '';
      if (dy > 110) handle.close();
    };
    sh.addEventListener('pointerup', up); sh.addEventListener('pointercancel', up);
    return handle;
  },
  closeTop() { const h = this.stack[this.stack.length - 1]; if (h) { h.close(); return true; } return false; },

  menu(head, items) {
    const body = el('div');
    if (head) body.innerHTML = `<div class="menu-head">${head.art != null ? Art.html(head.art, head.name || head.title, 'sm', head.round) : ''}<div style="min-width:0;flex:1"><div class="t ell" dir="auto">${esc(head.title)}</div><div class="s ell" dir="auto">${esc(head.sub || '')}</div></div></div>`;
    let grp = el('div', 'menu');
    const groups = [grp];
    for (const it of items) {
      if (!it) { grp = el('div', 'menu'); groups.push(grp); continue; }
      const b = el('button', 'mi' + (it.danger ? ' danger' : ''));
      b.innerHTML = `${ic(it.icon || 'chev')}<span class="mi-x">${esc(it.label)}</span>`;
      b.onclick = () => { h.close(); setTimeout(() => it.fn(), 120); };
      grp.appendChild(b);
    }
    groups.filter(g => g.children.length).forEach(g => body.appendChild(g));
    const h = this.open({ body });
    return h;
  },

  prompt(o) {
    return new Promise(res => {
      const body = el('div');
      body.innerHTML = (o.label ? `<div class="field-l">${esc(o.label)}</div>` : '') +
        `<div class="field">${o.multiline ? '<textarea></textarea>' : '<input type="text" enterkeyhint="done">'}</div>` + (o.hint ? `<div class="hint">${esc(o.hint)}</div>` : '');
      const inp = $(o.multiline ? 'textarea' : 'input', body);
      inp.value = o.value || ''; inp.placeholder = o.placeholder || '';
      if (o.dir) inp.dir = o.dir; else inp.dir = 'auto';
      let done = false;
      const h = this.open({
        title: o.title, body, full: !!o.multiline,
        left: { label: 'إلغاء', fn: hh => hh.close() },
        right: { label: o.ok || 'حفظ', bold: true, fn: hh => { done = true; hh.close(inp.value.trim()); } },
        onClose: v => res(done ? v : null)
      });
      if (!o.multiline) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { done = true; h.close(inp.value.trim()); } });
      setTimeout(() => inp.focus(), 350);
    });
  },

  confirm(text, ok = 'تمام', danger = false) {
    return new Promise(res => {
      let v = false;
      const body = el('div');
      body.innerHTML = `<div class="hint" style="margin:4px 24px 16px;font-size:16px;color:var(--tx)">${esc(text)}</div><div class="menu"><button class="mi ${danger ? 'danger' : ''}" style="justify-content:center;font-weight:600">${esc(ok)}</button></div><div class="menu"><button class="mi" style="justify-content:center">إلغاء</button></div>`;
      const btns = $$('.mi', body);
      const h = this.open({ body, onClose: () => res(v) });
      btns[0].onclick = () => { v = true; h.close(); };
      btns[1].onclick = () => h.close();
    });
  }
};

/* =================== navigation shell =================== */
const TABS = {
  home: { label: 'الرئيسية', icon: 'home', page: 'home' },
  new: { label: 'جديد', icon: 'grid', page: 'browse' },
  radio: { label: 'الراديو', icon: 'radio', page: 'radio' },
  library: { label: 'المكتبة', icon: 'lib', page: 'library' },
  folders: { label: 'المجلدات', icon: 'folder', page: 'folders' },
  favorites: { label: 'المفضلة', icon: 'heart', page: 'favorites' },
  playlists: { label: 'القوائم', icon: 'list', page: 'playlists' },
  search: { label: 'البحث', icon: 'search', page: 'search' }
};
const Pages = {};

const App = {
  tab: null, stacks: {}, tabEls: {}, collapsed: false,

  visibleTabs() {
    let t = (S.tabs || DEF_SETTINGS.tabs).filter(k => TABS[k] && k !== 'search');
    if (S.localOnly) t = t.filter(k => k !== 'radio');
    if (!t.includes('library')) t.push('library');
    return t.slice(0, 5);
  },

  init() {
    this.buildBar();
    const first = this.visibleTabs()[0];
    this.select(Store.get('lastTab', first) in TABS && (this.visibleTabs().includes(Store.get('lastTab')) || Store.get('lastTab') === 'search') ? Store.get('lastTab') : first, true);
    $('#searchBubble').onclick = () => this.select('search');
    this.initMini();
    this.updateDockSpace();
    Bus.on('lib', () => this.refreshAll());
    window.addEventListener('resize', debounce(() => { this.placeLens(); this.updateDockSpace(); }, 120));
  },

  buildBar() {
    const tabs = this.visibleTabs();
    const bar = $('#tabbar');
    bar.innerHTML = '<div class="lens"></div>' + tabs.map(k => `<button class="tb" role="tab" data-tab="${k}" aria-label="${TABS[k].label}">${ic(TABS[k].icon, 'o')}${ic(TABS[k].icon + '-f', 'f')}<span class="lb">${TABS[k].label}</span></button>`).join('');
    const side = $('#side');
    side.innerHTML = `<div class="sb-h">Musicy</div>` + tabs.concat('search').map(k => `<button class="sb tap" data-tab="${k}">${ic(TABS[k].icon)}<span>${TABS[k].label}</span></button>`).join('');
    side.onclick = e => { const b = e.target.closest('.sb'); if (b) this.select(b.dataset.tab); };
    if (!bar._wired) { this.wireBar(bar); bar._wired = true; }
    this.markBar();
  },

  markBar() {
    $$('#tabbar .tb').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));
    $$('#side .sb').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));
    $('#searchBubble').classList.toggle('on', this.tab === 'search');
    this.placeLens();
  },

  placeLens(x) {
    const bar = $('#tabbar'), lens = $('.lens', bar); if (!lens) return;
    const btn = $(`.tb[data-tab="${this.tab}"]`, bar);
    const br = bar.getBoundingClientRect();
    if (x != null) {
      const w = (br.width - 8) / Math.max(1, $$('.tb', bar).length);
      const left = clamp(x - br.left - w / 2, 4, br.width - 4 - w);
      lens.style.width = w + 'px'; lens.style.transform = `translateX(${left - 4}px)`; lens.style.opacity = 1; lens.style.left = '4px';
      return;
    }
    if (!btn) { lens.style.opacity = 0; return; }
    const r = btn.getBoundingClientRect();
    lens.style.left = '4px'; lens.style.opacity = 1;
    lens.style.width = r.width + 'px';
    lens.style.transform = `translateX(${r.left - br.left - 4}px)`;
  },

  /* tap or slide across the floating bar; the glass lens follows the finger */
  wireBar(bar) {
    let st = null;
    const tabAt = x => { const bs = $$('.tb', bar); let best = null, bd = 1e9; for (const b of bs) { const r = b.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - x); if (d < bd) { bd = d; best = b; } } return best; };
    bar.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      st = { x: e.clientX, y: e.clientY, drag: false, id: e.pointerId };
      try { bar.setPointerCapture(e.pointerId); } catch (_) {}
    });
    bar.addEventListener('pointermove', e => {
      if (!st || this.collapsed) return;
      if (!st.drag && Math.abs(e.clientX - st.x) > 8) { st.drag = true; bar.classList.add('drag'); $('.lens', bar).classList.add('big'); }
      if (st.drag) {
        this.placeLens(e.clientX);
        const b = tabAt(e.clientX);
        if (b && b !== st.hover) { st.hover = b; N.haptic(); $$('.tb', bar).forEach(x => x.style.color = x === b ? 'var(--accent)' : ''); }
      }
    });
    const finish = e => {
      if (!st) return;
      const s = st; st = null;
      try { bar.releasePointerCapture(s.id); } catch (_) {}
      bar.classList.remove('drag'); $('.lens', bar).classList.remove('big');
      $$('.tb', bar).forEach(x => x.style.color = '');
      if (e.type === 'pointercancel' && !s.drag) { this.placeLens(); return; }
      if (this.collapsed) { this.setCollapsed(false); return; }
      const b = tabAt(e.clientX != null && e.type !== 'pointercancel' ? e.clientX : s.x);
      if (b) this.select(b.dataset.tab); else this.placeLens();
    };
    bar.addEventListener('pointerup', finish);
    bar.addEventListener('pointercancel', finish);
    bar.addEventListener('click', e => { if (e.detail === 0) { const b = e.target.closest('.tb'); if (b) this.select(b.dataset.tab); } });
  },

  tabEl(t) {
    if (!this.tabEls[t]) { const e = el('section', 'tab'); e.dataset.tab = t; $('#tabs').appendChild(e); this.tabEls[t] = e; this.stacks[t] = []; }
    return this.tabEls[t];
  },

  select(t, initial) {
    if (!TABS[t]) t = 'library';
    const host = this.tabEl(t);
    if (t === this.tab && !initial) {
      const st = this.stacks[t];
      if (st.length > 1) this.pop(t);
      else { const top = st[0]; if (top) top.scroller.scrollTo({ top: 0, behavior: 'smooth' }); this.setCollapsed(false); }
      return;
    }
    if (this.tab && this.tabEls[this.tab]) this.tabEls[this.tab].classList.remove('on');
    this.tab = t;
    host.classList.add('on');
    if (!this.stacks[t].length) this.push(t, TABS[t].page, {}, false);
    else { const top = this.top(); if (top && top.dirty) this.render(top); }
    Store.set('lastTab', t);
    this.setCollapsed(false);
    this.markBar();
    const top = this.top(); if (top && top.onShow) top.onShow();
  },

  top(t = this.tab) { const s = this.stacks[t]; return s && s[s.length - 1]; },

  makePage(name, params) {
    const pg = { name, params: params || {}, cleanup: [], actions: [], title: '', dirty: false };
    const e = el('section', 'page');
    e.innerHTML = `<header class="nb"><div class="nb-bg glass"></div><div class="nb-title"></div><div class="nb-sp"></div></header><div class="scroller"><div class="content"></div><div class="bottom-pad"></div></div>`;
    pg.el = e; pg.nb = $('.nb', e); pg.scroller = $('.scroller', e); pg.content = $('.content', e);
    (Pages[name] || Pages.missing)(pg);
    pg.life = pg.cleanup.splice(0);   // subscriptions that live as long as the page
    return pg;
  },

  render(pg) {
    for (const f of pg.cleanup.splice(0)) try { f(); } catch (_) {}
    const keep = pg.scroller.scrollTop;
    pg.content.innerHTML = '';
    if (pg.search) pg.content.style.paddingTop = '0';
    if (!pg.noLarge) { const h = el('h1', 'lt'); h.textContent = pg.title; pg.content.appendChild(h); }
    pg.body = el('div', 'pbody'); pg.content.appendChild(pg.body);
    pg.build(pg.body, pg);
    $('.nb-title', pg.el).textContent = pg.title;
    this.buildNav(pg);
    pg.dirty = false;
    pg.scroller.scrollTop = keep;
  },

  buildNav(pg) {
    const nb = pg.nb;
    $$('.nb-btn', nb).forEach(b => b.remove());
    const depth = this.stacks[pg.tab] ? this.stacks[pg.tab].indexOf(pg) : 0;
    if (depth > 0) {
      const b = el('button', 'nb-btn glass tap'); b.setAttribute('aria-label', 'رجوع');
      b.innerHTML = ic('back', 'flip'); b.onclick = () => this.pop(pg.tab);
      nb.insertBefore(b, $('.nb-sp', nb));
    }
    for (const a of pg.actions) {
      const b = el('button', 'nb-btn glass tap'); b.setAttribute('aria-label', a.label || '');
      b.innerHTML = a.text ? `<span style="font-size:15px;font-weight:600;padding:0 4px">${esc(a.text)}</span>` : ic(a.icon);
      if (a.text) { b.style.width = 'auto'; b.style.padding = '0 12px'; b.style.borderRadius = '22px'; }
      b.onclick = () => a.fn(b);
      nb.appendChild(b);
    }
  },

  wireScroll(pg) {
    let last = 0, solid = false, pend = false;
    pg.scroller.addEventListener('scroll', () => {
      if (pend) return; pend = true;
      raf(() => {
        pend = false;
        const y = pg.scroller.scrollTop;
        const s = y > (pg.noLarge ? 8 : 44);
        if (s !== solid) { solid = s; pg.nb.classList.toggle('solid', s); }
        const dy = y - last; last = y;
        if (y < 60) this.setCollapsed(false);
        else if (dy > 7) this.setCollapsed(true);
        else if (dy < -10) this.setCollapsed(false);
      });
    }, { passive: true });
  },

  push(t, name, params, animate = true) {
    const host = this.tabEl(t);
    const pg = this.makePage(name, params);
    pg.tab = t;
    const st = this.stacks[t];
    const prev = st[st.length - 1];
    st.push(pg);
    host.appendChild(pg.el);
    this.render(pg);
    this.wireScroll(pg);
    if (animate && prev) {
      pg.el.classList.add('enter');
      pg.el.getBoundingClientRect();
      pg.el.classList.add('anim'); prev.el.classList.add('anim');
      pg.el.classList.remove('enter'); prev.el.classList.add('under');
      setTimeout(() => { pg.el.classList.remove('anim'); prev.el.classList.remove('anim'); prev.el.classList.add('off'); }, 440);
    } else if (prev) { prev.el.classList.add('under', 'off'); }
    this.setCollapsed(false);
    return pg;
  },

  go(name, params) { const pg = this.push(this.tab, name, params, true); if (pg.onShow) pg.onShow(); return pg; },

  pop(t = this.tab) {
    const st = this.stacks[t];
    if (st.length < 2) return false;
    const pg = st.pop(), prev = st[st.length - 1];
    prev.el.classList.remove('off');
    if (prev.dirty) this.render(prev);
    prev.el.getBoundingClientRect();
    prev.el.classList.add('anim'); pg.el.classList.add('anim');
    prev.el.classList.remove('under'); pg.el.classList.add('enter');
    setTimeout(() => { for (const f of pg.cleanup.concat(pg.life || [])) try { f(); } catch (_) {} pg.el.remove(); prev.el.classList.remove('anim'); }, 440);
    this.buildNav(prev);
    if (prev.onShow) prev.onShow();
    this.setCollapsed(false);
    return true;
  },

  back() {
    if (Sheet.closeTop()) return true;
    if (NP.isOpen) { NP.close(); return true; }
    if (this.pop()) return true;
    const first = this.visibleTabs()[0];
    if (this.tab !== first) { this.select(first); return true; }
    return false;
  },

  refreshAll() {
    for (const t in this.stacks) for (const pg of this.stacks[t]) {
      if (pg.keepOnLib) continue;
      if (pg === this.top(t) && t === this.tab) this.render(pg); else pg.dirty = true;
    }
  },

  rebuildTabs() {
    const vis = this.visibleTabs();
    this.buildBar();
    if (this.tab !== 'search' && !vis.includes(this.tab)) this.select(vis[0]);
    else this.markBar();
  },

  setCollapsed(c) {
    if (window.innerWidth >= 900) c = false;
    if (c === this.collapsed) return;
    this.collapsed = c;
    $('#dock').classList.toggle('collapsed', c);
    setTimeout(() => this.placeLens(), 440);
  },

  updateDockSpace() {
    const miniOn = !$('#mini').classList.contains('hidden');
    $('#dock').classList.toggle('nomini', !miniOn);
    const ib = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ib')) || 0;
    const wide = window.innerWidth >= 900;
    const space = wide ? (miniOn ? 56 + 24 : 16) + ib : 62 + 10 + ib + 16 + (miniOn ? 56 + 8 : 0);
    document.documentElement.style.setProperty('--dock-space', space + 'px');
  },

  /* ---------- mini player ---------- */
  initMini() {
    const m = $('#mini');
    m.innerHTML = `<div class="m-art"></div><div class="mt"><div class="t ell" dir="auto"></div><div class="s ell" dir="auto"></div></div>
      <button class="mb pp" aria-label="تشغيل">${ic('play')}</button><button class="mb nx" aria-label="التالي">${ic('next')}</button>`;
    const upd = () => {
      const c = Player.cur();
      m.classList.toggle('hidden', !c);
      this.updateDockSpace();
      if (!c) return;
      const radio = Player.isRadio();
      const artKey = radio ? 'r' + c.id : c.art + '|' + c.id;
      if (m._art !== artKey) { m._art = artKey; $('.m-art', m).innerHTML = radio ? Radio.artHTML(c, '') : Art.html(c.art, c.alb || c.t); }
      $('.t', m).textContent = radio ? c.name : c.t;
      $('.s', m).innerHTML = radio ? `<span class="live-dot">●</span> بث مباشر` : esc(c.ar);
    };
    const updP = () => { $('.pp', m).innerHTML = ic(Player.playing ? 'pause' : 'play'); $('.pp', m).setAttribute('aria-label', Player.playing ? 'إيقاف مؤقت' : 'تشغيل'); };
    Bus.on('track', upd); Bus.on('play', updP); upd(); updP();
    $('.pp', m).onclick = e => { e.stopPropagation(); Player.toggle(); };
    $('.nx', m).onclick = e => { e.stopPropagation(); Player.next(); };
    /* swipe to change song, tap to open the full player */
    let sx = null, dx = 0, moved = false;
    m.addEventListener('pointerdown', e => { if (e.target.closest('.mb')) return; sx = e.clientX; dx = 0; moved = false; });
    m.addEventListener('pointermove', e => {
      if (sx == null) return; dx = e.clientX - sx;
      if (Math.abs(dx) > 10) { moved = true; const inner = $('.mt', m); inner.style.transition = 'none'; inner.style.transform = `translateX(${dx * .6}px)`; inner.style.opacity = 1 - Math.min(.7, Math.abs(dx) / 220); }
    });
    const up = e => {
      if (sx == null) return; sx = null;
      const inner = $('.mt', m); inner.style.transition = 'transform .3s var(--ease),opacity .3s'; inner.style.transform = ''; inner.style.opacity = '';
      if (moved && Math.abs(dx) > 70) { N.haptic(); (dx > 0) === (document.dir === 'rtl') ? Player.next() : Player.prev(); }
      else if (!moved && e.type === 'pointerup') NP.open();
    };
    m.addEventListener('pointerup', up); m.addEventListener('pointercancel', up);
  },

  relocate(song) {
    if (!song) return;
    App._relocating = song.id;
    N.pickFiles(false, 'relocate');
  }
};

/* =================== context menus =================== */
const Menus = {
  song(s, ctx) {
    const fav = Lib.isFav(s.id);
    const items = [
      { icon: 'next1', label: 'شغّلها بعد دي', fn: () => Player.playNext([s]) },
      { icon: 'queue', label: 'ضيفها لقائمة الانتظار', fn: () => Player.addToQueue([s]) },
      { icon: 'list', label: 'ضيفها لقائمة تشغيل', fn: () => Menus.addToPlaylist([s]) },
      null,
      { icon: fav ? 'heart-f' : 'heart', label: fav ? 'شيلها من المفضلة' : 'ضيفها للمفضلة', fn: () => { const on = Lib.toggleFav(s.id); Toast.show(on ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة', { icon: on ? 'heart-f' : 'heart' }); } },
      { icon: Pins.has('song', s.id) ? 'pin-f' : 'pin', label: Pins.has('song', s.id) ? 'شيل التثبيت' : 'ثبّتها في المكتبة', fn: () => { if (Pins.toggle('song', s.id)) Toast.show('اتثبّتت في أعلى المكتبة', { icon: 'pin-f' }); } },
      { icon: 'lyrics', label: Lyrics.get(s.id) ? 'عدّل الكلمات' : 'ضيف الكلمات', fn: () => NP.editLyrics(s) },
      null,
      { icon: 'album', label: 'روح للألبوم', fn: () => { NP.close(); App.go('album', { key: s.albKey }); } },
      { icon: 'person', label: 'روح للفنان', fn: () => { NP.close(); App.go('artist', { key: s.artKey }); } },
      null,
      { icon: 'bell', label: 'خليها نغمة الرنين', fn: () => Menus.ring(s, false) },
      { icon: 'clock', label: 'خليها صوت المنبه', fn: () => Menus.ring(s, true) }
    ];
    if (ctx && ctx.removeLabel) items.push(null, { icon: 'trash', label: ctx.removeLabel, danger: true, fn: ctx.remove });
    else items.push(null, { icon: 'trash', label: 'شيلها من المكتبة', danger: true, fn: async () => { if (await Sheet.confirm('هتختفي من مكتبتك بس، الملف نفسه مش هيتمسح من الجهاز.', 'شيلها', true)) Lib.hide(s.id); } });
    Sheet.menu({ art: s.art, name: s.alb || s.t, title: s.t, sub: s.ar }, items);
  },

  ring(s, alarm) {
    const r = alarm ? N.setAlarm(s.u) : N.setRingtone(s.u);
    if (r === 'ok') Toast.show(alarm ? 'بقت صوت المنبه' : 'بقت نغمة الرنين', { icon: 'bell' });
    else if (r === 'perm') Toast.show('اسمح للتطبيق يغيّر الإعدادات، وبعدين جرّب تاني', { ms: 4000 });
    else Toast.show('مش قادرين نعملها نغمة دلوقتي، جرّب أغنية تانية');
  },

  addToPlaylist(songs) {
    const body = el('div');
    const lists = Playlists.list.filter(p => p.type !== 'smart');
    body.innerHTML = `<div class="menu"><button class="mi nw">${ic('plus')}<span class="mi-x">قائمة جديدة</span></button></div>` +
      (lists.length ? `<div class="menu">${lists.map(p => `<button class="mi pl" data-id="${p.id}">${ic('list')}<span class="mi-x ell" dir="auto">${esc(p.name)}</span><span class="badge">${p.items.length}</span></button>`).join('')}</div>` : '');
    const h = Sheet.open({ title: 'ضيف لقائمة', body });
    const done = (p) => { const n = Playlists.add(p, songs.map(s => s.id)); Toast.show(n ? `اتضافت لـ «${p.name}»` : MSG.exists, { icon: 'list' }); };
    $('.nw', body).onclick = async () => { h.close(); const name = await Sheet.prompt({ title: 'قائمة جديدة', placeholder: 'اسم القائمة', ok: 'إنشاء' }); if (name) done(Playlists.create(name)); };
    $$('.pl', body).forEach(b => b.onclick = () => { h.close(); done(Playlists.get(b.dataset.id)); });
  },

  album(a) {
    Sheet.menu({ art: a.art, name: a.title, title: a.title, sub: a.artist }, [
      { icon: 'play', label: 'شغّل', fn: () => Player.playList(a.songs, 0, { ctx: { k: 'album', id: a.key } }) },
      { icon: 'shuffle', label: 'شغّل عشوائي', fn: () => Player.playList(a.songs, 0, { shuffle: true, ctx: { k: 'album', id: a.key } }) },
      { icon: 'next1', label: 'شغّله بعد دي', fn: () => Player.playNext(a.songs) },
      { icon: 'queue', label: 'ضيفه لقائمة الانتظار', fn: () => Player.addToQueue(a.songs) },
      { icon: 'list', label: 'ضيفه لقائمة تشغيل', fn: () => Menus.addToPlaylist(a.songs) },
      null,
      { icon: Pins.has('album', a.key) ? 'pin-f' : 'pin', label: Pins.has('album', a.key) ? 'شيل التثبيت' : 'ثبّته في المكتبة', fn: () => { if (Pins.toggle('album', a.key)) Toast.show('اتثبّت في أعلى المكتبة', { icon: 'pin-f' }); } },
      { icon: 'person', label: 'روح للفنان', fn: () => App.go('artist', { key: a.songs[0].artKey }) }
    ]);
  },

  artist(a) {
    Sheet.menu({ art: a.art, name: a.name, title: a.name, sub: nSongs(a.songs.length), round: true }, [
      { icon: 'shuffle', label: 'شغّل أغانيه عشوائي', fn: () => Player.playList(a.songs, 0, { shuffle: true, ctx: { k: 'artist', id: a.key } }) },
      { icon: 'queue', label: 'ضيف أغانيه لقائمة الانتظار', fn: () => Player.addToQueue(a.songs) },
      { icon: Pins.has('artist', a.key) ? 'pin-f' : 'pin', label: Pins.has('artist', a.key) ? 'شيل التثبيت' : 'ثبّته في المكتبة', fn: () => { if (Pins.toggle('artist', a.key)) Toast.show('اتثبّت في أعلى المكتبة', { icon: 'pin-f' }); } }
    ]);
  }
};
