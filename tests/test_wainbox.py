import hashlib, hmac, json, os, sqlite3, sys, tempfile, threading
from pathlib import Path
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1] / "server"))
os.environ.update(NQ_WA_TOKEN="t", NQ_WA_PHONE_ID="111", NQ_WA_WABA_ID="222", NQ_WA_VERIFY="v", NQ_WA_APP_SECRET="s3cr3t")
d = Path(tempfile.mkdtemp())
# old-schema DB (no opted_out column) to test migration
c = sqlite3.connect(d / "wa_inbox.db")
c.executescript("CREATE TABLE convs(phone TEXT PRIMARY KEY, name TEXT DEFAULT '', ext TEXT DEFAULT '', last_at TEXT DEFAULT '', last_in TEXT DEFAULT '', last_text TEXT DEFAULT '', unread INTEGER DEFAULT 0, admin_unread INTEGER DEFAULT 0);"
                "INSERT INTO convs(phone,name,ext) VALUES('966500000001','old','101');")
c.commit(); c.close()
import wainbox as W
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
assert W.GRAPH.endswith("/v25.0"), W.GRAPH
W.CTX.update(dir=d)
sent = []
def fake_graph(method, path, body=None, raw=None, ctype=""):
    sent.append((method, path, body)); return {"messages": [{"id": f"wamid.{len(sent)}"}], "data": []}
W.graph = fake_graph
_t = threading.Thread
class SyncThread:   # run confirmation sends inline
    def __init__(self, target=None, args=(), daemon=None): self.f, self.a = target, args
    def start(self): self.f(*self.a)
import types
W.threading = types.SimpleNamespace(Thread=SyncThread)
app = FastAPI(); app.include_router(W.router); cl = TestClient(app)
def post(payload, secret="s3cr3t", sig=True):
    raw = json.dumps(payload).encode()
    h = {"content-type": "application/json"}
    if sig: h["x-hub-signature-256"] = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return cl.post("/app/wa-hook", content=raw, headers=h)
def msg(frm, text, name="عميل"):
    return {"entry": [{"changes": [{"value": {"contacts": [{"wa_id": frm, "profile": {"name": name}}],
            "messages": [{"from": frm, "id": "w" + str(len(sent)) + text, "type": "text", "text": {"body": text}}]}}]}]}
ok = True
def check(cond, label):
    global ok; print(("PASS " if cond else "FAIL ") + label); ok &= bool(cond)
# migration
check(W.conv("966500000001")["opted_out"] == "", "migration adds opted_out column")
# signature enforcement
check(post(msg("966511111111", "hi"), sig=False).status_code == 403, "unsigned webhook rejected")
check(post(msg("966511111111", "hi"), secret="wrong").status_code == 403, "bad signature rejected")
check(post(msg("966511111111", "مرحبا", name="x');alert(1)//‮")).status_code == 200, "signed webhook accepted")
check(W.conv("966511111111")["name"] == "x');alert(1)//", "profile name control chars stripped")
# opt-out
n0 = len(sent)
post(msg("966511111111", "  إيقـاف! "))
check(W.opted_out(W.conv("966511111111")), "«إيقاف» opts out (tatweel/punct tolerant)")
check(len(sent) == n0 + 1 and "إيقاف" in sent[-1][2]["text"]["body"], "confirmation sent once")
post(msg("966511111111", "إيقاف"))
check(len(sent) == n0 + 1, "repeat stop does not resend confirmation")
try:
    W.do_send("966511111111", "admin", {"template": {"name": "nq_welcome", "params": ["a"]}}); check(False, "template blocked")
except HTTPException as e:
    check(e.status_code == 409, "template blocked for opted-out")
r = W.do_send("966511111111", "admin", {"text": "رد"}); check(r["id"], "free reply allowed inside window")
post(msg("966511111111", "عايز ألغي الطلب"))
check(W.opted_out(W.conv("966511111111")), "sentence with cancel word doesn't toggle")
post(msg("966511111111", "Start"))
check(not W.opted_out(W.conv("966511111111")), "«start» opts back in")
check(W._conv_out(W.conv("966511111111"), {})["optedOut"] is False, "optedOut exposed in API")
# diag shows secret check
os.environ["NQ_WA_APP_SECRET"] = ""
check(post(msg("966522222222", "hi")).status_code == 403, "no secret configured -> webhook fails closed")
dg = cl.get("/api/wai/diag").json()
check(any(x["name"].startswith("App Secret") and not x["ok"] for x in dg["checks"]), "diag flags missing secret")
print("ALL OK" if ok else "SOME FAILED")
