/* Runs before first paint: restores theme so there is never a color flash. */
(function () {
  var d = document.documentElement, s = {};
  try { s = JSON.parse(localStorage.getItem('mz.settings') || '{}') || {}; } catch (e) {}
  var mode = s.theme || 'system', sysDark = true;
  try { sysDark = window.MB ? MB.sysDark() : matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) {}
  var t = mode === 'system' ? (sysDark ? 'dark' : 'light') : mode;
  d.setAttribute('data-theme', t);
  d.setAttribute('data-accent', s.accent || 'red');
  d.style.setProperty('--fs', s.fontScale || 1);
  var lite = s.effects === 'lite' ? true : s.effects === 'full' ? false :
    ((navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3);
  if (lite) d.setAttribute('data-lite', '');
  var ins = '24,24,0,0';
  try { if (window.MB) ins = MB.insets(); } catch (e) {}
  var p = ins.split(',');
  d.style.setProperty('--it', (+p[0] || 0) + 'px');
  d.style.setProperty('--ib', (+p[1] || 0) + 'px');
})();
