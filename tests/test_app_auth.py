import os, sys, tempfile
os.environ["NQ_DATA"] = tempfile.mkdtemp(); os.environ["NQ_CONF"] = tempfile.mkdtemp()
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1] / "server"))
import app as A
from fastapi import HTTPException
from fastapi.testclient import TestClient
A.query = lambda sql, args=(), **k: [{"data": "goodpass"}]
A.sim_only = lambda: set()
ok = True
def check(c, l):
    global ok; print(("PASS " if c else "FAIL ") + l); ok &= bool(c)
class R:
    def __init__(s, peer, xff=""): s.client = type("c", (), {"host": peer}); s.headers = {"x-forwarded-for": xff} if xff else {}
check(A.client_ip(R("127.0.0.1", "6.6.6.6, 1.2.3.4")) == "1.2.3.4", "behind Apache: last XFF hop used (spoofed first ignored)")
check(A.client_ip(R("9.9.9.9", "6.6.6.6")) == "9.9.9.9", "direct peer: XFF ignored")
# attacker IP locks only itself
tok = A.CLIENT_IP.set("6.6.6.6")
for _ in range(10): A.check_ext_password("101", "bad")
try: A.check_ext_password("101", "bad"); check(False, "attacker locked")
except HTTPException as e: check(e.status_code == 429, "attacker IP locked after 10 fails")
A.CLIENT_IP.reset(tok)
tok = A.CLIENT_IP.set("1.2.3.4")
check(A.check_ext_password("101", "goodpass") is True, "employee on another IP still logs in")
A.CLIENT_IP.reset(tok)
# middleware sets contextvar end-to-end through /api/auth/login rate limiter path
cl = TestClient(A.app)
r = cl.post("/api/auth/login", json={"username": "nobody", "password": "x"}, headers={"x-forwarded-for": "5.5.5.5"})
check(r.status_code == 401, "dashboard login still works (401 for bad creds)")
print("ALL OK" if ok else "SOME FAILED")
