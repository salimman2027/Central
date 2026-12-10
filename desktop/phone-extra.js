(function(){
  if(window.__nqCtx||!window.NQDesk) return; window.__nqCtx=1;
  const IC={paste:'<svg viewBox="0 0 24 24"><rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/></svg>',
    copy:'<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
    clear:'<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>'};
  function close(){const m=document.getElementById('nqCtx'); if(m) m.remove();}
  async function clip(){ try{ if(window.NQDesk&&NQDesk.clip) return NQDesk.clip(); return await navigator.clipboard.readText(); }catch(e){return ""} }
  document.addEventListener('contextmenu',e=>{
    const d=e.target.closest&&e.target.closest('#scrDial .display'); if(!d||e.target.closest('.pastebtn')) return;
    e.preventDefault(); close();
    const has=!!document.getElementById('dialNum').textContent.trim();
    const m=document.createElement('div'); m.id='nqCtx';
    m.innerHTML=`<button data-a="paste">${IC.paste}لصق<kbd>Ctrl+V</kbd></button>`+(has?`<button data-a="copy">${IC.copy}نسخ الرقم</button><button data-a="clear">${IC.clear}مسح</button>`:'');
    document.body.appendChild(m);
    const w=m.offsetWidth,h=m.offsetHeight; m.style.left=Math.min(e.clientX,innerWidth-w-8)+'px'; m.style.top=Math.min(e.clientY,innerHeight-h-8)+'px';
    m.onclick=async ev=>{const a=ev.target.closest('button'); if(!a) return; const k=a.dataset.a; close();
      if(k==='paste'){ const t=await clip(); if(t) dialSet(t); else toast('مفيش رقم منسوخ'); }
      if(k==='copy'){ try{ navigator.clipboard.writeText(document.getElementById('dialNum').textContent.trim()); toast('اتنسخ'); }catch(_){} }
      if(k==='clear'){ document.getElementById('dialNum').textContent=''; } };
  });
  addEventListener('mousedown',e=>{ if(!e.target.closest('#nqCtx')) close(); }); addEventListener('blur',()=>{if(!window.__keepCtx)close()}); addEventListener('keydown',e=>{ if(e.key==='Escape') close(); });
})();
/* نسخ الرقم: زرار جنب الرقم في شاشة المكالمة + كليك يمين على أي رقم في السجل */
(function(){
  if(window.__nqCopy||!window.NQDesk) return; window.__nqCopy=1;
  const copy=t=>{ t=String(t||'').replace(/[^\d+*#]/g,''); if(!t) return; try{ navigator.clipboard.writeText(t); toast('📋 اتنسخ '+t); }catch(e){} };
  const n=document.getElementById('cNum');
  if(n&&!document.getElementById('cNumCopy')){
    const b=document.createElement('button'); b.id='cNumCopy'; b.type='button'; b.title='نسخ الرقم'; b.setAttribute('aria-label','نسخ الرقم');
    b.style.cssText='margin-inline-start:8px;background:none;border:0;cursor:pointer;color:inherit;opacity:.7;vertical-align:middle;padding:4px;min-width:28px;min-height:28px';
    b.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>';
    b.onclick=e=>{ e.stopPropagation(); copy(n.textContent); };
    n.insertAdjacentElement('afterend',b);
  }
  document.addEventListener('contextmenu',e=>{
    const row=e.target.closest&&e.target.closest('#logList > *, #scrLog .card > *'); if(!row) return;
    const m=(row.textContent||'').match(/\+?\d[\d\s]{5,}\d/); if(!m) return;
    e.preventDefault(); copy(m[0]);
  });
})();

/* =====================================================================
   الشكل 1 (v2.6.1) — عناصر المعاينة 1-6: ديسكتوب فقط، بتتحقن من preload-view.js
   فوق phone.html المشتركة. مفيش تعديل في phone.html ولا في app/ إطلاقاً،
   وكل حاجة هنا بتستخدم الدوال والبيانات الموجودة أصلاً (NQHome/NQLog/NQTargets/
   NQChat/NQPhone/NQWA/NQBook) — مفيش بيانات وهمية: لو مفيش بيانات بتظهر حالة فارغة.
   كل IIFE محمية بـ try/catch وبتشتغل مرة واحدة (guard) عشان الـ reload مايكررش.
   ===================================================================== */
const __nqEsc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---- عنصر 1: الأكثر اتصالاً (مفضلة) في لوحتي + زرار طي تحت 900px ----
   NQHome.render() بتحسب top 5 بالأكثر اتصالاً بس مابتعرضهاش؛ هنا بنكمّلها بعد كل render. */
(function () {
  if (window.__nqFav || !window.NQDesk) return; window.__nqFav = 1;
  function ensureToggle() {
    try {
      const d = document.getElementById("scrDial"); if (!d || document.getElementById("nqHomeToggle")) return;
      const b = document.createElement("button"); b.id = "nqHomeToggle"; b.type = "button";
      b.innerHTML = "<span>لوحتي: المفضلة وآخر المكالمات</span><i>▾</i>";
      b.onclick = () => { const open = document.body.classList.toggle("nq-home-open"); b.querySelector("i").textContent = open ? "▴" : "▾"; };
      const hp = document.getElementById("homePanel"); if (hp) d.insertBefore(b, hp); else d.appendChild(b);
    } catch (e) {}
  }
  function favBlock() {
    try {
      if (typeof NQHistory === "undefined" || typeof NQLog === "undefined") return;
      const hp = document.getElementById("homePanel"); if (!hp || hp.querySelector(".nq-fav")) return;
      const freq = {};
      (NQHistory.all() || []).forEach(h => { const n = String(h.number || ""); if (!n) return; const f = freq[n] || (freq[n] = { n, c: 0, name: h.name || "" }); f.c++; if (!f.name && h.name) f.name = h.name; });
      const top = Object.values(freq).sort((a, b) => b.c - a.c).slice(0, 5);
      const div = document.createElement("div"); div.className = "nq-fav";
      if (!top.length) {
        div.innerHTML = '<h3 class="hp-h">الأكثر اتصالاً</h3><div class="hp-empty">مفيش مكالمات سابقة لسه — أول ما تكلم حد هيظهر هنا</div>';
      } else {
        div.innerHTML = '<h3 class="hp-h">الأكثر اتصالاً</h3>' + top.map(x => {
          const nm = (NQLog.nameOf ? (NQLog.nameOf({ number: x.n }) || x.name || x.n) : (x.name || x.n));
          return '<div class="hp-row" data-num="' + __nqEsc(x.n) + '"><span class="hp-ic tg">★</span><div><b>' + __nqEsc(nm) + '</b><small>' + __nqEsc(x.n) + ' · ' + x.c + ' مكالمة</small></div><button type="button" aria-label="اتصال">اتصل</button></div>';
        }).join("");
        div.querySelectorAll(".hp-row").forEach(r => {
          const n = r.dataset.num;
          r.onclick = () => { try { NQHome.fill(n); } catch (e) {} };
          const btn = r.querySelector("button");
          if (btn) btn.onclick = ev => { ev.stopPropagation(); try { NQHome.dial(n); } catch (e) {} };
        });
      }
      hp.appendChild(div);
    } catch (e) {}
  }
  function wrap() {
    try {
      if (typeof NQHome === "undefined" || !NQHome.render || NQHome.__nqFavWrapped) return;
      const orig = NQHome.render.bind(NQHome); NQHome.__nqFavWrapped = true;
      NQHome.render = function () { orig(); favBlock(); };
      NQHome.render();
    } catch (e) {}
  }
  ensureToggle(); wrap();
  setTimeout(() => { ensureToggle(); wrap(); }, 2000);
})();

/* ---- عنصر 2: أزرار اتصال/واتساب/حفظ في كل سطر في السجل ----
   السجل نفسه (تجميع باليوم + فلاتر) موجود أصلاً؛ هنا بنضيف الأزرار بس،
   والرقم بيتقري من نص السطر نفسه (بيانات حقيقية)، والضغطة على السطر زي ما هي بتفتح شيت الإجراءات. */
(function () {
  if (window.__nqLogX || !window.NQDesk) return; window.__nqLogX = 1;
  function enhance() {
    try {
      if (typeof NQLog === "undefined" || !NQLog.render || NQLog.__nqXWrapped) return;
      const orig = NQLog.render.bind(NQLog); NQLog.__nqXWrapped = true;
      NQLog.render = function () {
        orig();
        document.querySelectorAll("#logList .v-lrow").forEach(row => {
          if (row.querySelector(".nq-logacts")) return;
          const m = (row.textContent || "").match(/(\+?966\s?\d{9}|0\d{9})/);
          if (!m) return;
          const num = m[1].replace(/\s/g, "");
          const bEl = row.querySelector("b"); const nm = bEl ? bEl.textContent.trim() : "";
          const name = (nm && nm !== num) ? nm : "";
          const acts = document.createElement("span"); acts.className = "nq-logacts";
          acts.innerHTML = '<button type="button" data-a="call" title="اتصال">اتصال</button><button type="button" data-a="wa" title="واتساب">واتساب</button><button type="button" data-a="save" title="حفظ الرقم">حفظ</button>';
          acts.addEventListener("click", ev => {
            const b = ev.target.closest("button"); if (!b) return;
            ev.stopPropagation();
            try {
              if (b.dataset.a === "call") { document.getElementById("dialNum").textContent = num; const de = document.getElementById("dialErr"); if (de) de.textContent = ""; window._pickedName = name; show("scrDial"); NQPhone.call(num); }
              else if (b.dataset.a === "wa") { NQWA.open(num, name); }
              else { NQBook.open(num, { name }); }
            } catch (e) {}
          });
          row.appendChild(acts);
        });
      };
    } catch (e) {}
  }
  enhance(); setTimeout(enhance, 2000);
})();

/* ---- عنصر 5: دائرة تقدم التارجت ----
   النسبة بتتاخد من عرض شريط .prog اللي بيحسبه NQTargets.render نفسه،
   والأرقام (tProgTxt/tProgCnt) والشريط بيفضلوا زي ما هم تحت الدائرة. */
(function () {
  if (window.__nqRing || !window.NQDesk) return; window.__nqRing = 1;
  function paint() {
    try {
      const card = document.querySelector("#scrTargets .v-pcard"); if (!card) return;
      const bar = document.getElementById("tProg"); if (!bar || !bar.firstElementChild) return;
      const pct = Math.max(0, Math.min(100, parseInt((bar.firstElementChild.style.width || "0"), 10) || 0));
      const txt = (document.getElementById("tProgTxt") || {}).textContent || "";
      let ring = document.getElementById("nqTargetRing");
      if (!ring) { ring = document.createElement("div"); ring.id = "nqTargetRing"; card.insertBefore(ring, card.firstChild); }
      const C = (2 * Math.PI * 42).toFixed(1);
      ring.innerHTML = '<div class="v-ringrow"><div class="v-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" class="bg"/><circle cx="50" cy="50" r="42" class="fg" style="stroke-dasharray:' + (2 * Math.PI * 42 * pct / 100).toFixed(1) + " " + C + '"/></svg><b>' + pct + '%</b></div><div><small>المنجز النهارده</small><b>' + __nqEsc(txt) + '</b><em>من قائمة التارجت — بتتحدث مع كل مكالمة</em></div></div>';
    } catch (e) {}
  }
  function wrap() {
    try {
      if (typeof NQTargets === "undefined" || !NQTargets.render || NQTargets.__nqRingWrapped) return;
      const orig = NQTargets.render.bind(NQTargets); NQTargets.__nqRingWrapped = true;
      NQTargets.render = function () { orig(); paint(); };
    } catch (e) {}
  }
  wrap(); setTimeout(wrap, 2000);
})();

/* ---- عنصر 3: واتساب 3 أعمدة ----
   العمود التالت #nqWaSide بيتعبى من NQChat.conv (بيانات العميل الحقيقية) وNQChat.tpls
   (القوالب المعتمدة الحقيقية). مفيش محادثات = حالة فارغة صريحة، والربط مش موجود = رسالة واضحة. */
(function () {
  if (window.__nqWa3 || !window.NQDesk) return; window.__nqWa3 = 1;
  function side() {
    let el = document.getElementById("nqWaSide");
    if (!el) { el = document.createElement("aside"); el.id = "nqWaSide"; el.setAttribute("aria-label", "بيانات العميل"); document.body.appendChild(el); }
    return el;
  }
  function paint() {
    const el = side(); if (!document.body.classList.contains("nq-wa3")) return;
    try {
      if (typeof NQChat === "undefined") return;
      if (!NQChat.ready) { el.innerHTML = "<h3>بيانات العميل</h3><div class=\"nq-empty\">واتساب الشركة لسه مش متربط — كلّم المدير</div>"; return; }
      const tpls = NQChat.tpls || [];
      const tplsHtml = "<h4>قوالب سريعة</h4>"
        + (tpls.length ? '<div class="nq-tpls">' + tpls.map(t => "<button type=\"button\">" + __nqEsc(t.name) + "</button>").join("") + "</div>" : '<div class="nq-empty">مفيش قوالب معتمدة — المدير يعملها من Meta Business</div>');
      if (!NQChat.conv) {
        /* المحادثة اتفتحت بس بياناتها لسه ما وصلتش من السيرفر (أو فشل تحميلها):
           مانقولش «النافذة مقفولة» وإحنا مش عارفين — دي حالة تحميل، مش معلومة. */
        el.innerHTML = "<h3>بيانات العميل</h3>"
          + '<div class="nq-cust"><b>' + __nqEsc(NQChat.name || "—") + '</b><span>بيانات المحادثة لسه بتتحمّل… لو فضلت كده افتح المحادثة تاني</span></div>'
          + tplsHtml;
        return;
      }
      const c = NQChat.conv;
      const nm = c.name || NQChat.name || c.local || "—";
      const win = c.window ? "النافذة مفتوحة — تقدر تكتب عادي" : "النافذة مقفولة (+24 ساعة) — الرد بالقوالب المعتمدة بس";
      el.innerHTML = "<h3>بيانات العميل</h3>"
        + '<div class="nq-cust"><b>' + __nqEsc(nm) + '</b><span>' + __nqEsc(c.local || "") + '</span><span>' + (c.optedOut ? "العميل طلب إيقاف الرسايل" : __nqEsc(win)) + "</span></div>"
        + '<div class="nq-acts"><button type="button" id="nqWaCall">اتصال</button><button type="button" id="nqWaTpl">القوالب</button></div>'
        + tplsHtml;
      const openTpl = () => { try { NQChat.composer(); const t = document.getElementById("chTpl"); if (t) { t.hidden = false; t.scrollIntoView(); } } catch (e) {} };
      const cb = document.getElementById("nqWaCall"); if (cb) cb.onclick = () => { try { NQChat.call(); } catch (e) {} };
      const tb = document.getElementById("nqWaTpl"); if (tb) tb.onclick = openTpl;
      el.querySelectorAll(".nq-tpls button").forEach(b => { b.onclick = openTpl; });
    } catch (e) {}
  }
  function wrap() {
    try {
      if (typeof NQChat === "undefined" || NQChat.__nqWa3Wrapped) return;
      NQChat.__nqWa3Wrapped = true;
      const oOpen = NQChat.open.bind(NQChat), oList = NQChat.list.bind(NQChat);
      NQChat.open = async function () { const r = await oOpen.apply(this, arguments); document.body.classList.add("nq-wa3"); side(); paint(); return r; };
      NQChat.list = function () { document.body.classList.remove("nq-wa3"); return oList.apply(this, arguments); };
    } catch (e) {}
  }
  wrap(); setTimeout(wrap, 2000);
  /* التنقل بعيد عن المحادثة (اختصار Ctrl+1، البحث السريع، القايمة) مابيعدّيش على
     NQChat.list()، فالكلاس كان بيفضل ولوحة المحادثات بتفضل ظاهرة فوق أي شاشة تانية.
     بنغلّف show() نفسها: أي شاشة غير المحادثة/قايمتها بتشيل وضع الأعمدة التلاتة فوراً. */
  if (!window.__nqWaShowWrapped && typeof show === "function") {
    window.__nqWaShowWrapped = true;
    const origShow = show;
    window.show = function (id) {
      try { if (id !== "scrChat" && id !== "scrChats") document.body.classList.remove("nq-wa3"); } catch (e) {}
      /* إصلاح 2.6.2 (شاشة معلقة): show() الأصلية بترجّع أي محاولة للوحة لشاشة
         المكالمة طول ما فيه session مش منتهية — فلو الجلسة يتيمة (اتقطعت من
         غير إشعار انتهاء) زرار الرجوع وتبويب «اتصال» بيفضلوا محبوسين في
         scrCall. بنمسح اليتيمة الأول: لو المستخدم ضغط إنهاء من أكتر من 10
         ثواني ولسه عالقة، أو _clearStale شافها قديمة — فبترجع اللوحة بنفسها. */
      if (id === "scrDial") {
        try {
          const P = (typeof NQPhone !== "undefined") ? NQPhone : null;
          if (P && P.session && !P.session.isEnded()) {
            if (window.__nqHangAt && Date.now() - window.__nqHangAt > 10000 && !P.held) { try { P._forceReset(); } catch (e) {} return; }
            if (P._clearStale && P._clearStale()) return;
          }
        } catch (e) {}
      }
      return origShow(id);
    };
  }
  setInterval(() => {
    /* شبكة أمان: لو الشاشة اتغيّرت من غير ما تعدّي على show() */
    try {
      const chatOn = (document.getElementById("scrChat") || {}).classList && document.getElementById("scrChat").classList.contains("on");
      const listOn = (document.getElementById("scrChats") || {}).classList && document.getElementById("scrChats").classList.contains("on");
      if (!chatOn && !listOn) { document.body.classList.remove("nq-wa3"); return; }
    } catch (e) {}
    if (document.body.classList.contains("nq-wa3")) paint();
  }, 4000);
})();

/* ---- إصلاح 2.6.2 (تابع — شاشة مكالمة معلقة عند الإطلاق + إنهاء مابيخرجش) ----
   السبب الجذري (بالقراءة، phone.html): زرار الإنهاء الأحمر بيستدعي
   NQPhone.hangup() اللي مابينقّلش للوحة أبداً — هي بس بتبعّت terminate()
   وبتستنى حدث ended/failed من الجلسة عشان end() يفتح scrDial. ولو مفيش
   session أصلاً (session = null) فالضغطة no-op كاملة. ولو الجلسة يتيمة
   (موجودة ومش منتهية رسمياً لكنها ميتة في طبقة SIP ومجالهاش إشعار) فالحدث
   مابيجيش أبداً والشاشة بتفضل على «جاري الاتصال…» مهما ضغطت. والأسوأ:
   show("scrDial") نفسها بترجّع أي محاولة للوحة لشاشة المكالمة طول ما
   فيه session مش منتهية — فزرار الرجوع وتبويب «اتصال» واختصار Ctrl+1
   كلهم محبوسين ورا نفس الشاشة. والخلاص الوحيد الموجود (_forceReset /
   _clearStale) كان بيتنده بس من call() أو _onSession — لا من hangup
   ولا من الإطلاق ولا دورياً.
   والصفحة نفسها عند تحميل جديد بتبدأ على scrDial (boot بيعمل
   show("scrDial") وsession بيبقى null) — فالسكرين شوت «أول ما فتح»
   معناه إن الشباك ما اتحمّلش جديد: البرنامج كان لسه شغال مخفي في الـ tray
   (main.js: win.on("close") بيخفي بدل ما يقفل) والتشغيل بس أظهر الشباك
   اللي كان معلّق من قبل كده، أو إن نسخة تانية اتمنعت بـ single-instance
   واتعرض شباك النسخة القديمة. الإصلاح هنا + ضمان احتياطي في main.js:
   (أ) hangup بقت بتخرج من الشاشة حتى لو مفيش مكالمة فعلية؛ (ب) حارس دوري
   بيمسح أي شاشة مكالمة من غير جلسة حية ويرجع اللوحة؛ (ج) علامة
   data-nq-live-call على body بتقول للـ preload إن فيه مكالمة حية فعلاً
   (مش مجرد شاشة ظاهرة) — فالتنقل لـ scrDial مايرجّعش لشاشة المكالمة
   من غير سبب، وحماية الـ reload/التحديث أثناء المكالمة بتفضل شغالة.
   مفيش أي تغيير في منطق المكالمات نفسه: مكالمة حية (جلسة مش منتهية
   وأقل من 75 ثانية من غير رد، أو متجاوبة) مابتتلمسش أبداً. */
(function () {
  if (window.__nqHangFix || !window.NQDesk) return; window.__nqHangFix = 1;
  function liveSession() {
    try {
      const P = (typeof NQPhone !== "undefined") ? NQPhone : null;
      return (P && P.session && !P.session.isEnded()) ? P.session : null;
    } catch (e) { return null; }
  }
  function callScreenOn() {
    const c = document.getElementById("scrCall"), i = document.getElementById("scrIncoming");
    return !!( (c && c.classList.contains("on")) || (i && i.classList.contains("on")) );
  }
  /* بيرجّع اللوحة من شاشة مكالمة معلقة؛ بيرجّع true لو اتصرف، false لو مفيش حاجة عالقة. */
  function escapeStuck() {
    try {
      if (!callScreenOn()) { window.__nqHangAt = 0; return false; }
      const P = (typeof NQPhone !== "undefined") ? NQPhone : null;
      if (!P) return false;
      const live = liveSession();
      const held = P.held;
      if (!live) {
        /* مكالمة معلّقة لسه حية (session اتنقلت لـ held) بترجع من زرارها، مش بتتمسح */
        if (held && !held.isEnded()) { try { P.backToHeld(); } catch (e) {} return true; }
        try { P._forceReset(); } catch (e) { try { show("scrDial"); } catch (_) {} }
        return true;
      }
      /* جلسة حية: امسحها بس لو _clearStale شافها قديمة/ميتة (75 ثانية من غير
         رد، أو متجاوبة وstatus ‏0). مكالمة شغالة فعلاً مابتتلمسش. */
      try { if (P._clearStale && P._clearStale()) return true; } catch (e) {}
      /* المستخدم ضغط إنهاء من أكتر من 10 ثواني والشاشة لسه عالقة: الـ CANCEL/BYE
         اتبعت أصلاً، فالخروج هنا آمن — الجلسة ماتت من غير إشعار. */
      if (window.__nqHangAt && Date.now() - window.__nqHangAt > 10000 && !held) {
        try { P._forceReset(); } catch (e) {}
        return true;
      }
      return false;
    } catch (e) { return false; }
  }
  /* (أ) غلّف hangup: الأصلية مابتنقّلش أبداً. بعدها بشوية، لو الشاشة لسه
     ظاهرة ومفيش جلسة حية، بنخرج للوحة بنفسنا. */
  try {
    if (typeof NQPhone !== "undefined" && NQPhone.hangup && !NQPhone.__nqHangWrapped) {
      NQPhone.__nqHangWrapped = true;
      const origHang = NQPhone.hangup.bind(NQPhone);
      NQPhone.hangup = function () {
        let r; try { r = origHang(); } catch (e) {}
        window.__nqHangAt = Date.now();
        setTimeout(() => { try { escapeStuck(); } catch (e) {} }, 1500);
        return r;
      };
    }
  } catch (e) {}
  /* (ب) حارس دوري + فحص عند الإطلاق: أي شاشة مكالمة من غير جلسة حية
     بترجع اللوحة خلال ثانيتين كحد أقصى — سواء كانت من جلسة يتيمة قديمة
     أو من تشغيل أظهر شباك مخفي معلّق. */
  function stuckCheck() {
    try { escapeStuck(); } catch (e) {}
    /* العلامة بعد الخروج مش قبله: لو الحارس مسح شاشة معلقة، العلامة لازم
       تبقى "0" فوراً مش بعد دورتين — وإلا التنقل لـ scrDial كان هيرجّع
       لشاشة المكالمة تاني من غير جلسة. */
    try { document.body.dataset.nqLiveCall = liveSession() ? "1" : "0"; } catch (e) {}
  }
  setTimeout(stuckCheck, 800);
  setInterval(stuckCheck, 2000);
})();

/* ---- عنصر 4: شريط مكالمة عائم + ملخص/تحليل بجانب المكالمة ----
   الشريط بيظهر بس أثناء المكالمة الفعلية (scrCall)، وأزراره بتضغط على أزرار
   المكالمة الموجودة أصلاً (cMute/cHold/cXfer/cNoteBtn/إنهاء) — مفيش منطق مكالمات جديد.
   لوحة التحليل جوه #callSide الموجودة أصلاً: الملاحظة الحية الحقيقية (NQPhone.liveNote)،
   وإلا «لا يوجد تحليل بعد» — التحليل بالذكاء الاصطناعي بيظهر بعد المكالمة في شاشة الملخص.
   عنصر 7: عند بدء المكالمة بنطلب من الشيل تصغير القايمة (sideMini(true))، ولما تخلص
   بنطلب إرجاعها (sideMini(false))؛ زرار «القائمة» في الشريط بيرجّعها فوراً أثناء المكالمة.
   الشباك نفسه مابيتصغّرش قسراً أبداً عشان أزرار المكالمة ماتختفيش. */
(function () {
  if (window.__nqBar || !window.NQDesk) return; window.__nqBar = 1;
  let bar = document.getElementById("nqCallBar");
  if (!bar) {
    bar = document.createElement("div"); bar.id = "nqCallBar"; bar.hidden = true;
    bar.innerHTML = '<span class="nq-eq"><i></i><i></i><i></i></span><div class="nq-who"><b id="nqBarName">—</b><small id="nqBarNum"></small></div><span class="nq-state" id="nqBarState"></span>'
      + '<span class="nq-btns"><button type="button" data-k="cMute" title="كتم">كتم</button><button type="button" data-k="cHold" title="تعليق">تعليق</button><button type="button" data-k="cXfer" title="تحويل">تحويل</button><button type="button" data-k="cNoteBtn" title="ملاحظة">ملاحظة</button><button type="button" data-k="hang" title="إنهاء" class="nq-hang">إنهاء</button><button type="button" data-k="side" title="إظهار القائمة الجانبية">القائمة</button></span>';
    document.body.appendChild(bar);
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      const k = b.dataset.k;
      try {
        if (k === "hang") { const h = document.querySelector("#scrCall .round.red"); if (h) h.click(); }
        else if (k === "side") { if (window.NQDesk && NQDesk.sideMini) NQDesk.sideMini(false); }
        else { const el = document.getElementById(k); if (el) el.click(); }
      } catch (e) {}
    });
  }
  let an = document.getElementById("nqCallAnalysis");
  if (!an) {
    an = document.createElement("div"); an.id = "nqCallAnalysis";
    an.innerHTML = "<h3>ملخص وتحليل المكالمة</h3><div class=\"nq-note\"><label>ملاحظتك الحية</label><p id=\"nqLiveNote\">لسه ماكتبتش ملاحظة</p></div><div class=\"nq-empty\">لا يوجد تحليل بالذكاء الاصطناعي بعد — التحليل بيظهر بعد انتهاء المكالمة في شاشة «ملخص المكالمة».</div>";
    const cs = document.getElementById("callSide"); if (cs) cs.appendChild(an);
  }
  let lastInCall = false;
  function sync() {
    try {
      const call = document.getElementById("scrCall");
      const on = !!(call && call.classList.contains("on"));
      bar.hidden = !on;
      if (on) {
        const nm = (document.getElementById("cName") || {}).textContent || "";
        const num = (document.getElementById("cNum") || {}).textContent || "";
        const st = (document.getElementById("cState") || {}).textContent || "";
        document.getElementById("nqBarName").textContent = nm || num || "مكالمة";
        document.getElementById("nqBarNum").textContent = nm ? num : "";
        document.getElementById("nqBarState").textContent = st;
        const ln = (typeof NQPhone !== "undefined" && NQPhone.liveNote) ? String(NQPhone.liveNote).trim() : "";
        const p = document.getElementById("nqLiveNote"); if (p) p.textContent = ln || "لسه ماكتبتش ملاحظة";
      }
      if (on && !lastInCall) { if (window.NQDesk && NQDesk.sideMini) NQDesk.sideMini(true); }
      if (!on && lastInCall) { if (window.NQDesk && NQDesk.sideMini) NQDesk.sideMini(false); }
      lastInCall = on;
    } catch (e) {}
  }
  new MutationObserver(sync).observe(document.body, { attributes: true, subtree: true, attributeFilter: ["class"] });
  setInterval(sync, 1000); sync();
})();

/* ---- عنصر 6: زرار الرجوع من وضع التركيز (بيظهر بس لما body عليها nq-focus) ---- */
(function () {
  if (window.__nqFocusX || !window.NQDesk) return; window.__nqFocusX = 1;
  let b = document.getElementById("nqFocusExit");
  if (!b) {
    b = document.createElement("button"); b.id = "nqFocusExit"; b.type = "button";
    b.textContent = "✕ رجوع للوضع العادي";
    b.onclick = () => { try { if (window.NQDesk && NQDesk.focusExit) NQDesk.focusExit(); } catch (e) {} };
    document.body.appendChild(b);
  }
})();
