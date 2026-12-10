const I = {
  phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', brain:'<path d="M12 3a4 4 0 0 0-4 4 4 4 0 0 0-3 6 4 4 0 0 0 4 6h3zM12 3a4 4 0 0 1 4 4 4 4 0 0 1 3 6 4 4 0 0 1-4 6h-3z"/>',
  chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>', folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  qr:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 20h2"/>', gear:'<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
  layout:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', missed:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2zM15 3l5 5M20 3l-5 5"/>',
  printer:'<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z"/>', trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', alert:'<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>',
  spark:'<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>', star:'<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>', award:'<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
};
const ic = k => `<svg viewBox="0 0 24 24">${I[k] || I.layout}</svg>`;
const PHONE = [['scrDial','اتصال','phone'],['scrLog','السجل','clock'],['scrTargets','التارجت','target'],['scrStats','إنجازي','chart'],['scrPerf','أدائي','brain'],['scrChats','واتساب','chat'],['scrFiles','الملفات','folder'],['scrQR','QR','qr'],['scrSettings','الإعدادات','gear']];
const DICON = {dash:'layout',log:'list',cb:'missed',wai:'chat',report:'printer',goals:'trophy',tg:'target',appt:'cal',cf:'alert',ai:'spark',eval:'star',ins:'compass',train:'award',set:'gear'};
const clean = s => (s || '').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D]/gu, '').replace(/[▾▴]/g, '').trim();
let ph = { screen: 'scrDial', badges: {}, waHidden: true }, ds = { groups: [], locked: true }, section = 'phone', dashSeen = false;
const $ = id => document.getElementById(id);
const SCR2NAV = { scrIncoming: 'scrDial', scrCall: 'scrDial', scrNote: 'scrDial', scrInbox: 'scrDial', scrTodo: 'scrDial', scrEng: 'scrChats', scrChat: 'scrChats' };

function render() {
  const cur = SCR2NAV[ph.screen] || ph.screen;
  let h = `<div class="sec"><span>التليفون</span></div>`;
  PHONE.forEach(([id, lb, k]) => {
    if (id === 'scrChats' && ph.waHidden) return;
    const b = ph.badges[id] || '';
    h += `<button class="item ${section === 'phone' && cur === id ? 'act' : ''}" data-v="phone" data-id="${id}" title="${lb}">${ic(k)}<span class="lb">${lb}</span><i class="bdg">${b}</i></button>`;
  });
  h += `<div class="sec"><span>لوحة التحكم</span>${ds.locked ? ic('lock').replace('<svg', '<svg style="width:13px;height:13px"') : ''}</div>`;
  if (!ds.groups.length) h += `<button class="item ${section === 'dash' ? 'act' : ''}" data-v="dash" data-id="dash">${ic('layout')}<span class="lb">لوحة التحكم</span></button>`;
  ds.groups.forEach(g => {
    if (g.label) h += `<div class="sec"><span>${clean(g.label)}</span></div>`;
    g.items.forEach(it => { const lb = clean(it.label); h += `<button class="item ${section === 'dash' && ds.page === it.p ? 'act' : ''}" data-v="dash" data-id="${it.p}" title="${lb}">${ic(DICON[it.p])}<span class="lb">${lb}</span><i class="bdg">${it.count || ''}</i></button>`; });
  });
  $('nav').innerHTML = h;
  // العنوان
  let t = 'اتصال', c = '';
  if (section === 'phone') { const x = PHONE.find(p => p[0] === cur); t = x ? x[1] : 'التليفون'; c = 'التليفون'; }
  else { let f = null; ds.groups.forEach(g => g.items.forEach(it => { if (it.p === ds.page) f = [g, it]; })); t = f ? clean(f[1].label) : 'لوحة التحكم'; c = f && f[0].label ? clean(f[0].label) : 'لوحة التحكم'; }
  $('title').textContent = t; $('crumb').textContent = c;
  // حالة التليفون
  document.querySelector('#conn .dot').classList.toggle('off', !ph.reg); const _e = (ph.ext || '').trim(), _m = _e.match(/\d{2,}/); $('connExt').textContent = (_e && _e !== '—') ? (/^تحويلة|^كود/.test(_e) && _m ? 'تحويلة ' + _m[0] : _e) : 'غير مسجّل'; $('connSt').textContent = ph.st || (ph.reg ? 'متصل بالسنترال' : 'غير متصل');
  try { const rc = $('regChip'); rc.classList.toggle('off', !ph.reg); $('regTxt').textContent = ph.reg ? 'متصل بالسنترال' : 'مش متصل بالسنترال'; } catch (e) {}
  document.body.dataset.inCall = ph.inCall ? '1' : '0';
  applyCallMini();
  const cc = $('callChip'); cc.hidden = !(ph.inCall && section !== 'phone'); cc.classList.toggle('ring', !!ph.ringing);
  $('callTxt').textContent = ph.ringing ? 'مكالمة واردة ' + (ph.callNum || '') : 'في مكالمة ' + (ph.callNum || '') + ' ' + (/^\d\d:\d\d/.test(ph.callState) ? ph.callState : '');
  const wc = $('waitChip'); wc.hidden = !ph.waiting; $('waitTxt').textContent = 'مكالمة تانية بترن: ' + (ph.waitNum || '');
  // الداشبورد
  const dv = section === 'dash' && !ds.locked; $('liveChip').hidden = !dv || !ds.live; $('liveTxt').textContent = 'مباشر · ' + (ds.live || '');
  $('healthChip').hidden = !dv || !ds.health; $('healthChip').textContent = clean(ds.health);
  $('usr').hidden = ds.locked || section !== 'dash'; $('usrWho').textContent = clean(ds.who);
  if (section === 'dash' || ph.screen) $('splash').style.display = 'none';
}
$('nav').addEventListener('click', e => { const b = e.target.closest('.item'); if (!b) return; section = b.dataset.v; nqShell.nav(b.dataset.v, b.dataset.id); render(); });
$('callChip').onclick = () => { section = 'phone'; nqShell.nav('phone', 'scrDial'); render(); };
$('waitChip').onclick = () => { section = 'phone'; nqShell.section('phone'); render(); };
$('healthChip').onclick = () => nqShell.click('dash', '#hlPill');
const SIZE_NAMES = { compact: 'مدمج 1024×640', small: 'صغير 1180×720', large: 'كبير 1440×880' };
$('sizeBtn').onclick = () => nqShell.size('toggle');
try { nqShell.onSize(k => { document.body.dataset.size = k; $('sizeBtn').title = 'حجم الشاشة: ' + (SIZE_NAMES[k] || k) + ' — دوس للتبديل'; }); } catch (e) {}
$('zoomBtn').onclick = () => nqShell.zoom('toggle');
try { nqShell.onZoom(z => { $('zoomTxt').textContent = Math.round(z * 100) + '%'; $('zoomBtn').title = 'زوم المحتوى: ' + Math.round(z * 100) + '% — دوس للتبديل (Ctrl + / Ctrl - / Ctrl 0)'; }); } catch (e) {}
/* الشكل 1: كثافة العرض مريح / مدمج — زرار + Ctrl+Shift+D، وبتتحفظ مع كل تشغيل */
$('densityBtn').onclick = () => nqShell.density('toggle');
try { nqShell.onDensity(d => { document.body.dataset.density = d; $('densityTxt').textContent = d === 'compact' ? 'مدمج' : 'مريح'; $('densityBtn').title = 'كثافة العرض: ' + (d === 'compact' ? 'مدمج' : 'مريح') + ' — دوس للتبديل (Ctrl+Shift+D)'; }); } catch (e) {}
/* الشكل 1 (v2.6.1): القايمة تنكمش لأيقونات لوحدها تحت 1100 بكسل، وترجع لوحدها لما الشاشة تكبر.
   الانكماش اليدوي من زرار السهم بيتلغي التلقائي لحد ما الشاشة تتغيّر تاني. */
let autoMini = false;
function checkAutoMini() {
  if (document.body.classList.contains('focus')) return;
  const narrow = window.innerWidth < 1100, mini = document.body.classList.contains('mini');
  if (narrow && !mini) { autoMini = true; document.body.classList.add('mini'); nqShell.layout({ side: 76, top: 64 }); }
  else if (!narrow && autoMini && mini && !(autoMiniCall && ph.inCall)) { autoMini = false; document.body.classList.remove('mini'); nqShell.layout({ side: 256, top: 64 }); }
}
/* الشكل 1 (v2.6.1): تصغير تلقائي أثناء المكالمة — القايمة بس بتنكمش لأيقونات، والشباك نفسه مابيتصغّرش
   قسراً عشان أزرار المكالمة ماتختفيش. زرار «القائمة» في شريط المكالمة العائم بيرجّعها فوراً،
   وبترجع لوحدها لما المكالمة تخلص. تحت 1100 بكسل القايمة منكمشة أصلاً فمفيش حاجة تتعمل. */
let autoMiniCall = false, userHoldSide = false;
function applyCallMini() {
  if (document.body.classList.contains('focus')) return;
  if (ph.inCall && window.innerWidth >= 1100 && !document.body.classList.contains('mini') && !userHoldSide) {
    autoMiniCall = true; document.body.classList.add('mini'); nqShell.layout({ side: 76, top: 64 });
  } else if (!ph.inCall) {
    /* انتهت المكالمة: «ثبّت القايمة» كان معنى بس أثناء المكالمة، فبيتصفّر دايماً.
       والقايمة بترجع مفتوحة بس لو هي اللي اتقفلت تلقائياً بسبب المكالمة. */
    const wasAuto = autoMiniCall;
    autoMiniCall = false; userHoldSide = false;
    if (wasAuto && document.body.classList.contains('mini')) { document.body.classList.remove('mini'); nqShell.layout({ side: 256, top: 64 }); }
  }
}
try { nqShell.onMiniSide(on => {
  if (on) { userHoldSide = false; applyCallMini(); }
  else { if (ph.inCall) userHoldSide = true; autoMiniCall = false; if (document.body.classList.contains('mini')) { document.body.classList.remove('mini'); nqShell.layout({ side: 256, top: 64 }); } }
}); } catch (e) {}
/* الشكل 1 (v2.6.1): وضع التركيز — زرار الهيدر بيدخّل، والرجوع من زرار «رجوع» جوه التليفون نفسه */
$('focusBtn').onclick = () => nqShell.focus(true);
try { nqShell.onFocus(on => {
  document.body.classList.toggle('focus', !!on);
  if (on) nqShell.layout({ side: 0, top: 44 });
  else { const mini = document.body.classList.contains('mini'); nqShell.layout({ side: mini ? 76 : 256, top: 64 }); }
}); } catch (e) {}
/* الشكل 1 (v2.6.1): قائمة الاختصارات (؟) */
function openHelp() { $('helpModal').hidden = false; }
function closeHelp() { $('helpModal').hidden = true; }
$('helpBtn').onclick = openHelp;
$('helpClose').onclick = closeHelp;
$('helpModal').addEventListener('mousedown', e => { if (e.target.id === 'helpModal') closeHelp(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('helpModal').hidden) closeHelp(); });
window.addEventListener('resize', checkAutoMini);
$('themeBtn').onclick = () => nqShell.theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
$('usrBtn').onclick = e => { e.stopPropagation(); $('usrMenu').hidden = !$('usrMenu').hidden; };
document.addEventListener('click', () => { $('usrMenu').hidden = true; });
$('dashOut').onclick = () => nqShell.dashLogout();
$('collapse').onclick = () => { autoMini = false; document.body.classList.toggle('mini'); const mini = document.body.classList.contains('mini'); nqShell.layout({ side: mini ? 76 : 256 }); try { localStorage.setItem('nq_mini', mini ? '1' : '') } catch (e) {} };
try { if (localStorage.getItem('nq_mini')) { document.body.classList.add('mini'); nqShell.layout({ side: 76, top: 64 }); } else nqShell.layout({ side: 256, top: 64 }); } catch (e) { nqShell.layout({ side: 256, top: 64 }); }
checkAutoMini();
nqShell.onState(s => { if (s.kind === 'phone') ph = s; else { ds = s; dashSeen = true; } render(); });
nqShell.onSection(s => { section = s; render(); });
nqShell.onTheme(t => { document.documentElement.dataset.theme = t; });
render();

/* ---------- بحث سريع Ctrl+K ---------- */
let palSel = 0, palItems = [];
function palBuild() {
  const q = $('palIn').value.trim(), items = [];
  const digits = q.replace(/[\s\-]/g, '');
  if (/^[+\d*#]{2,}$/.test(digits)) items.push({ dial: digits, lb: 'اتصل بـ ' + digits, icon: 'phone', sub: 'مكالمة' });
  PHONE.forEach(([id, lb, k]) => { if (id === 'scrChats' && ph.waHidden) return; items.push({ v: 'phone', id, lb, icon: k, sub: 'التليفون' }); });
  ds.groups.forEach(g => g.items.forEach(it => items.push({ v: 'dash', id: it.p, lb: clean(it.label), icon: DICON[it.p], sub: clean(g.label) || 'لوحة التحكم' })));
  if (!ds.groups.length) items.push({ v: 'dash', id: 'dash', lb: 'لوحة التحكم', icon: 'layout', sub: 'لوحة التحكم' });
  palItems = q && !items[0]?.dial ? items.filter(i => i.lb.includes(q)) : (items[0]?.dial ? [items[0]] : items);
  if (!q || 'اختصارات لوحة المفاتيح'.includes(q) || q === '؟') palItems.push({ help: true, lb: 'اختصارات لوحة المفاتيح ؟', icon: 'list', sub: 'المساعدة' });
  palSel = 0; palDraw();
}
function palDraw() { $('palList').innerHTML = palItems.map((i, n) => `<button class="pi ${n === palSel ? 'sel' : ''} ${i.dial ? 'dialx' : ''}" data-n="${n}">${ic(i.icon)}<span>${i.lb}</span><small>${i.sub}</small></button>`).join('') || '<div style="padding:22px;text-align:center;color:var(--mu)">مفيش نتيجة</div>'; }
function palOpen() { $('pal').hidden = false; nqShell.overlay(true); $('palIn').value = ''; palBuild(); setTimeout(() => $('palIn').focus(), 30); }
function palClose() { $('pal').hidden = true; nqShell.overlay(false); }
function palGo(i) { if (!i) return; palClose(); if (i.help) { openHelp(); return; } if (i.dial) { section = 'phone'; nqShell.dial(i.dial); } else { section = i.v; nqShell.nav(i.v, i.id); } render(); }
$('palIn').addEventListener('input', palBuild);
$('palIn').addEventListener('keydown', e => { if (e.key === 'ArrowDown') { palSel = Math.min(palItems.length - 1, palSel + 1); palDraw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { palSel = Math.max(0, palSel - 1); palDraw(); e.preventDefault(); } else if (e.key === 'Enter') palGo(palItems[palSel]); else if (e.key === 'Escape') palClose(); });
$('palList').addEventListener('click', e => { const b = e.target.closest('.pi'); if (b) palGo(palItems[+b.dataset.n]); });
$('pal').addEventListener('mousedown', e => { if (e.target.id === 'pal') palClose(); });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('pal').hidden ? palOpen() : palClose(); } });
nqShell.onPalette(() => { $('pal').hidden ? palOpen() : palClose(); });
$('palBtn').onclick = palOpen;

// ---------- النسخة + التحديث ----------
nqShell.onCfg && nqShell.onCfg(c => { if (c && c.version) $('verChip').textContent = 'v' + c.version; });
let _upd = null, _utm = 0;
const UB = () => $('updChip'), UT = (t, ttl) => { $('updTxt').textContent = t; if (ttl !== undefined) UB().title = ttl; };
const uIdle = () => { const b = UB(); b.classList.remove('busy', 'err', 'ok'); if (_upd) { b.classList.add('avail'); UT('تحديث متاح · v' + _upd.version, _upd.notes || 'دوس عشان تحدّث'); } else { b.classList.remove('avail'); UT('تحديث', 'دوس عشان يدوّر على تحديث ويحدّث البرنامج'); } };
const uFlash = (t, cls, ms) => { const b = UB(); clearTimeout(_utm); b.classList.remove('busy', 'err', 'ok'); b.classList.add(cls); UT(t); _utm = setTimeout(uIdle, ms); };
nqShell.onUpdate && nqShell.onUpdate(u => { _upd = u; uIdle(); });
nqShell.onUpdProg && nqShell.onUpdProg(p => {
  const b = UB();
  if (p.error) { uFlash('فشل — دوس تاني', 'err', 6000); b.title = p.error; }
  else if (p.state === 'checking') { b.classList.add('busy'); UT('بيدوّر…'); }
  else if (p.state === 'uptodate') uFlash('أنت على آخر نسخة ✓', 'ok', 3500);
  else if (p.done) { b.classList.add('busy'); UT('جاري التثبيت…'); }
  else { b.classList.add('busy'); UT('جاري التنزيل ' + (p.pct || 0) + '%'); }
});
UB().onclick = () => {
  const b = UB(); if (b.classList.contains('busy')) return;
  if (!$('callChip').hidden || document.body.dataset.inCall === '1') { uFlash('خلّص المكالمة الأول وبعدين حدّث', 'err', 3000); return; }
  b.classList.add('busy'); clearTimeout(_utm);
  if (_upd) { UT('جاري التنزيل 0%'); nqShell.updateInstall(); } else nqShell.updateCheck(true);
};
