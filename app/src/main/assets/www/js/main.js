/* Boot: restore appearance & data instantly, show UI in < 1s, scan in the background. */
'use strict';
(function (M) {
  const D = M.data, P = M.P, N = M.native;
  M.lite = false;

  async function boot() {
    let info = {};
    if (N) { try { info = JSON.parse(N.info()); } catch (e) {} }
    const lowEnd = info.lowRam || (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || /[?&]lite\b/.test(location.search);
    if (lowEnd) { M.lite = true; document.documentElement.classList.add('lite'); }
    if (N) applyInsets(info);
    M.applyTheme();
    M.buildShell();
    await M.loadAll();
    await M.loadStations();
    M.rebuild();
    await new Promise(r => setTimeout(r, 100));
    M.showTab(M.visibleTabs()[0]);
    P.restore();
    M.renderMini();
    if (N) {
      try { JSON.parse(N.takeFavToggles()).forEach(id => M.setFav(id, !M.isFav(id), true)); } catch (e) {}
      startScan(info);
    }
    keyboard();
    dragDrop();
    setTimeout(() => { M.emit('library'); }, 300);
  }

  function applyInsets(e) {
    const s = document.documentElement.style;
    if (e.top != null) s.setProperty('--safe-t', e.top + 'px');
    if (e.bottom != null) s.setProperty('--safe-b', e.bottom + 'px');
    s.setProperty('--kb', (e.kb || 0) + 'px');
  }
  M.on('native:insets', applyInsets);

  /* ---------- library discovery ---------- */
  function startScan(info) {
    if (!info.perm) {
      // single friendly permission request
      setTimeout(() => {
        if (M.prefs.permAsked) { N.requestPermission(); return; }
        M.setPref('permAsked', true);
        M.sheet({ title: 'نجيب أغانيك؟', body: M.h('div', null, M.h('p', { style: { margin: '0 20px 14px', color: 'var(--t2)', lineHeight: 1.6 } }, 'محتاجين إذن واحد بس عشان نلاقي الأغاني اللي على جهازك ونرتّبهالك. كل حاجة بتفضل على جهازك.'),
          M.h('div.btnrow', null, M.h('button.bigbtn.pri', { on: { click: () => { M.closeSheet(); N.requestPermission(); } } }, 'تمام'), M.h('button.bigbtn', { on: { click: () => M.closeSheet() } }, 'مش دلوقتي'))) });
      }, 700);
      return;
    }
    M.refreshLibrary(false);
  }
  M.on('native:perm', e => { if (e.granted) M.refreshLibrary(false); });
  let manual = false;
  /** First run = full MediaStore read; later runs only ask for files changed since the last scan. */
  M.refreshLibrary = function (byUser) {
    if (!N) { if (byUser) M.toast('مكتبتك متحدثة'); return; }
    if (!N.hasPermission()) { N.requestPermission(); return; }
    manual = !!byUser;
    N.scanLibrary(M.prefs.firstScanDone ? M.prefs.lastScan : 0);
    N.scanVideos();
    if (D.trees.length) { const known = JSON.stringify(Object.values(D.tracks).filter(x => x.id.startsWith('saf:')).map(x => x.uri)); D.trees.forEach(t => N.rescanTree(t.uri, known)); }
  };
  M.on('native:library', e => {
    if (!e.ok) return;
    const before = M.idx.songs.length;
    const added = M.mergeMediaStore(e);
    const first = !M.prefs.firstScanDone;
    M.setPref('firstScanDone', true);
    M.setPref('lastScan', e.now || Math.floor(Date.now() / 1000));
    if (manual) M.toast(added ? (added === 1 ? 'اتضافت أغنية جديدة' : 'اتضافت ' + M.songs(added) + ' جديدة') : 'مكتبتك متحدثة');
    else if (first && added) M.toast('اتضافت ' + M.songs(added) + ' لمكتبتك');
    manual = false;
  });
  M.on('native:msChanged', () => { if (N && N.hasPermission()) N.scanLibrary(M.prefs.lastScan || 0); });
  M.on('native:videos', e => { D.videos = (e.items || []).filter(v => v.dur === 0 || v.dur > 30000); M.save('videos'); M.emit('videos'); });
  M.on('native:files', e => {
    M.scanProgress(false);
    if (e.tag === 'relocate' && M.relocate) {
      const old = D.tracks[M.relocate], it = (e.items || [])[0];
      if (old && it) { old.uri = it.uri; M.save('tracks'); M.toast('لقيناها! الأغنية رجعت مكانها'); }
      M.relocate = null; return;
    }
    const r = M.mergeFiles(e.items || []);
    M.toast(r.added ? (r.added === 1 ? 'تمت إضافة أغنية لمكتبتك' : 'تمت إضافة ' + M.songs(r.added) + ' لمكتبتك') : (r.dup ? ((e.items || []).length === 1 ? 'الأغنية دي موجودة عندك بالفعل' : 'الأغاني دي موجودة عندك بالفعل') : 'معرفناش نقرا الملفات دي'));
  });
  M.on('native:tree', e => {
    M.scanProgress(false);
    if (!D.trees.find(t => t.uri === e.tree)) { D.trees.push({ uri: e.tree, name: e.name }); M.save('trees'); }
    const r = M.mergeFiles(e.items || [], 'saf:' + (e.name || 'مجلد'));
    // remove files deleted from the watched folder
    if (e.all && e.ok) { const all = new Set(e.all); let gone = 0; const tag = 'saf:' + (e.name || 'مجلد'); for (const id in D.tracks) { const t = D.tracks[id]; if (id.startsWith('saf:') && t.folder && (t.folder === tag || t.folder.startsWith(tag + '/')) && !all.has(t.uri)) { delete D.tracks[id]; gone++; } } if (gone) { M.save('tracks'); M.rebuild(); } }
    if ((e.items || []).length || manual) M.toast(r.added ? 'تمت إضافة ' + M.songs(r.added) + ' لمكتبتك' : 'الأغاني دي موجودة عندك بالفعل');
  });
  let progToast = null;
  M.on('native:scanprog', e => { if (progToast) progToast(); progToast = M.toast('بنرتّبلك أغانيك... اتضافت ' + e.n + ' أغنية', null, 3000); });
  M.on('native:cancel', () => M.scanProgress(false));
  M.on('native:visible', e => { if (e.v) { M.offlineBanner(false); if (N) try { N.requestState(); } catch (x) {} } else P.persist(); });

  /* ---------- system back ---------- */
  window.App = {
    back() {
      if (M._video) { M._video(); return true; }
      if (M._dialog) { M._dialog(); return true; }
      if (M.closeSheet()) return true;
      if (M.npOpen()) { M.closeNowPlaying(); return true; }
      if (M.pop()) return true;
      const first = M.visibleTabs()[0];
      if (M.shell.tab !== first) { M.showTab(first); return true; }
      return false;
    }
  };
  window.addEventListener('popstate', () => {});

  /* ---------- desktop keyboard shortcuts ---------- */
  function keyboard() {
    document.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.key === ' ') { e.preventDefault(); P.toggle(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const fwd = e.key === 'ArrowRight';
        if (e.shiftKey || e.ctrlKey) fwd ? P.next() : P.prev(); else if (!P.isRadio()) P.seek(M.clamp(P.livePos() + (fwd ? 5000 : -5000), 0, P.dur || 0));
      } else if (e.key === '/' || e.key.toLowerCase() === 'f' || e.key === 'ب') { e.preventDefault(); M.showTab('search'); setTimeout(() => { const i = M.$('[data-tab=search] input'); i && i.focus(); }, 50); }
      else if (e.key === 'Escape') window.App.back();
    });
  }
  /* ---------- drag & drop (tablet / desktop / web) ---------- */
  function dragDrop() {
    let zone = null, n = 0;
    window.addEventListener('dragenter', e => { if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; n++; if (!zone) document.body.append(zone = M.h('div.dropzone.glass', null, 'سيب الأغاني هنا وهنضيفها لمكتبتك فوراً')); });
    window.addEventListener('dragleave', () => { if (--n <= 0 && zone) { zone.remove(); zone = null; n = 0; } });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => { e.preventDefault(); n = 0; if (zone) { zone.remove(); zone = null; } const files = [...(e.dataTransfer.files || [])].filter(f => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i.test(f.name)); if (files.length) M.addWebFiles(files); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.M);
