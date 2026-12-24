/* Musicy — shared helpers (no frameworks, ES2018). */
'use strict';
window.M = window.M || {};
(function (M) {
  const N = window.MusicyNative || null;
  M.native = N;
  M.isNative = !!N;

  /* ---------- tiny DOM helper ---------- */
  function h(tag, attrs, ...kids) {
    const parts = tag.split('.');
    const el = document.createElement(parts[0] || 'div');
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'on') { for (const e in v) el.addEventListener(e, v[e]); }
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'cls') el.className += (el.className ? ' ' : '') + v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  M.h = h;
  M.$ = (s, r) => (r || document).querySelector(s);
  M.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  M.clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---------- icons (original line set; direction icons get class "dir") ---------- */
  const P = {
    home: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    radio: '<path d="M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14M8 16a6 6 0 0 1 0-8M16 8a6 6 0 0 1 0 8"/><circle cx="12" cy="12" r="1.8"/>',
    library: '<path d="M4.5 4v16M9 4v16M13.5 5l4.5 15.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    play: '<path class="fl" d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z"/>',
    pause: '<rect class="fl" x="5.5" y="4" width="4.5" height="16" rx="1.4"/><rect class="fl" x="14" y="4" width="4.5" height="16" rx="1.4"/>',
    next: '<path class="fl" d="M3 6.6v10.8a.8.8 0 0 0 1.24.67L12 13v4.4a.8.8 0 0 0 1.24.67l8.2-5.4a.8.8 0 0 0 0-1.34l-8.2-5.4A.8.8 0 0 0 12 6.6V11L4.24 5.93A.8.8 0 0 0 3 6.6z"/>',
    prev: '<path class="fl" d="M21 6.6v10.8a.8.8 0 0 1-1.24.67L12 13v4.4a.8.8 0 0 1-1.24.67l-8.2-5.4a.8.8 0 0 1 0-1.34l8.2-5.4A.8.8 0 0 1 12 6.6V11l7.76-5.07A.8.8 0 0 1 21 6.6z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    more: '<circle class="fl" cx="5.5" cy="12" r="1.7"/><circle class="fl" cx="12" cy="12" r="1.7"/><circle class="fl" cx="18.5" cy="12" r="1.7"/>',
    star: '<path d="m12 3.6 2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z"/>',
    starf: '<path class="fl" d="m12 3.6 2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z"/>',
    shuffle: '<path d="M16 4h4v4M4 19 20 4M20 16v4h-4M14.5 14.5 20 20M4 5l5 5"/>',
    repeat: '<path d="m17 3 3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>',
    repeat1: '<path d="m17 3 3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/><path d="M11 10.5 12.4 9.6V14.6"/>',
    infinity: '<path d="M12 12c-1.8-2.4-3.6-3.6-5.4-3.6a3.6 3.6 0 0 0 0 7.2c1.8 0 3.6-1.2 5.4-3.6zm0 0c1.8 2.4 3.6 3.6 5.4 3.6a3.6 3.6 0 0 0 0-7.2c-1.8 0-3.6 1.2-5.4 3.6z"/>',
    automix: '<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
    lyrics: '<path d="M20 15.5a2 2 0 0 1-2 2H8l-4 3.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/><path d="M8.5 9h7M8.5 12.5h4.5"/>',
    output: '<path d="M6.3 17.2a8 8 0 1 1 11.4 0M9 14.6a4.3 4.3 0 1 1 6 0"/><path class="fl" d="m12 13.5 4 6.5H8z"/>',
    queue: '<path d="M9 6h11M9 12h11M9 18h11"/><circle class="fl" cx="4.5" cy="6" r="1.3"/><circle class="fl" cx="4.5" cy="12" r="1.3"/><circle class="fl" cx="4.5" cy="18" r="1.3"/>',
    chev: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
    back: '<path d="M15 5.5 8.5 12l6.5 6.5"/>',
    down: '<path d="m5.5 9 6.5 6.5L18.5 9"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    speed: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="m12 13 4-5"/><circle class="fl" cx="12" cy="13" r="1.6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    note: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    album: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    playlist: '<path d="M4 6h11M4 11h11M4 16h6"/><path d="M18 18.5V9l3-1"/><circle cx="16" cy="18.5" r="2"/>',
    video: '<rect x="3" y="5.5" width="13" height="13" rx="2.5"/><path d="m16 10 5-3v10l-5-3"/>',
    tag: '<path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1.5 1.5 0 0 1 0 2.1l-6 6a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.4"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    pin: '<path d="M9 3.5h6l-1 5 3 3.5H7l3-3.5zM12 12v8.5"/>',
    grip: '<circle class="fl" cx="9" cy="6" r="1.4"/><circle class="fl" cx="15" cy="6" r="1.4"/><circle class="fl" cx="9" cy="12" r="1.4"/><circle class="fl" cx="15" cy="12" r="1.4"/><circle class="fl" cx="9" cy="18" r="1.4"/><circle class="fl" cx="15" cy="18" r="1.4"/>',
    lines: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    share: '<path d="M12 3.5v12M7.5 8 12 3.5 16.5 8"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"/>',
    download: '<path d="M12 4v12M7.5 11.5 12 16l4.5-4.5M5 20h14"/>',
    volLo: '<path class="fl" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5"/>',
    volHi: '<path class="fl" d="M3 9.5h3.5L11 5.5v13l-4.5-4H3z"/><path d="M14.5 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10"/>',
    translate: '<path d="M4 5.5h8M8 4v1.5c0 4-2 7-4.5 8.5M5.5 9c1.2 2.8 3.4 4.6 6 5.5"/><path d="m12.5 20.5 4-9 4 9M14 17.5h5"/>',
    wifioff: '<path d="M2.5 8.5a15 15 0 0 1 5-2.7M21.5 8.5a15 15 0 0 0-9.5-3.6M5.5 12a10 10 0 0 1 3.4-1.9M18.5 12a10 10 0 0 0-2-1.3M9 15.5a4.5 4.5 0 0 1 6 0M3 3l18 18"/><circle class="fl" cx="12" cy="19" r="1.3"/>',
    sort: '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/>',
    abloop: '<path d="M3 17 6.5 7 10 17M4.4 13.5h4.2M14 7h3.5a2.5 2.5 0 0 1 0 5H14zM14 12h4a2.5 2.5 0 0 1 0 5h-4z"/>',
    eq: '<path d="M6 4v6M6 14v6M12 4v2M12 10v10M18 4v10M18 18v2"/><path d="M4 12h4M10 8h4M16 16h4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5"/>',
    paste: '<rect x="5.5" y="4.5" width="13" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 5.2A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-3 4M6.3 6.4C4.2 7.8 3 10 2.5 12c1 2.5 4.5 7 9.5 7a9.4 9.4 0 0 0 4.6-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5M4 13a8 8 0 0 0 14.5 4.5"/><path d="M4.5 3v4h4M19.5 21v-4h-4"/>',
    sparkle: '<path d="M12 3c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    upload: '<path d="M12 20V8M7.5 12.5 12 8l4.5 4.5M5 4h14"/>',
    heart: '<path class="fl" d="M12 20.5s-8-4.8-8-11A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5c0 6.2-8 11-8 11z"/>',
    layout: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M3.5 15.5h17"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-.9.8-1.5 1.7-1.5h2.2a3.8 3.8 0 0 0 3.8-3.8C20.5 6.7 16.7 3.5 12 3.5z"/><circle class="fl" cx="7.8" cy="11" r="1.2"/><circle class="fl" cx="10.5" cy="7.5" r="1.2"/><circle class="fl" cx="15" cy="7.8" r="1.2"/>',
    battery: '<rect x="3" y="7" width="16" height="10" rx="2.5"/><path d="M21 10.5v3M6.5 10.5v3M9.5 10.5v3"/>',
    nowifi: '<path d="M3 3l18 18"/>',
  };
  const DIR = { chev: 1, back: 1 };
  const ICACHE = {};
  M.icon = function (name, cls) {
    let base = ICACHE[name];
    if (!base) {
      base = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      base.setAttribute('viewBox', '0 0 24 24');
      base.setAttribute('aria-hidden', 'true');
      base.innerHTML = (P[name] || '').replace(/class="fl"/g, 'fill="currentColor" stroke="none"');
      ICACHE[name] = base;
    }
    const s = base.cloneNode(true);
    s.setAttribute('class', 'i' + (DIR[name] ? ' dir' : '') + (cls ? ' ' + cls : ''));
    return s;
  };

  /* ---------- Arabic-aware normalisation for search ---------- */
  M.norm = function (s) {
    if (!s) return '';
    return String(s).normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/(.)\1{2,}/g, '$1$1')
      .trim();
  };
  M.lev = function (a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  };

  /* ---------- Clean-UI filter: nothing technical ever reaches the screen ---------- */
  const EXT_RE = /\.(mp3|m4a|m4b|aac|flac|wav|ogg|oga|opus|wma|amr|mka|mp4|m4v|mkv|webm|3gp|alac|aiff?|lrc|txt|m3u8?|pls|json)$/i;
  M.cleanTitle = function (s) {
    if (!s) return '';
    let t = String(s).trim();
    t = t.replace(/^.*[\\/]/, '').replace(EXT_RE, '');
    t = t.replace(/[_]+/g, ' ').replace(/\s*[-–—~]{2,}\s*/g, ' - ');
    t = t.replace(/[\(\[\{][^\)\]\}]*(\.com|\.net|\.org|www\.|https?:|\.me|\.io)[^\)\]\}]*[\)\]\}]/gi, '');
    t = t.replace(/[\(\[\{]\s*\d{2,}\s*[\)\]\}]/g, '');
    t = t.replace(/^\s*\d{1,3}\s*[-.)_]\s+/, '');
    t = t.replace(/\s{2,}/g, ' ').trim();
    return M.safe(t);
  };
  M.safe = function (s) {
    if (s == null) return '';
    let t = String(s);
    t = t.replace(/\b(?:https?|ftp|rtsp|mms|icy|content|file):\/\/\S+/gi, '')
      .replace(/\bwww\.\S+/gi, '')
      .replace(/(?:\/storage|\/sdcard|\/data|\/mnt)\/\S*/gi, '')
      .replace(/\b[A-Z]:\\\S*/g, '')
      .replace(/\b(?:error|err|code|exception)\s*[:#-]?\s*-?\d+\b/gi, '')
      .replace(/\b\d{2,4}\s?kbps\b|\b\d{2,3}(?:\.\d)?\s?khz\b|\b\d{2}-?bit\b/gi, '');
    return t.replace(/\s{2,}/g, ' ').trim();
  };

  /* ---------- formatting ---------- */
  M.fmt = function (ms) {
    if (!(ms >= 0) || !isFinite(ms)) ms = 0;
    const s = Math.floor(ms / 1000), m = Math.floor(s / 60), hh = Math.floor(m / 60);
    const ss = String(s % 60).padStart(2, '0');
    return hh ? hh + ':' + String(m % 60).padStart(2, '0') + ':' + ss : m + ':' + ss;
  };
  M.plural = function (n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return n + ' ' + few;
    return n + ' ' + many;
  };
  M.songs = n => n === 0 ? 'مفيش أغاني' : M.plural(n, 'أغنية واحدة', 'أغنيتين', 'أغاني', 'أغنية');
  M.minutes = ms => {
    const m = Math.round(ms / 60000);
    if (m < 60) return M.plural(Math.max(1, m), 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة');
    const h = Math.round(m / 6) / 10;
    return h + ' ساعة';
  };
  M.debounce = (fn, ms) => { let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); }; };
  M.raf = fn => { let q = false; return function (...a) { if (q) return; q = true; requestAnimationFrame(() => { q = false; fn.apply(this, a); }); }; };
  M.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  M.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  M.rtl = () => document.documentElement.dir === 'rtl';
  M.haptic = (k) => { try { if (N) N.haptic(k || 0); else if (navigator.vibrate) navigator.vibrate(k ? 20 : 8); } catch (e) {} };
  M.shuffleArr = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---------- generated covers ---------- */
  function hash(s) { let x = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  M.hash = hash;
  M.toneFor = function (key) {
    const x = hash(key);
    const h1 = x % 360, h2 = (h1 + 28 + (x >> 9) % 50) % 360;
    return ['hsl(' + h1 + ',62%,56%)', 'hsl(' + h2 + ',68%,38%)', h1];
  };
  M.initial = function (s) {
    const t = M.cleanTitle(s || '').replace(/^(the|a)\s+/i, '').replace(/^(ال)(?=\S{2,})/, '');
    const m = t.match(/[\p{L}\p{N}]/u);
    return m ? m[0].toUpperCase() : '♪';
  };
  /** Cover element: tries real artwork, falls back to a warm gradient + initial. */
  M.cover = function (o) {
    const size = o.size || 160;
    const key = o.key || o.title || '';
    const [c1, c2] = M.toneFor(key);
    const el = h('div.cover' + (o.round ? '.round' : ''), { style: { background: 'linear-gradient(135deg,' + c1 + ',' + c2 + ')' } });
    if (o.cls) el.className += ' ' + o.cls;
    if (o.w) { el.style.width = o.w + 'px'; el.style.height = o.w + 'px'; }
    el.append(h('span.ini', { text: M.initial(o.title || key) }));
    const src = o.src;
    if (src && !M.badArt.has(src)) {
      const img = h('img', { alt: '', decoding: 'async', loading: o.eager ? 'eager' : 'lazy', draggable: false });
      img.onerror = () => { M.badArt.add(src); img.remove(); };
      img.src = src;
      el.append(img);
    }
    return el;
  };
  M.badArt = new Set();
  M.mosaic = function (srcs, key, title) {
    const el = M.cover({ key, title });
    const list = srcs.filter(Boolean).slice(0, 4);
    if (list.length >= 4) {
      const g = h('div.mosaic');
      list.forEach((s, i) => g.append(M.cover({ src: s.src, key: s.key, title: s.title })));
      el.append(g);
    } else if (list.length) {
      const img = M.cover({ src: list[0].src, key: list[0].key, title: list[0].title });
      img.style.position = 'absolute'; img.style.inset = '0'; img.style.borderRadius = '0';
      el.append(img);
    }
    return el;
  };
  M.eqbars = playing => h('span.eqbars' + (playing ? '' : '.paused'), null, h('i'), h('i'), h('i'), h('i'));

  /* ---------- transliteration (offline “pronunciation” helper) ---------- */
  const AR2LAT = { 'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'aa', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': "'", 'غ': 'gh', 'ف': 'f', 'ق': "'", 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ء': "'", 'ؤ': "'", 'ئ': "'", 'َ': 'a', 'ُ': 'u', 'ِ': 'i', '،': ',', '؟': '?' };
  const LAT2AR = [['sh', 'ش'], ['ch', 'تش'], ['th', 'ث'], ['kh', 'خ'], ['gh', 'غ'], ['ph', 'ف'], ['oo', 'و'], ['ee', 'ي'], ['ou', 'و'], ['a', 'ا'], ['b', 'ب'], ['c', 'ك'], ['d', 'د'], ['e', 'ي'], ['f', 'ف'], ['g', 'ج'], ['h', 'ه'], ['i', 'ي'], ['j', 'ج'], ['k', 'ك'], ['l', 'ل'], ['m', 'م'], ['n', 'ن'], ['o', 'و'], ['p', 'ب'], ['q', 'ك'], ['r', 'ر'], ['s', 'س'], ['t', 'ت'], ['u', 'و'], ['v', 'ف'], ['w', 'و'], ['x', 'كس'], ['y', 'ي'], ['z', 'ز']];
  M.translit = function (s) {
    if (!s) return '';
    if (/[\u0600-\u06FF]/.test(s)) {
      let out = '';
      for (const ch of s) out += AR2LAT[ch] != null ? AR2LAT[ch] : (/[\u064B-\u065F]/.test(ch) ? '' : ch);
      return out.replace(/\s+/g, ' ').replace(/(^|\s)a?l/g, '$1el');
    }
    let t = s.toLowerCase(), out = '';
    for (let i = 0; i < t.length;) {
      let hit = false;
      for (const [k, v] of LAT2AR) if (t.startsWith(k, i)) { out += v; i += k.length; hit = true; break; }
      if (!hit) { out += t[i]; i++; }
    }
    return out;
  };
})(window.M);
