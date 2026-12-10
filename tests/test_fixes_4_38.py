"""اختبارات إصلاحات 4.38: السيرفر مايقفش، صلاحيات التسجيلات، الأداء"""
import asyncio, datetime as dt, json, os, sys, tempfile, threading, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
os.environ["NQ_DATA"] = tempfile.mkdtemp(); os.environ["NQ_CONF"] = tempfile.mkdtemp()
import app as A
from fastapi.testclient import TestClient

def ok(c, m):
    print(("PASS " if c else "FAIL ") + m); assert c, m

# 1) باسورد التحويلة: بيتقري من السنترال مرة واحدة في الدقيقة
calls = []
def fake_query(sql, args=(), database=None):
    calls.append(sql)
    if "FROM sip" in sql:
        return [{"data": "pw101"}] if args[0] == "101" else []
    if "FROM cdr" in sql:
        return [{"calldate": dt.datetime(2026, 11, 29, 10), "recordingfile": "r1.wav",
                 "channel": "PJSIP/101-0001", "dstchannel": "PJSIP/trunk-1"}]
    return []
A.query = fake_query
A.sim_only = lambda: set()
for _ in range(20):
    A.check_ext_password("101", "pw101")
ok(sum("FROM sip" in q for q in calls) == 1, "20 طلب من نفس التحويلة = سؤال واحد للسنترال")
ok(not A.check_ext_password("101", "bad"), "باسورد غلط لسه مرفوض")

# 2) صلاحيات التسجيلات: قائد فريق تاني مايشوفش مكالمة 101
mon = Path(tempfile.mkdtemp()); A.MONITOR = mon
(mon / "2026" / "11" / "29").mkdir(parents=True); (mon / "2026" / "11" / "29" / "r1.wav").write_bytes(b"RIFF")
tok = A.SCOPE.set({"exts": {"202"}, "role": "leader"})
try:
    A.rec_file("123.1"); ok(False, "leader blocked")
except A.HTTPException as e:
    ok(e.status_code == 404, "قائد فريق تاني: التسجيل مش ظاهر (404)")
ok(A.call_detail("123.1")["supNote"] == "", "ملاحظة المدير مش ظاهرة لقائد فريق تاني")
A.SCOPE.reset(tok)
tok = A.SCOPE.set({"exts": {"101"}, "role": "leader"})
ok(A.rec_file("123.1").name == "r1.wav", "قائد فريق 101: التسجيل ظاهر")
A.SCOPE.reset(tok)
ok(A.rec_file("123.1").name == "r1.wav", "المدير: التسجيل ظاهر")

# 3) التسجيل في يوم جنبه (فرق التوقيت) بيتلاقي من غير البحث في كل الفولدرات
(mon / "2026" / "11" / "29" / "r1.wav").rename(mon / "2026" / "11" / "28" / "r1.wav") if (mon / "2026" / "11" / "28").mkdir(parents=True) is None else None
ok(A.rec_file("123.1").parent.name == "28", "التسجيل اتلاقى في اليوم اللي قبله")

# 4) سجل الشريحة: بيتقري من الملف بس لما يتغيّر
A.SIM_INDEX.parent.mkdir(parents=True, exist_ok=True)
A.SIM_INDEX.write_text(json.dumps({"id": "sim-101-1", "ext": "101", "file": ""}) + "\n")
reads = []
orig = A._read_sim_calls
A._read_sim_calls = lambda: (reads.append(1), orig())[1]
for _ in range(10): A.load_sim_calls()
ok(len(reads) == 1, "10 طلبات = قراية واحدة للملف")
with open(A.SIM_INDEX, "a") as fh: fh.write(json.dumps({"id": "sim-101-2", "ext": "101", "file": ""}) + "\n")
ok(len(A.load_sim_calls()) == 2 and len(reads) == 2, "الملف اتغيّر → اتقرى تاني")

c = TestClient(A.app)
# 5) Chart.js من السيرفر
r = c.get("/static/chart.js")
ok(r.status_code == 200 and b"Chart.js v4.4.1" in r.content[:200], "مكتبة الرسوم بتتخدم من السيرفر")
html = (Path(A.HERE) / "static" / "index.html").read_text(encoding="utf-8")
ok("cdnjs" not in html and 'src="static/chart.js"' in html, "اللوحة مابقتش بتجيب من CDN")

# 6) فترة سجل المكالمات ليها حد
tok = A.SCOPE.set(None)
try:
    A.calls(dt.date(2020, 1, 1), dt.date(2026, 1, 1)); ok(False, "range cap")
except A.HTTPException as e:
    ok(e.status_code == 400, "فترة أكبر من سنة مرفوضة")
A.SCOPE.reset(tok)

# 7) الـ AI البطيء مابيوقفش السيرفر: طلب insight بياخد 2 ثانية وفي نفس الوقت /static/chart.js بيرد
os.environ["ANTHROPIC_API_KEY"] = "x"
import types
class Slow:
    def __init__(self, **k): self.messages = self
    def create(self, **k):
        time.sleep(2)
        return types.SimpleNamespace(content=[types.SimpleNamespace(type="text", text='{"ok": 1}')])
sys.modules["anthropic"] = types.SimpleNamespace(Anthropic=Slow)
import httpx
async def both():
    tr = httpx.ASGITransport(app=A.app)
    async with httpx.AsyncClient(transport=tr, base_url="http://t") as cl:
        t0 = time.time()
        slow = asyncio.create_task(cl.post("/app/insight", content=json.dumps({"ext": "101", "password": "pw101", "note": {"summary": "x"}})))
        await asyncio.sleep(0.2)
        fast = await cl.get("/static/chart.js"); t_fast = time.time() - t0
        rs = await slow
        return t_fast, fast.status_code, rs.status_code, rs.text
t_fast, sf, ss, txt = asyncio.run(both())
ok(sf == 200 and t_fast < 1.5, f"السيرفر رد على طلب تاني في {t_fast:.2f} ثانية والـ AI لسه شغال")
ok(ss == 200 and '"ok"' in txt, "تحليل الـ AI خلص صح")
print("ALL OK")
