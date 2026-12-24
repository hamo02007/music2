'use strict';
/* ============ tiny helpers ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => Date.now();
const raf = f => requestAnimationFrame(f);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function hash(s) { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function hueOf(s) { return hash(s) % 360; }
function firstLetter(s) { s = String(s || '').trim().replace(/^(the|ال)\s*/i, ''); const m = s.match(/[\p{L}\p{N}]/u); return m ? m[0].toUpperCase() : '♪'; }

function fmt(ms) {
  if (!(ms >= 0)) ms = 0;
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function fmtLong(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return min <= 1 ? 'دقيقة' : min === 2 ? 'دقيقتين' : min <= 10 ? min + ' دقايق' : min + ' دقيقة';
  const h = Math.floor(min / 60), m = min % 60;
  const hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h + ' ساعات';
  return m ? hs + ' و' + (m <= 10 ? m + ' دقايق' : m + ' دقيقة') : hs;
}
/* Egyptian-friendly counters */
function nSongs(n) { return n === 0 ? 'مفيش أغاني' : n === 1 ? 'أغنية واحدة' : n === 2 ? 'أغنيتين' : n <= 10 ? n + ' أغاني' : n + ' أغنية'; }
function nAlbums(n) { return n === 1 ? 'ألبوم واحد' : n === 2 ? 'ألبومين' : n <= 10 ? n + ' ألبومات' : n + ' ألبوم'; }
function nStations(n) { return n === 1 ? 'محطة واحدة' : n === 2 ? 'محطتين' : n <= 10 ? n + ' محطات' : n + ' محطة'; }
function nMin(n) { return n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : n <= 10 ? n + ' دقايق' : n + ' دقيقة'; }

const COLL = new Intl.Collator('ar', { sensitivity: 'base', numeric: true });
const cmp = (a, b) => COLL.compare(a, b);
/* Arabic-aware normalization for instant search */
function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/* ============ event bus ============ */
const Bus = {
  m: new Map(),
  on(t, f) { if (!this.m.has(t)) this.m.set(t, new Set()); this.m.get(t).add(f); return () => this.m.get(t).delete(f); },
  emit(t, d) { const s = this.m.get(t); if (s) for (const f of [...s]) { try { f(d); } catch (e) { console.error(t, e); } } }
};

/* ============ local storage (the single source of truth on device) ============ */
const Store = {
  get(k, d) { try { const v = localStorage.getItem('mz.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mz.' + k, JSON.stringify(v)); } catch (e) { console.warn('store', k, e); } },
  del(k) { localStorage.removeItem('mz.' + k); },
  _t: {},
  later(k, getter, ms = 400) { clearTimeout(this._t[k]); this._t[k] = setTimeout(() => this.set(k, getter()), ms); }
};

const DEF_SETTINGS = {
  theme: 'system', accent: 'red', npColor: 'art', fontScale: 1, effects: 'auto',
  localOnly: false, tabs: ['home', 'new', 'radio', 'library'], fade: 0, autoMix: false, pure: false,
  autoScan: true, speed: 1, eq: null, showTr: false, showPr: false
};
const S = Object.assign({}, DEF_SETTINGS, Store.get('settings', {}));
function saveSettings() { Store.set('settings', S); }

/* ============ user-facing messages (no technical words ever) ============ */
const MSG = {
  scanning: 'بنرتّبلك أغانيك...',
  added: n => 'اتضافت ' + nSongs(n),
  addedLib: n => n === 1 ? 'تمت إضافة أغنية لمكتبتك' : n === 2 ? 'تمت إضافة أغنيتين لمكتبتك' : 'تمت إضافة ' + nSongs(n) + ' لمكتبتك',
  exists: 'الأغنية دي موجودة عندك بالفعل',
  stationDown: 'المحطة مش متاحة دلوقتي، جرّب محطة تانية أو حاول بعد شوية',
  offline: 'مفيش نت دلوقتي — تقدر تسمع أغانيك المحفوظة على الجهاز',
  testOk: 'شغالة تمام',
  testBad: 'الرابط ده مش شغال دلوقتي، اتأكد منه وجرّب تاني',
  moved: 'الأغنية دي اتنقلت من مكانها على الجهاز',
  sleep: m => 'الصوت هيقف لوحده بعد ' + nMin(m),
  sleepEnd: 'الصوت هيقف لوحده لما الأغنية دي تخلص',
  noPerm: 'محتاجين إذنك عشان نقدر نشوف أغانيك',
  connecting: 'بنوصّل للمحطة...'
};
