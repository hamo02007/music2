'use strict';
/* =================== library scanning with friendly progress =================== */
const Scan = {
  busy: false, toast: null, quiet: false,
  run(loud) {
    if (this.busy) return;
    if (!N.hasPerm()) { this.pendingLoud = loud; N.askPerm(); return; }
    this.busy = true; this.quiet = !loud && Lib.songs.length > 0;
    if (!this.quiet) this.toast = Toast.show(MSG.scanning, { progress: true, sticky: true, icon: 'note' });
    N.scan();
  }
};
Bus.on('nb:scanp', n => { if (Scan.toast) Scan.toast.update(MSG.scanning + '  ' + MSG.added(+n)); });
Bus.on('nb:scan', status => {
  Scan.busy = false;
  if (status !== 'ok') { if (Scan.toast) Scan.toast.close(); return; }
  const list = N.scanResult();
  const added = Lib.mergeScan(list);
  if (Scan.toast) { Scan.toast.close(true); Scan.toast = null; }
  if (!Scan.quiet || added > 0) Toast.show(added > 0 ? MSG.addedLib(added) : (list.length ? 'مكتبتك متحدّثة' : 'ملقيناش أغاني على الجهاز'), { icon: 'note' });
});
Bus.on('nb:perm', v => { if (v === '1') Scan.run(Scan.pendingLoud !== false); else Toast.show(MSG.noPerm, { actions: [{ label: 'اسمح', primary: true, fn: () => N.askPerm() }] }); App.refreshAll(); });

/* files, folders and pictures chosen by the user */
Bus.on('nb:picked', p => {
  let o; try { o = JSON.parse(p); } catch (_) { return; }
  const items = o.items || [];
  if (o.tag === 'img-station') { if (items[0] && Radio._imgTarget) Radio._imgTarget(items[0]); return; }
  if (o.tag === 'img-cover') { const pl = Playlists.get(App._coverFor); if (pl && items[0]) { pl.cover = items[0]; Playlists.save(); Bus.emit('lib'); } return; }
  if (o.tag === 'relocate') {
    const id = App._relocating; App._relocating = null;
    if (id && items[0]) { Lib.relocate(id, items[0].u); Toast.show('تمام، الأغنية رجعت تشتغل', { icon: 'check' }); const k = Player.q.findIndex(e => e.k === 's' && e.id === id); if (k >= 0) N.replace(k, Player.toNative(Player.q[k]), k === Player.i); }
    return;
  }
  if (Scan.toast) { Scan.toast.close(); Scan.toast = null; }
  if (!items.length) { if (o.tag === 'folder') Toast.show('ملقيناش أغاني في المجلد ده'); return; }
  const r = Lib.addPicked(items);
  if (r.added) Toast.show(MSG.addedLib(r.added), { icon: 'note' });
  else if (r.dup) Toast.show(MSG.exists, { icon: 'note' });
});

/* =================== boot =================== */
function applyInsets(s) {
  const p = String(s || '').split(',');
  const d = document.documentElement;
  d.style.setProperty('--it', (+p[0] || 0) + 'px');
  d.style.setProperty('--ib', (+p[1] || 0) + 'px');
  if (window.App && App.updateDockSpace) App.updateDockSpace();
}
Bus.on('nb:insets', applyInsets);
Bus.on('nb:sysdark', v => { Theme.sysDark = v === '1'; if (S.theme === 'system') Theme.apply(); });
Bus.on('nb:vis', v => { App.visible = v === '1'; if (App.visible) { Player.poll(); if (S.autoScan !== false && Lib.songs.length && performance.now() - (Scan.last || 0) > 60000) { Scan.last = performance.now(); Scan.run(false); } } });
Bus.on('nb:ready', () => { Player.restore(); if (App.pendingResume) { App.pendingResume = false; Player.toggle(); } });
Bus.on('nb:resume', () => { if (N.ready()) { if (!Player.playing) Player.toggle(); } else App.pendingResume = true; });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { if (!N.real) { Theme.sysDark = e.matches; if (S.theme === 'system') Theme.apply(); } });

(function boot() {
  applyInsets(N.insets());
  Theme.apply();
  Lib.load();
  App.visible = true;
  App.init();
  if (S.eq) N.eqRestore(S.eq);
  if (N.ready()) Player.restore();
  if (S.speed) N.setSpeed(S.speed);
  /* poll the player twice a second; the UI interpolates in between */
  setInterval(() => { if (App.visible !== false) Player.poll(); }, 500);
  /* first launch or returning: keep the library in sync with the device */
  setTimeout(() => {
    if (!Store.get('scannedOnce', false)) Scan.run(true);
    else if (S.autoScan !== false) { Scan.last = performance.now(); Scan.run(false); }
  }, 600);
  window.addEventListener('online', () => Bus.emit('net', true));
  window.addEventListener('offline', () => Bus.emit('net', false));
})();
