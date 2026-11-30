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
need("resizable: false" in mj and "SIZES" in mj and "shell:size" in mj, "حجمين الشاشة في الويندوز ناقصين")
need("const live = (NQPhone.liveNote" in ph, "ملاحظة المكالمة لازم تفتح شاشة الملخص")
need("const NQBackCall" in ph and "outMenu()" in ph and "setSinkId" in ph, "رجوع المكالمة / سبيكر الكمبيوتر ناقصين")
need("playRemote(" in ph and 'id="audCard"' in ph and 'id="remoteRaw"' in ph and "micGain()" in ph, "إعدادات جودة الصوت ناقصة")
need("t=.06" not in ph, "بوابة الضوضاء القديمة بتقطع الصوت")
need("async merge()" in ph and "_unconf()" in ph and 'id="confBar"' in ph, "المكالمة الجماعية ناقصة")
tabs = re.findall(r'<nav class="tabbar" id="tabbar">(.*?)</nav>', ph, re.S)[0]
visible = [b for b in re.findall(r"<button[^>]*>", tabs) if "more-item" not in b]
need(len(visible) == 5, f"الشريط لازم 5 تبويبات ظاهرة (لقيت {len(visible)})")
for f in ["desktop/theme/tokens.css", "desktop/theme/phone.css", "desktop/theme/phone-desktop.css", "desktop/shell/shell.css"]:
    s = (R / f).read_text(encoding="utf-8")
    for old in ["4361DE", "7C93FF", "40,72,220", "120,145,255"]:
        need(old.lower() not in s.lower(), f"{f}: لون قديم {old}")
need((R / "desktop/web/phone/phone.html").read_text(encoding="utf-8") == ph, "نسخة الويندوز من phone.html مش متطابقة")
for b in bad: print("✖", b)
print("ui:", "OK" if not bad else f"{len(bad)} مشكلة"); sys.exit(1 if bad else 0)
