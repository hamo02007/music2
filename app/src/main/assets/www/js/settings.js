/* Settings: appearance (live preview), bottom bar order, local-only mode, sound, library, backup. */
'use strict';
(function (M) {
  const { h, icon } = M;
  const D = M.data, P = M.P;

  /* ---------- theme application (instant, no restart) ---------- */
  const ACCENTS = { red: ['الأحمر الكلاسيكي', '#FA243C'], blue: ['الأزرق الهادي', '#2B6CB0'], green: ['الأخضر الدافئ', '#2D6A4F'], purple: ['البنفسجي الناعم', '#6D28D9'], gold: ['الذهبي', '#B45309'], mono: ['هادي بدون لون بارز', '#8E8E93'] };
  M.applyTheme = function () {
    const p = M.prefs, d = document.documentElement;
    let t = p.theme;
    if (t === 'system') t = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    d.setAttribute('data-theme', t);
    d.setAttribute('data-accent', p.accent);
    d.style.setProperty('--fs', p.fs);
    const bg = t === 'light' ? 0xFFFFFFFF : t === 'dark' ? 0xFF121214 : 0xFF000000;
    const acc = parseInt((ACCENTS[p.accent] || ACCENTS.red)[1].slice(1), 16) | 0xFF000000;
    if (M.isNative) try { M.native.setAppearance(t !== 'light', bg | 0, acc | 0); } catch (e) {}
    const meta = document.querySelector('meta[name=theme-color]') || document.head.appendChild(h('meta', { name: 'theme-color' }));
    meta.content = t === 'light' ? '#ffffff' : t === 'dark' ? '#121214' : '#000000';
  };
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (M.prefs.theme === 'system') M.applyTheme(); });
  M.on('pref:theme', M.applyTheme); M.on('pref:accent', M.applyTheme);
  M.on('pref:fs', () => { M.applyTheme(); M.refreshAll(); });

  const grp = (title, ...rows) => h('div.setgrp', null, title ? h('h4', null, title) : null, h('div.card', null, rows));
  const row = (ic, label, sub, right, fn) => h(fn ? 'button.setrow' : 'div.setrow', fn ? { on: { click: fn } } : null, ic ? icon(ic, 'lead') : null, h('span.l', null, label, sub ? h('small', null, sub) : null), right || (fn ? icon('chev', 't3') : null));

  M.settingsPage = () => () => M.page({
    title: 'الإعدادات', back: true,
    build(body) {
      body.append(grp('الشكل والترتيب',
        row('palette', 'المظهر والألوان', 'فاتح، داكن، أسود هادي للّيل، لون التطبيق وحجم الخط', null, () => M.push(appearancePage())),
        row('layout', 'ترتيب الشريط السفلي', 'المكتبة والبحث ثابتين دايماً', null, () => M.push(tabsPage())),
        row('wifioff', 'أغانيك فقط (بدون راديو أو نت)', 'يخفي الراديو ويوقف أي اتصال بالنت', M.sw(M.prefs.localOnly, v => { M.setPref('localOnly', v); if (v && P.isRadio()) P.stop(); M.toast(v ? 'دلوقتي التطبيق على أغانيك بس' : 'الراديو رجع مكانه'); }))));
      body.append(grp('الصوت والتشغيل',
        row('eq', 'طابع الصوت', presetName(), null, () => M.push(M.eqPage())),
        row('automix', 'دمج ناعم بين الأغاني', null, mixCtl()),
        row('volHi', 'خلّي صوت الأغاني متوازن', 'يقرّب الأغاني العالية من الهادية', M.sw(M.prefs.normalize, v => { M.setPref('normalize', v); M.E.setNormalize(v); })),
        row('sparkle', 'أنقى صوت', 'بيوقف الدمج والمعادل والسرعة عشان الصوت يطلع زي ما هو', M.sw(M.prefs.pure, v => { M.setPref('pure', v); P.applyEffects(); M.toast(v ? 'أنقى صوت شغّال — الدمج التلقائي اتقفل' : 'رجعت الإعدادات العادية'); })),
        row('moon', 'مؤقت النوم', P.sleepAt > Date.now() ? 'شغّال' : 'مع خفض تدريجي للصوت في الآخر', null, () => { if (!P.cur()) { M.toast('شغّل حاجة الأول'); return; } M.sleepSheet(); }),
        M.isNative ? row('battery', 'خلّي الصوت شغّال على طول', 'اسمح للتطبيق يشتغل في الخلفية من غير ما يتقفل', null, () => M.native.openBackgroundSettings()) : null));
      body.append(grp('أغانيك ومحطاتك',
        row('folder', 'المجلدات المضافة', foldersSummary(), null, () => M.push(foldersPage())),
        row('refresh', 'حدّث المكتبة دلوقتي', 'بيدوّر على الأغاني الجديدة بس', null, () => M.refreshLibrary(true)),
        row('clock', 'تجاهل المقاطع القصيرة جداً', 'يخفي الرسائل الصوتية والتسجيلات الأقل من 30 ثانية', M.sw(M.prefs.ignoreShort, v => { M.setPref('ignoreShort', v); M.rebuild(); })),
        M.prefs.localOnly ? null : row('radio', 'رجّع المحطات الجاهزة المخفية', hiddenCount() ? hiddenCount() + ' مخفية' : 'مفيش محطات مخفية', null, () => { let n = 0; D.stations.forEach(s => { if (s.preset && s.hidden) { s.hidden = false; n++; } }); M.save('stations'); M.emit('stations'); M.toast(n ? 'رجعت ' + n + ' محطة' : 'مفيش محطات مخفية'); })));
      body.append(grp('حفظ ترتيبك ونقله لجهاز تاني',
        row('upload', 'احفظ نسخة من قوائمك ومحطاتك', 'ملف واحد على جهازك من غير حساب أو سحابة', null, backup),
        row('download', 'رجّع نسخة محفوظة', null, null, restore)));
      body.append(h('p.small-note', { style: { textAlign: 'center', marginTop: '18px' } }, 'Musicy — كل حاجة بتتحفظ على جهازك بس'));
    }
  });
  const hiddenCount = () => D.stations.filter(s => s.preset && s.hidden).length;
  function presetName() { return (PRESETS.find(p => p[0] === M.prefs.eq.preset) || [0, 'ظبط يدوي'])[1]; }
  function foldersSummary() { const n = M.idx.folders.length; return n ? n + ' مجلد' : 'مفيش مجلدات لسه'; }
  function mixCtl() {
    const lab = h('b.num', { style: { minWidth: '44px', textAlign: 'center', fontSize: '14px' } }, M.prefs.automix ? M.prefs.mixSec + ' ث' : 'إيقاف');
    const r = M.range(0, 12, 1, M.prefs.automix ? M.prefs.mixSec : 0, v => { lab.textContent = v ? v + ' ث' : 'إيقاف'; }, v => { M.setPref('automix', v > 0); if (v) M.setPref('mixSec', v); P.applyMix(); });
    r.style.width = '120px'; r.disabled = M.prefs.pure;
    return h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, r, lab);
  }

  /* ---------- appearance with live preview ---------- */
  function appearancePage() {
    return () => M.page({
      title: 'المظهر والألوان', back: true,
      build(body, pg) {
        const prev = h('div.livepreview');
        const fake = { id: 'preview', title: 'اسم الأغنية', artist: 'اسم الفنان', album: 'الألبوم', dur: 215000, fav: true };
        const draw = () => {
          M.clear(prev);
          const r = h('div.row', null, M.cover({ key: 'p1', title: 'م', w: 48 }), h('div.tx', null, h('b.ell', null, 'سطر أغنية بالحجم المختار'), h('small', null, 'اسم الفنان • الألبوم')), h('div.tr', null, icon('starf', 'star'), h('span.more', null, icon('more'))));
          const lyr = h('div', { style: { padding: '6px var(--pad) 0', fontWeight: 700, fontSize: 'calc(22px*var(--fs))' } }, 'وسطر من الكلمات كده');
          const btn = h('div.btnrow', { style: { marginTop: '10px' } }, h('span.bigbtn.pri', null, icon('play'), 'تشغيل'));
          const mini = h('div.mini.glass', { style: { position: 'absolute' } }, h('div.slide', null, h('div.cv', null, M.cover({ key: 'p2', title: 'م', w: 42 })), h('div.meta', null, h('b', null, 'المشغّل المصغّر'), h('small', null, 'بيتغير معاك'))), h('span.mb', null, icon('pause')), h('span.mb', null, icon('next')));
          prev.append(r, lyr, btn, mini);
        };
        draw();
        body.append(prev);
        const opts4 = h('div.opts4');
        [['light', 'فاتح', '#fff'], ['dark', 'داكن', '#1c1c1e'], ['oled', 'أسود هادي للّيل', '#000'], ['system', 'زي الجهاز', 'linear-gradient(135deg,#fff 50%,#1c1c1e 50%)']].forEach(([k, l, c]) =>
          opts4.append(h('button' + (M.prefs.theme === k ? '.on' : ''), { on: { click: () => { M.setPref('theme', k); pg.refresh(); } } }, h('span.sw4', { style: { background: c } }), l)));
        body.append(grp('نمط الإضاءة', opts4));
        const dots = h('div.dots');
        Object.keys(ACCENTS).forEach(k => dots.append(h('button' + (M.prefs.accent === k ? '.on' : ''), { on: { click: () => { M.setPref('accent', k); pg.refresh(); } } }, h('i', { style: { background: k === 'mono' ? 'linear-gradient(135deg,#fff 50%,#000 50%)' : ACCENTS[k][1] } }), ACCENTS[k][0])));
        body.append(grp('لون التطبيق المفضّل', dots));
        const seg = h('div.seg', { style: { margin: '10px' } });
        [['art', 'تتلوّن من صورة الأغنية'], ['theme', 'تثبيت لون الثيم المختار']].forEach(([k, l]) => seg.append(h('button' + (M.prefs.npColor === k ? '.on' : ''), { on: { click: () => { M.setPref('npColor', k); pg.refresh(); } } }, l)));
        body.append(grp('ألوان شاشة التشغيل', seg));
        const fsSeg = h('div.seg', { style: { margin: '10px' } });
        [[1, 'عادي'], [1.12, 'مريح'], [1.26, 'كبير']].forEach(([v, l]) => fsSeg.append(h('button' + (M.prefs.fs === v ? '.on' : ''), { on: { click: () => { M.setPref('fs', v); } } }, l)));
        body.append(grp('حجم الخط', fsSeg));
      }
    });
  }

  /* ---------- bottom bar order ---------- */
  function tabsPage() {
    return () => M.page({
      title: 'ترتيب الشريط السفلي', back: true,
      subs: [['pref:tabs', pg => pg.refresh()]],
      build(body) {
        const all = ['home', 'new', 'radio', 'library', 'folders', 'favorites', 'playlists'];
        const order = M.prefs.tabs.concat(all.filter(k => !M.prefs.tabs.includes(k)));
        const box = h('div.card');
        order.forEach(k => {
          const on = M.prefs.tabs.includes(k), fixed = k === 'library';
          box.append(h('div.setrow', { 'data-k': k }, icon(M.TABDEF[k].icon, 'lead'), h('span.l', null, M.TABDEF[k].label, fixed ? h('small', null, 'ثابت دايماً') : k === 'radio' && M.prefs.localOnly ? h('small', null, 'مخفي طول ما «أغانيك فقط» شغّال') : null),
            fixed ? null : M.sw(on, v => {
              let t = M.prefs.tabs.slice();
              if (v) { if (t.length >= 4) { M.toast('أقصى حاجة 5 أزرار في الشريط (مع البحث)'); M.emit('pref:tabs'); return; } t.push(k); } else t = t.filter(x => x !== k);
              M.setPref('tabs', t);
            }), h('span.handle', { style: { width: '36px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--t3)', touchAction: 'none' } }, icon('lines'))));
        });
        body.append(h('div.setgrp', null, h('h4', null, 'اسحب للترتيب — البحث دايماً في فقاعته على الطرف'), box));
        M.sortable(box, { item: '.setrow', handle: '.handle', onMove: (a, b) => { const o = order.slice(); const [x] = o.splice(a, 1); o.splice(b, 0, x); M.setPref('tabs', o.filter(k => M.prefs.tabs.includes(k))); } });
        const bar = h('div.tabbar.glass', { style: { position: 'relative', inset: 'auto', margin: '18px var(--pad)', display: 'flex' } });
        M.visibleTabs().forEach((k, i) => bar.append(h('span.tab' + (i === 0 ? '.on' : ''), null, icon(M.TABDEF[k].icon), h('span', null, M.TABDEF[k].label))));
        body.append(h('div.setgrp', null, h('h4', null, 'معاينة'), h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, bar, h('span.searchbub.glass', { style: { position: 'relative', inset: 'auto', flex: 'none' } }, icon('search')))));
      }
    });
  }

  /* ---------- sound character (EQ) ---------- */
  const PRESETS = [['normal', 'عادي', [0, 0, 0, 0, 0]], ['calm', 'هادي ومريح', [2, 1, -1, -2, -3]], ['vocal', 'صوت المغني أوضح', [-2, -1, 3, 4, 1]], ['bass', 'إيقاع أقوى', [6, 4, 0, 0, 1]], ['phones', 'مناسب للسماعة', [3, 1, 0, 2, 3]], ['car', 'للسيارة', [4, 2, 0, 2, 4]]];
  M.eqPage = () => () => M.page({
    title: 'طابع الصوت', back: true,
    build(body, pg) {
      const g = h('div.opts4', { style: { gridTemplateColumns: 'repeat(3,1fr)' } });
      PRESETS.forEach(([k, l, gains]) => g.append(h('button' + (M.prefs.eq.preset === k ? '.on' : ''), { on: { click: () => { M.setPref('eq', Object.assign({}, M.prefs.eq, { preset: k, gains })); M.E.setEq(M.prefs.eq); pg.refresh(); } } }, icon('eq'), l)));
      body.append(grp(null, g));
      if (M.prefs.pure) body.append(h('p.small-note', null, 'المعادل متوقف طول ما «أنقى صوت» شغّال.'));
      if (!M.isNative) body.append(h('p.small-note', null, 'المعادل بيشتغل في تطبيق الموبايل.'));
      const labels = ['صوت عميق', 'دافي', 'وسط', 'واضح', 'صوت صافي'];
      const sliders = h('div', { style: { padding: '8px 16px' } });
      labels.forEach((l, i) => {
        const r = M.range(-10, 10, 1, M.prefs.eq.gains[i] || 0, null, v => { const gains = M.prefs.eq.gains.slice(); gains[i] = v; M.setPref('eq', Object.assign({}, M.prefs.eq, { preset: 'custom', gains })); M.E.setEq(M.prefs.eq); });
        sliders.append(h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', minHeight: '44px' } }, h('span', { style: { width: '84px', fontSize: '14px' } }, l), r));
      });
      const det = h('details', { style: { margin: '18px var(--pad) 0' } }, h('summary', { style: { fontWeight: 600, minHeight: '44px', display: 'flex', alignItems: 'center' } }, 'ظبط يدوي بسيط'), h('div.card', { style: { margin: '8px 0 0' } }, sliders,
        h('div.btnrow', { style: { padding: '0 0 12px' } }, h('button.bigbtn', { on: { click: () => { M.setPref('eq', Object.assign({}, M.prefs.eq, { preset: 'normal', gains: [0, 0, 0, 0, 0] })); M.E.setEq(M.prefs.eq); pg.refresh(); } } }, 'رجّعه عادي'))));
      body.append(det);
    }
  });

  /* ---------- folders ---------- */
  function foldersPage() {
    return () => M.page({
      title: 'المجلدات المضافة', back: true,
      subs: [['library', pg => pg.refresh()]],
      build(body) {
        body.append(h('div.btnrow', null, h('button.bigbtn.pri', { on: { click: () => M.addFolder() } }, icon('plus'), 'ضيف مجلد جديد'), h('button.bigbtn', { on: { click: () => M.refreshLibrary(true) } }, icon('refresh'), 'حدّث المكتبة دلوقتي')));
        const box = h('div.card', { style: { marginTop: '16px' } });
        M.idx.folders.forEach(f => box.append(row('folder', f.name, M.songs(f.tracks.length))));
        D.hiddenFolders.forEach(p => box.append(row('eyeoff', M.folderName(p.replace(/^saf:/, '')), 'مخفي', h('button.minibtn.ghost', { on: { click: () => { D.hiddenFolders = D.hiddenFolders.filter(x => x !== p); M.save('hiddenFolders'); M.rebuild(); } } }, 'إظهار'))));
        body.append(box);
      }
    });
  }

  /* ---------- backup / restore (local file, no account) ---------- */
  function backup() {
    const tracksMeta = {};
    for (const id in D.tracks) { const t = D.tracks[id]; if (t.fav || t.e || t.hidden || t.plays) tracksMeta[id] = { key: M.norm(M.tTitle(t)) + '|' + Math.round((t.dur || 0) / 1000), fav: !!t.fav, e: t.e || null, hidden: !!t.hidden, plays: t.plays || 0 }; }
    const keyOf = id => { const t = D.tracks[id]; return t ? M.norm(M.tTitle(t)) + '|' + Math.round((t.dur || 0) / 1000) : null; };
    const data = { app: 'musicy', v: 1, at: Date.now(), prefs: M.prefs, tracks: tracksMeta,
      playlists: D.playlists.map(p => Object.assign({}, p, { keys: p.items.map(keyOf).filter(Boolean) })),
      stations: D.stations.filter(s => s.user || s.fav || s.hidden || s.userName || s.userArt), pins: D.pins, lyrics: Object.keys(D.lyrics).map(id => ({ key: keyOf(id), text: D.lyrics[id] })).filter(x => x.key), smart: D.smart || JSON.parse(localStorage.getItem('musicy.smart') || '[]'), notes: D.artistNotes };
    const json = JSON.stringify(data);
    if (M.isNative) M.native.saveText('musicy-backup.json', json);
    else { const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: 'musicy-backup.json' }); a.click(); M.toast('اتحفظت النسخة'); }
  }
  M.on('native:saved', e => M.toast(e.ok ? 'اتحفظت النسخة على جهازك' : 'معرفناش نحفظ النسخة'));
  function restore() {
    M.pickText(text => {
      let d; try { d = JSON.parse(text); } catch (e) { d = null; }
      if (!d || d.app !== 'musicy') { M.toast('الملف ده مش نسخة من التطبيق'); return; }
      const byKey = {};
      for (const id in D.tracks) { const t = D.tracks[id]; byKey[M.norm(M.tTitle(t)) + '|' + Math.round((t.dur || 0) / 1000)] = id; }
      const match = k => { if (byKey[k]) return byKey[k]; const [n, s] = k.split('|'); for (const kk in byKey) { const [n2, s2] = kk.split('|'); if (n2 === n && Math.abs(+s2 - +s) <= 2) return byKey[kk]; } return null; };
      let linked = 0;
      for (const id in d.tracks || {}) { const m = d.tracks[id]; const tid = D.tracks[id] ? id : match(m.key); if (!tid) continue; const t = D.tracks[tid]; t.fav = m.fav; if (m.e) { t.e = m.e; M.touch(t); } t.hidden = m.hidden; t.plays = Math.max(t.plays || 0, m.plays || 0); linked++; }
      (d.playlists || []).forEach(p => { const items = (p.keys || []).map(match).filter(Boolean); const ex = D.playlists.find(x => x.id === p.id); const np = Object.assign({}, p, { items }); delete np.keys; if (ex) Object.assign(ex, np); else D.playlists.push(np); });
      (d.stations || []).forEach(s => { const ex = D.stations.find(x => x.id === s.id); if (ex) Object.assign(ex, s); else D.stations.push(s); });
      (d.lyrics || []).forEach(l => { const id = match(l.key); if (id) D.lyrics[id] = l.text; });
      if (d.pins) D.pins = d.pins; if (d.notes) D.artistNotes = d.notes;
      if (d.smart) { D.smart = d.smart; localStorage.setItem('musicy.smart', JSON.stringify(d.smart)); }
      if (d.prefs) { Object.keys(d.prefs).forEach(k => { if (!['firstScanDone', 'lastScan', 'bgPromptShown'].includes(k)) M.prefs[k] = d.prefs[k]; }); M.setPref('theme', M.prefs.theme); }
      ['tracks', 'playlists', 'stations', 'lyrics', 'pins', 'artistNotes'].forEach(k => M.save(k));
      M.applyTheme(); M.rebuild(); M.emit('playlists'); M.emit('stations'); M.emit('pins');
      M.toast('رجعت قوائمك ومحطاتك وإعداداتك');
    });
  }
})(window.M);
