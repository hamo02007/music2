/* Local-first storage: IndexedDB for data, localStorage for tiny prefs (read before first paint). */
'use strict';
(function (M) {
  /* ---------- event bus with isolated channels ---------- */
  const subs = {};
  M.on = (ch, fn) => { (subs[ch] = subs[ch] || []).push(fn); return () => { subs[ch] = subs[ch].filter(f => f !== fn); }; };
  M.emit = (ch, data) => { (subs[ch] || []).slice().forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); };

  /* ---------- prefs ---------- */
  const PREF_KEY = 'musicy.prefs';
  const DEF = {
    theme: 'system', accent: 'red', npColor: 'art', fs: 1,
    tabs: ['home', 'new', 'radio', 'library'], localOnly: false,
    automix: false, mixSec: 6, normalize: false, pure: false, speed: 1,
    eq: { preset: 'normal', gains: [0, 0, 0, 0, 0], vocal: 0 },
    ignoreShort: true, folderMode: 'flat', songSort: 'title',
    libSections: ['playlists', 'favorites', 'artists', 'albums', 'songs', 'folders', 'genres', 'composers', 'videos'],
    libHidden: [], bgPromptShown: false, firstScanDone: false, lastScan: 0, showTr: false, showPr: false, topMode: 'month'
  };
  let prefs;
  try { prefs = Object.assign({}, DEF, JSON.parse(localStorage.getItem(PREF_KEY) || '{}')); } catch (e) { prefs = Object.assign({}, DEF); }
  M.prefs = prefs;
  M.DEF = DEF;
  M.setPref = function (k, v) {
    prefs[k] = v;
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {}
    M.emit('pref', k);
    M.emit('pref:' + k, v);
  };

  /* ---------- IndexedDB key/value ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('musicy', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined);
      t.onerror = () => rej(t.error);
    }));
  }
  M.kvGet = (k) => tx('kv', 'readonly', s => s.get(k)).catch(() => undefined);
  M.kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k)).catch(e => console.warn('save', e));
  M.fileGet = (k) => tx('files', 'readonly', s => s.get(k)).catch(() => undefined);
  M.fileSet = (k, v) => tx('files', 'readwrite', s => s.put(v, k)).catch(() => {});
  M.fileDel = (k) => tx('files', 'readwrite', s => s.delete(k)).catch(() => {});

  /* ---------- persisted collections (debounced writes) ---------- */
  M.data = {
    tracks: {},        // id -> track
    playlists: [],     // {id,name,desc,art,items:[ids],folder,created}
    stations: [],      // radio stations (bundled + user)
    history: [],       // {id,t,ms,kind}
    pins: [],          // {type,key}
    recentCtx: [],     // {type,key,t}
    searches: [],      // recent search phrases / items
    lyrics: {},        // trackId -> lrc text
    trees: [],         // user-picked folders {uri,name}
    hiddenFolders: [], // folder paths hidden from the library
    artistNotes: {},   // artist -> text
    videos: [],
    session: null      // {list,orig,index,pos,shuffle,repeat,ctx}
  };
  const timers = {};
  M.save = function (key, delay) {
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => {
      let v = M.data[key];
      if (key === 'tracks') v = Object.values(v);
      M.kvSet(key, v);
    }, delay == null ? 600 : delay);
  };
  M.loadAll = async function () {
    const keys = Object.keys(M.data);
    const vals = await Promise.all(keys.map(k => M.kvGet(k)));
    keys.forEach((k, i) => {
      const v = vals[i];
      if (v === undefined || v === null) return;
      if (k === 'tracks') { const o = {}; for (const t of v) o[t.id] = t; M.data.tracks = o; }
      else M.data[k] = v;
    });
  };
})(window.M);
