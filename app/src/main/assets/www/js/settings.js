'use strict';
/* =================== theme application =================== */
const Theme = {
  ACCENTS: [
    { k: 'red', name: 'الأحمر الكلاسيكي', c: '#FA243C' }, { k: 'blue', name: 'الأزرق الهادي', c: '#2B6CB0' },
    { k: 'green', name: 'الأخضر الدافئ', c: '#2D6A4F' }, { k: 'purple', name: 'البنفسجي الناعم', c: '#6D28D9' },
    { k: 'gold', name: 'الذهبي', c: '#B45309' }, { k: 'mono', name: 'هادي بدون لون بارز', c: '#8E8E93' }
  ],
  sysDark: null,
  resolved() { const sd = this.sysDark != null ? this.sysDark : N.sysDark(); return S.theme === 'system' ? (sd ? 'dark' : 'light') : S.theme; },
  apply() {
    const d = document.documentElement, t = this.resolved();
    d.dataset.theme = t; d.dataset.accent = S.accent;
    d.style.setProperty('--fs', S.fontScale);
    d.style.setProperty('--row-h', rowH() + 'px');
    const lite = S.effects === 'lite' ? true : S.effects === 'full' ? false : ((navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3);
    d.toggleAttribute('data-lite', lite);
    const bg = { light: '#FFFFFF', dark: '#121214', oled: '#000000' }[t];
    N.saveUi(bg, t === 'light');
    const m = $('meta[name=color-scheme]'); if (m) m.content = t === 'light' ? 'light' : 'dark';
    Bus.emit('theme');
  }
};

/* =================== Settings =================== */
function sw(on) { return `<div class="sw${on ? ' on' : ''}"></div>`; }
function gi(o) {
  return `<div class="gi tap" data-a="${o.a}">${o.icon ? `<div class="gic" style="background:${o.bg || 'var(--accent)'}">${ic(o.icon)}</div>` : ''}<div class="gl">${esc(o.label)}</div>${o.value != null ? `<div class="gv">${esc(o.value)}</div>` : ''}${o.sw != null ? sw(o.sw) : ic('chev', 'chev flip')}</div>`;
}

Pages.settings = pg => {
  pg.title = 'الإعدادات';
  pg.build = body => {
    const themeName = { system: 'زي الجهاز', light: 'فاتح', dark: 'داكن', oled: 'أسود هادي للّيل' }[S.theme];
    const eff = { auto: 'تلقائي', full: 'كاملة', lite: 'خفيفة' }[S.effects];
    body.innerHTML =
      `<div class="g-h">الشكل</div><div class="group">` +
      gi({ a: 'look', icon: 'sparkle', label: 'المظهر والألوان', value: themeName, bg: '#5E5CE6' }) +
      gi({ a: 'tabs', icon: 'grid', label: 'ترتيب الشريط السفلي', bg: '#0A84FF' }) +
      gi({ a: 'effects', icon: 'sparkle', label: 'المؤثرات والحركة', value: eff, bg: '#FF9F0A' }) + `</div>` +
      `<div class="g-h">التشغيل</div><div class="group">` +
      gi({ a: 'automix', icon: 'automix', label: 'مزج تلقائي بين الأغاني', sw: S.autoMix && !S.pure, bg: '#FF375F' }) +
      gi({ a: 'pure', icon: 'note', label: 'الصوت الأصلي بدون أي معالجة', sw: !!S.pure, bg: '#30B0C7' }) +
      gi({ a: 'eq', icon: 'eq', label: 'معادل الصوت', bg: '#34C759' }) +
      gi({ a: 'speed', icon: 'speed', label: 'سرعة التشغيل', value: Player.speed + '×', bg: '#64D2FF' }) +
      gi({ a: 'sleep', icon: 'moon', label: 'مؤقت النوم', value: Player.sleepLeft ? 'شغّال' : '', bg: '#5856D6' }) + `</div>` +
      `<div class="g-f">«الصوت الأصلي» بيقفل المزج التلقائي والمعادل وتغيير السرعة عشان تسمع الأغنية زي ما هي بالظبط.</div>` +
      `<div class="g-h">المكتبة</div><div class="group">` +
      gi({ a: 'scan', icon: 'repeat', label: 'حدّث المكتبة دلوقتي', bg: '#FF9500' }) +
      gi({ a: 'autoscan', icon: 'folder', label: 'تابع أغاني الجهاز كل ما أفتح التطبيق', sw: S.autoScan !== false, bg: '#FFCC00' }) +
      gi({ a: 'files', icon: 'song', label: 'ضيف أغاني من ملفات', bg: '#FF2D55' }) +
      gi({ a: 'folder', icon: 'folder', label: 'ضيف مجلد كامل', bg: '#AF52DE' }) +
      (Lib.hidden.size ? gi({ a: 'unhide', icon: 'trash', label: 'رجّع الأغاني اللي شيلتها', value: String(Lib.hidden.size), bg: '#8E8E93' }) : '') + `</div>` +
      `<div class="g-h">الإنترنت</div><div class="group">` +
      gi({ a: 'local', icon: 'wifi-off', label: 'أغانيك بس (من غير نت خالص)', sw: !!S.localOnly, bg: '#8E8E93' }) +
      (Radio.all(true).some(s => s.hidden) ? gi({ a: 'unhideSt', icon: 'radio', label: 'رجّع المحطات المخفية', bg: '#FF3B30' }) : '') + `</div>` +
      `<div class="g-f">التطبيق مش بيستخدم النت غير لما تشغّل محطة راديو بنفسك. مفيش حساب، ومفيش أي بيانات بتخرج من جهازك.</div>` +
      `<div class="g-h">عن التطبيق</div><div class="group">${gi({ a: 'about', icon: 'note', label: 'Musicy', value: nSongs(Lib.songs.length), bg: 'var(--accent)' })}</div><div style="height:20px"></div>`;
    body.addEventListener('click', e => {
      const g = e.target.closest('[data-a]'); if (!g) return;
      const a = g.dataset.a, swEl = $('.sw', g);
      const flip = v => { if (swEl) swEl.classList.toggle('on', v); };
      if (a === 'look') App.go('appearance');
      else if (a === 'tabs') App.go('tabsetup');
      else if (a === 'effects') Sheet.menu({ title: 'المؤثرات والحركة', sub: 'لو الموبايل بطيء اختار «خفيفة»' }, [
        { icon: 'sparkle', label: 'تلقائي (حسب قوة الجهاز)', fn: () => { S.effects = 'auto'; Mesh.frozen = false; Store.set('meshFrozen', false); saveSettings(); Theme.apply(); App.render(pg); } },
        { icon: 'sparkle', label: 'كاملة', fn: () => { S.effects = 'full'; Mesh.frozen = false; Store.set('meshFrozen', false); saveSettings(); Theme.apply(); App.render(pg); } },
        { icon: 'sparkle', label: 'خفيفة (أسرع)', fn: () => { S.effects = 'lite'; saveSettings(); Theme.apply(); App.render(pg); } }
      ]);
      else if (a === 'automix') {
        if (S.pure) return Toast.show('اقفل «الصوت الأصلي» الأول عشان تشغّل المزج التلقائي');
        S.autoMix = !S.autoMix; saveSettings(); Player.applyMixing(); flip(S.autoMix);
      }
      else if (a === 'pure') {
        S.pure = !S.pure; saveSettings(); Player.applyMixing(); flip(S.pure);
        if (S.pure) { N.setSpeed(1); if (S.autoMix) Toast.show('المزج التلقائي اتقفل عشان الصوت الأصلي شغّال'); }
        else N.setSpeed(Player.speed);
        App.render(pg);
      }
      else if (a === 'eq') App.go('eq');
      else if (a === 'speed') Speed.open();
      else if (a === 'sleep') Sleep.open();
      else if (a === 'scan') Scan.run(true);
      else if (a === 'autoscan') { S.autoScan = S.autoScan === false; saveSettings(); flip(S.autoScan); }
      else if (a === 'files') N.pickFiles(true, 'files');
      else if (a === 'folder') N.pickFolder();
      else if (a === 'unhide') { Lib.hidden.clear(); Store.set('hidden', []); Lib.build(Store.get('lib', [])); Bus.emit('lib'); Toast.show('الأغاني رجعت لمكتبتك'); }
      else if (a === 'local') { S.localOnly = !S.localOnly; saveSettings(); flip(S.localOnly); if (S.localOnly && Player.isRadio()) N.pause(); App.rebuildTabs(); Toast.show(S.localOnly ? 'الراديو اتخفى، والتطبيق مش هيستخدم النت' : 'الراديو رجع'); }
      else if (a === 'unhideSt') { for (const st of Radio.all(true)) if (st.hidden) Radio.setState(st, 'hidden', false); Toast.show('المحطات رجعت'); App.render(pg); }
    });
  };
};

/* =================== Appearance with live preview =================== */
Pages.appearance = pg => {
  pg.title = 'المظهر والألوان';
  pg.build = body => {
    const modes = [['light', 'فاتح', '#fff', '#F2F2F7'], ['dark', 'داكن', '#121214', '#2C2C2E'], ['oled', 'أسود هادي للّيل', '#000', '#0E0E10'], ['system', 'زي الجهاز', 'linear-gradient(90deg,#fff 50%,#121214 50%)', '']];
    const s0 = Lib.songs[0];
    body.innerHTML = `<div class="preview">
        <div class="pv-row">${Art.html(s0 ? s0.art : '', s0 ? s0.alb : 'Musicy', 'sm')}<div style="flex:1;min-width:0"><div class="t ell">${esc(s0 ? s0.t : 'اسم الأغنية')}</div><div class="s ell">${esc(s0 ? s0.ar : 'اسم الفنان')}</div></div><button class="btn primary small" style="flex:none">${ic('play')}</button></div>
        <div class="pv-ly">سطر من كلمات الأغنية</div>
        <div class="pv-mini glass">${Art.html(s0 ? s0.art : '', s0 ? s0.alb : 'M', 'sm')}<div style="flex:1;font-weight:500;font-size:calc(15px*var(--fs))">المشغّل المصغّر</div>${ic('pause')}${ic('next')}</div>
      </div>
      <div class="g-h">نمط الإضاءة</div><div class="themes">${modes.map(([k, l, a, b]) => `<button class="th tap${S.theme === k ? ' on' : ''}" data-t="${k}"><div class="sw-t" style="background:${a}">${b ? `<div style="position:absolute;inset:auto 10% 12% 10%;height:22%;border-radius:8px;background:${b}"></div>` : ''}</div>${l}</button>`).join('')}</div>
      <div class="g-h">لون التطبيق المفضّل</div><div class="colors">${Theme.ACCENTS.map(a => `<button class="col tap${S.accent === a.k ? ' on' : ''}" data-c="${a.k}" style="--c:${a.c}"><div class="dot" style="background:${a.k === 'mono' ? 'linear-gradient(135deg,#fff,#000)' : a.c}">${ic('check')}</div>${a.name}</button>`).join('')}</div>
      <div class="g-h">ألوان شاشة التشغيل</div><div class="seg np-c"><button data-n="art" class="${S.npColor !== 'theme' ? 'on' : ''}">تتلوّن من صورة الأغنية</button><button data-n="theme" class="${S.npColor === 'theme' ? 'on' : ''}">تثبيت لون الثيم</button></div>
      <div class="g-h">حجم الخط</div><div class="seg fs-c">${[[1, 'عادي'], [1.12, 'مريح'], [1.26, 'كبير']].map(([v, l]) => `<button data-f="${v}" class="${S.fontScale === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div style="height:24px"></div>`;
    body.addEventListener('click', e => {
      const t = e.target.closest('[data-t]'), c = e.target.closest('[data-c]'), n = e.target.closest('[data-n]'), f = e.target.closest('[data-f]');
      if (t) { S.theme = t.dataset.t; $$('.th', body).forEach(x => x.classList.toggle('on', x === t)); }
      else if (c) { S.accent = c.dataset.c; $$('.col', body).forEach(x => x.classList.toggle('on', x === c)); }
      else if (n) { S.npColor = n.dataset.n; $$('.np-c button', body).forEach(x => x.classList.toggle('on', x === n)); if (NP.isOpen) NP.updTrack(); }
      else if (f) { S.fontScale = +f.dataset.f; $$('.fs-c button', body).forEach(x => x.classList.toggle('on', x === f)); }
      else return;
      N.haptic(); saveSettings(); Theme.apply();
      if (f) { App.placeLens(); for (const tb in App.stacks) for (const p of App.stacks[tb]) if (p !== pg) p.dirty = true; }
    });
  };
};

/* =================== Bottom bar customisation =================== */
Pages.tabsetup = pg => {
  pg.title = 'ترتيب الشريط السفلي';
  pg.build = body => {
    const fixed = ['library'];
    const all = ['home', 'new', 'radio', 'library', 'folders', 'favorites', 'playlists'];
    const order = S.tabs.filter(k => all.includes(k)).concat(all.filter(k => !S.tabs.includes(k)));
    body.innerHTML = `<div class="g-f" style="margin-bottom:10px">«المكتبة» وفقاعة البحث ثابتين دايمًا. تقدر تظهر لحد 5 تبويبات، واسحب من العلامة عشان ترتّبهم.</div>
      <div class="group tl">${order.map(k => `<div class="gi row-t" data-k="${k}" style="min-height:56px"><div class="gic" style="background:var(--accent)">${ic(TABS[k].icon)}</div><div class="gl">${TABS[k].label}${k === 'radio' && S.localOnly ? ' <span class="badge">(متخفي في وضع أغانيك بس)</span>' : ''}</div>${fixed.includes(k) ? '<span class="badge" style="padding:0 6px">ثابت</span>' : sw(S.tabs.includes(k))}<div class="handle">${ic('handle')}</div></div>`).join('')}</div>`;
    const list = $('.tl', body);
    const save = () => {
      const ks = $$('.row-t', list).map(r => r.dataset.k).filter(k => fixed.includes(k) || $('.sw.on', list.querySelector(`[data-k="${k}"]`)));
      S.tabs = ks; saveSettings(); App.rebuildTabs();
    };
    list.addEventListener('click', e => {
      const r = e.target.closest('.row-t'); if (!r || fixed.includes(r.dataset.k) || e.target.closest('.handle')) return;
      const s = $('.sw', r); const on = !s.classList.contains('on');
      if (on && $$('.sw.on', list).length + fixed.length >= 5) return Toast.show('ممكن يكون فيه 5 تبويبات بس في الشريط');
      s.classList.toggle('on', on); N.haptic(); save();
    });
    sortable(list, { itemSel: '.row-t', handleSel: '.handle', scroller: pg.scroller, onDrop: save });
  };
};

/* =================== Equalizer =================== */
Pages.eq = pg => {
  pg.title = 'معادل الصوت';
  const PRESET_AR = { 'normal': 'عادي', 'classical': 'كلاسيك', 'dance': 'رقص', 'flat': 'مستوي', 'folk': 'شعبي', 'heavy metal': 'ميتال', 'hip hop': 'هيب هوب', 'jazz': 'جاز', 'pop': 'بوب', 'rock': 'روك' };
  const bandName = (f, i, n) => { const hz = f / 1000; if (n === 5) return ['عميق', 'باص', 'وسط', 'صفا', 'لمعة'][i]; return hz < 150 ? 'عميق' : hz < 500 ? 'باص' : hz < 2000 ? 'وسط' : hz < 6000 ? 'صفا' : 'لمعة'; };
  pg.build = body => {
    const info = N.eqInfo();
    if (!info || !info.levels) { body.innerHTML = `<div class="empty">${ic('eq')}<div>المعادل هيظهر بعد ما تشغّل أي أغنية.</div></div>`; return; }
    const span = info.max - info.min;
    body.innerHTML = `<div class="group">${gi({ a: 'on', label: 'شغّل المعادل', sw: !!info.on })}</div>` +
      (S.pure ? `<div class="g-f">المعادل مش هيأثر طول ما «الصوت الأصلي» شغّال.</div>` : '') +
      `<div class="g-h">جاهز</div><div class="chips" style="flex-wrap:wrap">${info.presets.map((p, i) => `<button class="pill tap${info.preset === i ? ' on' : ''}" data-p="${i}">${esc(PRESET_AR[p.toLowerCase()] || p)}</button>`).join('')}</div>` +
      `<div class="g-h">بنفسك</div><div class="group" style="padding:8px 0">${info.levels.map((l, i) => `<div style="display:flex;align-items:center;gap:12px;padding:6px 16px"><div style="width:56px;font-size:14px;color:var(--tx2)">${bandName(info.freqs[i], i, info.levels.length)}</div><input type="range" min="${info.min}" max="${info.max}" step="50" value="${l}" data-b="${i}" style="--v:${((l - info.min) / span * 100)}%"></div>`).join('')}</div>`;
    const persist = () => { const i2 = N.eqInfo(); S.eq = { on: i2.on, levels: i2.levels, preset: i2.preset }; saveSettings(); };
    body.addEventListener('click', e => {
      const g = e.target.closest('[data-a=on]'); if (g) { const on = !$('.sw', g).classList.contains('on'); N.eqEnable(on); $('.sw', g).classList.toggle('on', on); setTimeout(persist, 150); return; }
      const p = e.target.closest('[data-p]'); if (p) { N.eqPreset(+p.dataset.p); N.eqEnable(true); setTimeout(() => { persist(); App.render(pg); }, 150); }
    });
    body.addEventListener('input', e => { const r = e.target.closest('[data-b]'); if (!r) return; r.style.setProperty('--v', ((r.value - info.min) / span * 100) + '%'); N.eqBand(+r.dataset.b, +r.value); $$('.pill', body).forEach(x => x.classList.remove('on')); });
    body.addEventListener('change', () => setTimeout(persist, 150));
  };
};
