"""فحوصات ثابتة لواجهة phone.html: الأرقام المحفوظة، تبويب «المزيد»، وألوان البراند."""
import pathlib, re, sys
R = pathlib.Path(__file__).resolve().parent.parent
ph = (R / "app/src/main/assets/phone.html").read_text(encoding="utf-8")
bad = []
def need(cond, msg):
    if not cond: bad.append(msg)
need("const NQBook" in ph and 'id="bookSheet"' in ph and 'id="dialActs"' in ph, "الأرقام المحفوظة ناقصة")
need('id="moreTab"' in ph and "const NQMore" in ph and 'id="moreSheet"' in ph, "تبويب المزيد ناقص")
need(all(x in ph for x in ['id="cHold"', 'id="cXfer"', 'id="cNoteIn"', "toggleHold()", "xferGo()", ".refer("]), "أزرار المكالمة (تعليق/تحويل/ملاحظة) ناقصة")
need("todoRows(all)" in ph and "المطلوب منك النهارده" in ph, "لوحة المطلوب منك النهارده ناقصة")
need('data-v2="1"' in ph and 'id="nqV2"' in ph and 'class="v-dialcard"' in ph and 'id="vToday"' in ph, "الشكل النهائي (data-v2) ناقص")
need("vRows(" in ph and "v-kpis" in ph, "لوحة الويندوز بالشكل النهائي ناقصة")
need('id="cDir"' in ph and 'id="cQual"' in ph and "addCall()" in ph and 'id="cWa"' in ph, "شاشة المكالمة بالشكل النهائي ناقصة")
need('id="logQ"' in ph and 'id="logFlt"' in ph and 'id="logAct"' in ph, "شاشة السجل بالشكل النهائي ناقصة")
need("🔊" not in ph.split('id="scrCall"')[1].split("</section>")[0], "إيموجي في شاشة المكالمة")
need(all(x in ph for x in ['id="tProgCnt"', 'class="v-ring"' if False else "v-ringrow", 'id="chFlt"', 'class="v-prof"', "addOpen()"]), "باقي الشاشات بالشكل النهائي ناقصة")
need('class="row2 v-notebar"' in ph and 'id="chAv"' in ph and 'class="v-ck' in ph, "الشاشات التانية بالشكل النهائي ناقصة")
for sid in ["scrNote", "scrChat", "scrTodo", "scrFiles", "scrQR"]:
    blk = ph.split(f'<section id="{sid}"')[1].split("</section>")[0]
    for e in ["🎙", "🤖", "📞", "📎", "➤", "✅ مهام", "📁", "⬆", "📷 قراءة", "⏸"]:
        need(e not in blk, f"{sid}: لسه فيه {e}")
need("window.nqBack" in ph and "nqBack()" in (R / "app/src/main/java/sa/nq/phone/MainActivity.kt").read_text(encoding="utf-8"), "زرار الرجوع في الأندرويد مش متوصل")
need('<div class="app-only" style="background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-top:12px">\n    <b>الاتصال من</b>' not in ph, "«الاتصال من» لازم يظهر في كل المنصات")
mj = (R / "desktop/main.js").read_text(encoding="utf-8")
# الشكل 1 (v2.6.0): الشباك بقى حر بدل المقاسين المقفولين — القرار المعتمد من المستخدم
# (تصغير حر + زوم). الاختبار القديم كان بيطلب resizable: false فاتحدّث مع القرار.
need("resizable: true" in mj and "maximizable: true" in mj and "SIZES" in mj and "compact" in mj and "shell:size" in mj, "التصغير الحر للشاشة في الويندوز ناقص")
need("const live = (NQPhone.liveNote" in ph, "ملاحظة المكالمة لازم تفتح شاشة الملخص")
need("const NQBackCall" in ph and "outMenu()" in ph and "setSinkId" in ph, "رجوع المكالمة / سبيكر الكمبيوتر ناقصين")
need("playRemote(" in ph and 'id="audCard"' in ph and 'id="remoteRaw"' in ph and "micGain()" in ph, "إعدادات جودة الصوت ناقصة")
need("t=.06" not in ph, "بوابة الضوضاء القديمة بتقطع الصوت")
need("async merge()" in ph and "_unconf()" in ph and 'id="confBar"' in ph, "المكالمة الجماعية ناقصة")
need("pbxConf(a, b)" in ph and "*88${room}" in ph and "*89${room}" in ph, "المكالمة الجماعية من السنترال ناقصة")
need("audio engine suspended" in ph and "rx-direct" in ph, "حماية الصوت الصامت ناقصة")
need("_*88XXXXXX" in (R / "server/install.sh").read_text(encoding="utf-8"), "أوضة المكالمة الجماعية مش متضافة للسنترال")
need("const NO_WA" in ph and "!NO_WA && NQPrefs.get(\"audioPro\"" in ph and "if (NO_WA) { toast(\"المكالمة الجماعية على الآيفون" in ph, "حماية صوت الآيفون ناقصة")
tabs = re.findall(r'<nav class="tabbar" id="tabbar">(.*?)</nav>', ph, re.S)[0]
visible = [b for b in re.findall(r"<button[^>]*>", tabs) if "more-item" not in b]
need(len(visible) == 5, f"الشريط لازم 5 تبويبات ظاهرة (لقيت {len(visible)})")
for f in ["desktop/theme/tokens.css", "desktop/theme/phone.css", "desktop/theme/phone-desktop.css", "desktop/shell/shell.css"]:
    s = (R / f).read_text(encoding="utf-8")
    for old in ["4361DE", "7C93FF", "40,72,220", "120,145,255", "13898C", "3B55FF", "0F1B2D"]:
        need(old.lower() not in s.lower(), f"{f}: لون قديم {old}")
need((R / "desktop/web/phone/phone.html").read_text(encoding="utf-8") == ph, "نسخة الويندوز من phone.html مش متطابقة")
# ===== الشكل 1 (v2.6.1): عناصر المعاينة 1-9 وعنصر 10 =====
# الاختصارات والتركيز والكثافة والزوم في main.js
need("NAVKEYS" in mj and "navShortcut" in mj and '"1": ["phone", "scrDial"]' in mj and '"5": ["dash", "dash"]' in mj, "اختصارات Ctrl+1..5 ناقصة في main.js")
need("setFocusMode" in mj and "shell:focus" in mj and "420" in mj, "وضع التركيز 420px ناقص في main.js")
need('typeof o.side === "number"' in mj and 'typeof o.top === "number"' in mj, "إصلاح shell:layout (الصفر falsy) ناقص — التركيز هيبوظ")
need("setZoom" in mj and "setDensity" in mj and "ZOOMS" in mj, "الزوم/الكثافة ناقصين في main.js")
need('#0F2A44' in mj and '"side": "#0F1B2D"' not in mj, "لون شريط العنوان لسه #0F1B2D")
# الشيل: زرارا التركيز والمساعدة + النافذة + التصغير التلقائي
sh = (R / "desktop/shell/shell.js").read_text(encoding="utf-8")
shi = (R / "desktop/shell/index.html").read_text(encoding="utf-8")
need('id="focusBtn"' in shi and 'id="helpBtn"' in shi and 'id="helpModal"' in shi, "زرارا التركيز والمساعدة ناقصين من الشيل")
need("onFocus" in sh and "onMiniSide" in sh and "applyCallMini" in sh and "userHoldSide = false" in sh, "التركيز/التصغير التلقائي أثناء المكالمة ناقصين من الشيل")
# حقن الديسكتوب فوق الصفحة المشتركة (عناصر 1-6) — كود موجود ومربوط، مش ميت
px = (R / "desktop/phone-extra.js").read_text(encoding="utf-8")
need(all(x in px for x in ["nqHomeToggle", "NQHome.render", "NQHistory.all()"]), "عنصر 1 (المفضلة) ناقص من phone-extra.js")
need("nq-logacts" in px and "NQLog.render" in px and "NQBook.open" in px, "عنصر 2 (أزرار السجل) ناقص من phone-extra.js")
need("nqWaSide" in px and "NQChat.open" in px and "nq-wa3" in px, "عنصر 3 (واتساب 3 أعمدة) ناقص من phone-extra.js")
need("nqCallBar" in px and "nqCallAnalysis" in px and "sideMini" in px, "عنصر 4 (شريط المكالمة) ناقص من phone-extra.js")
need("nqTargetRing" in px and "NQTargets.render" in px, "عنصر 5 (دائرة التارجت) ناقصة من phone-extra.js")
need("nqFocusExit" in px and "focusExit" in px, "عنصر 6 (زرار الرجوع من التركيز) ناقص من phone-extra.js")
# طبقة الديسكتوب الأخيرة + فصل المنصات (عنصر 10)
pd = (R / "desktop/theme/phone-desktop.css").read_text(encoding="utf-8")
need(all(x in pd for x in ["nq-wa3", "#nqCallBar", "#nqTargetRing", "#nqWaSide", "nq-home-open", "nq-focus"]), "ستايلات عناصر المعاينة ناقصة من phone-desktop.css")
need("backdrop-filter:blur(14px)" not in pd and "backdrop-filter:blur(14px)" not in (R / "desktop/theme/phone.css").read_text(encoding="utf-8"), "لسه فيه زجاج blur(14px) في ملفات الديسكتوب")
need("app/src/main/assets/phone.html" in pd or "فصل المنصات" in pd, "توثيق فصل المنصات ناقص من phone-desktop.css")
# التوكينز بقت مستخدمة فعلاً: الكحلي/المائي بيتاخد منهم --n-pri و--n-call1 جوه
# tokens.css نفسه (غيّر اللون مرة واحدة يتغيّر في كل حتة)، والحواف/المسافات/
# حجم الأرقام الكبيرة مستخدمين في ملفات الشاشات
tok = (R / "desktop/theme/tokens.css").read_text(encoding="utf-8")
need("var(--n-navy)" in tok and "var(--n-teal)" in tok, "توكينز الألوان لسه مش مستخدمة في tokens.css")
_all_theme = "".join((R / f).read_text(encoding="utf-8") for f in ["desktop/theme/phone.css", "desktop/theme/dashboard.css", "desktop/theme/phone-desktop.css"])
need(all(x in _all_theme for x in ["var(--n-pad)", "var(--n-fs-big)", "var(--n-r)"]), "توكينز الحواف/المسافات لسه مش مستخدمة في ملفات الشاشات")
need((R / "desktop/package.json").read_text(encoding="utf-8").count('"2.6.3"') == 1, "النسخة لازم تبقى 2.6.3")
# ===== إصلاح 2.6.2: شاشة المكالمة تكمّل جوه الشباك (ديسكتوب بس) =====
# زرار الإنهاء sticky في آخر الشاشة، والشريط العائم أنحف واللوحات تحته،
# ولوحة العميل بتتقلص، والقايمة الجانبية بتسكرول جوه نفسها.
need(all(x in pd for x in ["#scrCall", "position:sticky", "bottom:10px", "#nqCallBar", "top:6px", "min-height:0", "2.6.2"]), "إصلاح شاشة المكالمة 2.6.2 ناقص من phone-desktop.css")
shc = (R / "desktop/shell/shell.css").read_text(encoding="utf-8")
need("#nav{flex:1 1 auto;min-height:0}" in shc, "إصلاح القايمة الجانبية 2.6.2 ناقص من shell.css")
# ===== إصلاح 2.6.2 (تابع — سكرين شوت بزوم 110%): الشريط سطر واحد، توزيع متوازن، لوحة تحليل واضحة =====
# الشريط: nowrap صريح + عرض 700px يكفي محتواه المقاس فعلياً (≈601px) + الاسم بس بيتقلص
need(all(x in pd for x in ["#nqCallBar", "flex-wrap:nowrap", "min(700px", "text-overflow:ellipsis"]), "الشريط لازم سطر واحد بعرض يكفي محتواه (700px) والاسم يختصر بنقط")
need("#nqCallBar .nq-btns" in pd and "#nqCallBar .nq-state" in pd and pd.count("flex-shrink:0") >= 3, "أزرار الشريط والحالة لازم flex-shrink:0 عشان ما تتقطعش")
# التوزيع: space-evenly آمن في الشبابيك الطويلة، والـ spacer بيتعطّل فيها
need("safe space-evenly" in pd and "min-height:640px" in pd, "التوزيع المتوازن (safe space-evenly) ناقص من phone-desktop.css")
# لوحة التحليل: بطاقة فاتحة بنص غامق (مش نص أبيض على شفاف)، وماتتقلصش، ولوحة العميل بتسكرول
need(all(x in pd for x in ["#nqCallAnalysis { background:var(--n-surface)", "color:var(--n-text)", "#scrCall #callSide { overflow-y:auto"]), "لوحة التحليل لازم بطاقة فاتحة بنص غامق ولوحة العميل تسكرول جواها")
# الشريط في التركيز: الاسم والأيقونة وزرار القائمة مخفيين عشان يدخل في 420px
need('body.nq-focus #nqCallBar .nq-who' in pd and 'data-k="side"' in pd, "تضييق الشريط في وضع التركيز ناقص")
# ===== إصلاح 2.6.2 (تابع — شاشة مكالمة معلقة عند الإطلاق + إنهاء مابيخرجش) =====
# الإطلاق بيفتح اللوحة: حارس في phone-extra.js بيمسح الجلسة اليتيمة (لا جلسة
# حية) وبيرجع scrDial خلال ثانيتين، وhangup بقت بتخرج من الشاشة حتى لو
# مفيش مكالمة فعلية (الأصلية كانت no-op من غير session وبتستنى حدث ended
# ممكن مايجيش)، وshow("scrDial") بقت بتفك الحبسة بدل ما ترجع لشاشة المكالمة.
need(all(x in px for x in ["__nqHangFix", "_forceReset", "__nqHangAt", "__nqHangWrapped", "nqLiveCall"]), "حارس الشاشة المعلقة (hangup + watchdog + علامة المكالمة الحية) ناقص من phone-extra.js")
need("stuckCallCheck" in mj and "setInterval(stuckCallCheck" in mj and "setTimeout(stuckCallCheck" in mj, "الفحص الاحتياطي للشاشة المعلقة ناقص من main.js")
pv = (R / "desktop/preload-view.js").read_text(encoding="utf-8")
need("nqLiveCall" in pv and "liveFlag" in pv, "phoneState لازم تعتمد على جلسة حية (nqLiveCall) مش على الشاشة الظاهرة")
# سكرول لوحة العميل في العمودين بس — في العمود الواحد الشاشة هي اللي بتسكرول
# (السكرول الداخلي كان بيطلع شريط على الشمال جنب صندوق الملاحظة عند 110%)
need("@media (min-width:900px)" in pd and "@media (max-width:899px)" in pd and "overflow:visible" in pd, "سكرول لوحة العميل لازم يتقيد بالعمودين بس")
for b in bad: print("✖", b)
print("ui:", "OK" if not bad else f"{len(bad)} مشكلة"); sys.exit(1 if bad else 0)
