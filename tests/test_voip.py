"""رنّة الآيفون والتطبيق مقفول: تسجيل التوكن، «جاهز»، والأوامر المحلية مقفولة من بره، وتوقيع APNs"""
import base64, json, os, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
tmp = tempfile.mkdtemp()
key = Path(tmp) / "k.p8"
subprocess.run(f"openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out {key}", shell=True, check=True)
os.environ.update(NQ_APNS_KEY_ID="ABCDEFGHIJ", NQ_APNS_TEAM_ID="TEAM123456", NQ_APNS_P8=str(key))
import voip  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from cryptography.hazmat.primitives import hashes, serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec, utils  # noqa: E402

voip.CTX.update(dir=tmp, check_ext=lambda e, p: p == "pw")
app = FastAPI(); app.include_router(voip.router); c = TestClient(app)
ok = lambda cond, msg: print(("PASS " if cond else "FAIL ") + msg) or (cond or sys.exit(1))
tok = "ab" * 32
ok(c.post("/app/voip-token", json={"ext": "105", "password": "x", "token": tok}).status_code == 401, "bad password rejected")
ok(c.post("/app/voip-token", json={"ext": "105", "password": "pw", "token": "zz"}).status_code == 400, "bad token rejected")
ok(c.post("/app/voip-token", json={"ext": "105", "password": "pw", "token": tok}).json()["ok"], "token saved")
c.post("/app/voip-token", json={"ext": "106", "password": "pw", "token": tok})
d = voip.load(); ok("106" in d and "105" not in d, "token moves with the extension (no double ring)")
ok(c.get("/app/voip-push?ext=106&id=x").status_code == 403 and c.get("/app/voip-wait?id=x").status_code == 403, "push/wait are local-only")
j = voip._token_jwt(); h, b, s = j.split(".")
raw = base64.urlsafe_b64decode(s + "=="); pub = serialization.load_pem_private_key(key.read_bytes(), None).public_key()
pub.verify(utils.encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")), f"{h}.{b}".encode(), ec.ECDSA(hashes.SHA256()))
ok(json.loads(base64.urlsafe_b64decode(h + "=="))["kid"] == "ABCDEFGHIJ", "APNs JWT signed correctly")
sent = []
voip._send_one = lambda t, e, p: (sent.append(p) or (200, ""))
ok(voip.push("106", "nq1.2", "0555", "Ali") == 1 and sent[0]["id"] == "nq1.2", "push sent with call id")
voip._send_one = lambda t, e, p: (410, "Unregistered")
voip.push("106", "nq1.3", "", ""); ok("106" not in voip.load(), "dead token removed")
ok(c.post("/app/voip-ready", json={"ext": "105", "password": "pw", "id": "nq1.2"}).json()["ok"] and "nq1.2" in voip.READY, "ready recorded")
print("ALL OK")
