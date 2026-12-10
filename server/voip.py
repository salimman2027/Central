"""رنّة الآيفون والتطبيق مقفول (VoIP push + CallKit)

الآيفون بيقفل التطبيق في الخلفية، فالسنترال مايقدرش يوصله. فبدل كده:
1. تطبيق الآيفون بيبعت توكن VoIP بتاعه هنا مع رقم التحويلة (POST /app/voip-token).
2. التحويلة اللي متفعّل لها الآيفون (sudo nq-ios on 105) بتعدّي في السنترال على nq-ios-wake:
   السنترال بيطلب GET /app/voip-push → السيرفر يبعت push لأبل → التطبيق يصحى ويعرض شاشة المكالمة.
3. التطبيق بيوصل بالسنترال ويقول «جاهز» (POST /app/voip-ready) → السنترال (بيسأل GET /app/voip-wait)
   يبعت المكالمة للتطبيق ومعاها هيدر X-NQ-Push عشان التطبيق يعرف إنها نفس المكالمة اللي ظاهرة.

الإعدادات (sudo nq-setkey apple): NQ_APNS_KEY_ID, NQ_APNS_TEAM_ID, NQ_APNS_TOPIC (الـ Bundle ID)
والمفتاح نفسه في /etc/nq-calls/apns.p8 — مابيتكتبش في أي مكان تاني.

voip-push و voip-wait للسنترال بس (من جوه السيرفر): Apache مابيوصّلهمش من بره،
وكمان بنرفض أي طلب جاي عن طريق Apache (فيه X-Forwarded-For).
"""
from __future__ import annotations

import base64
import json
import os
import re
import threading
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.concurrency import run_in_threadpool

router = APIRouter()
CTX: dict = {"dir": None, "check_ext": None}
LOCK = threading.Lock()
READY: dict[str, float] = {}       # id المكالمة → وقت ما التطبيق قال جاهز
_jwt = {"t": 0.0, "v": "", "k": ""}
_client = {"c": None}
CONF = Path(os.environ.get("NQ_CONF", "/etc/nq-calls"))
TOKEN_RE = re.compile(r"^[0-9a-f]{64,200}$")
ID_RE = re.compile(r"^[\w.\-]{1,80}$")


def _f() -> Path:
    return Path(CTX["dir"]) / "voip.json"


def load() -> dict:
    try:
        d = json.loads(_f().read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(d: dict):
    p = _f()
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, p)


def _local_only(request: Request):
    peer = request.client.host if request.client else ""
    if peer not in ("127.0.0.1", "::1") or request.headers.get("x-forwarded-for"):
        raise HTTPException(403, "local only")


def _cfg() -> dict:
    return {
        "key_id": os.environ.get("NQ_APNS_KEY_ID", "").strip(),
        "team": os.environ.get("NQ_APNS_TEAM_ID", "").strip(),
        "topic": (os.environ.get("NQ_APNS_TOPIC", "").strip() or "sa.nq.phone"),
        "p8": Path(os.environ.get("NQ_APNS_P8", str(CONF / "apns.p8"))),
    }


def configured() -> bool:
    c = _cfg()
    return bool(c["key_id"] and c["team"] and c["p8"].is_file())


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _token_jwt() -> str:
    """توكن الدخول على APNs (ES256) — أبل بتقبله لحد ساعة، بنجدده كل 40 دقيقة"""
    c = _cfg()
    k = f"{c['key_id']}|{c['team']}"
    if _jwt["v"] and _jwt["k"] == k and time.time() - _jwt["t"] < 2400:
        return _jwt["v"]
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
    key = serialization.load_pem_private_key(c["p8"].read_bytes(), password=None)
    now = int(time.time())
    head = _b64(json.dumps({"alg": "ES256", "kid": c["key_id"]}, separators=(",", ":")).encode())
    body = _b64(json.dumps({"iss": c["team"], "iat": now}, separators=(",", ":")).encode())
    der = key.sign(f"{head}.{body}".encode(), ec.ECDSA(hashes.SHA256()))
    r, s = decode_dss_signature(der)
    sig = _b64(r.to_bytes(32, "big") + s.to_bytes(32, "big"))
    _jwt.update(t=time.time(), v=f"{head}.{body}.{sig}", k=k)
    return _jwt["v"]


def _http():
    if _client["c"] is None:
        import httpx
        _client["c"] = httpx.Client(http2=True, timeout=httpx.Timeout(4.0, connect=3.0))
    return _client["c"]


def _send_one(token: str, env: str, payload: dict) -> tuple[int, str]:
    c = _cfg()
    host = "api.sandbox.push.apple.com" if env == "dev" else "api.push.apple.com"
    try:
        r = _http().post(
            f"https://{host}/3/device/{token}",
            content=json.dumps(payload, ensure_ascii=False).encode(),
            headers={
                "authorization": f"bearer {_token_jwt()}",
                "apns-topic": c["topic"] + ".voip",
                "apns-push-type": "voip",
                "apns-priority": "10",
                "apns-expiration": "0",
            },
        )
        reason = ""
        if r.status_code != 200:
            try:
                reason = r.json().get("reason", "")
            except ValueError:
                reason = r.text[:100]
        return r.status_code, reason
    except Exception as e:  # noqa: BLE001
        _client["c"] = None   # الاتصال ممكن يكون اتقفل — نفتح جديد المرة الجاية
        return 0, str(e)[:120]


def push(ext: str, call_id: str, num: str, name: str) -> int:
    """يبعت للأجهزة المسجلة للتحويلة — بيرجع عدد اللي اتبعتلهم فعلاً"""
    devs = load().get(ext) or {}
    if not devs or not configured():
        return 0
    payload = {"id": call_id, "num": num[:40], "name": name[:60], "ext": ext}
    sent, dead = 0, []
    results: dict = {}

    def one(tok, info):
        results[tok] = _send_one(tok, info.get("env", "prod"), payload)

    th = [threading.Thread(target=one, args=(t, i), daemon=True) for t, i in devs.items()]
    for t in th:
        t.start()
    for t in th:
        t.join(5)
    log = []
    for tok, (code, reason) in results.items():
        if code == 200:
            sent += 1
        elif code == 410 or reason in ("BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"):
            dead.append(tok)
        log.append(f"{tok[:8]}:{code}{(' ' + reason) if reason else ''}")
    if dead:
        with LOCK:
            d = load()
            for tok in dead:
                (d.get(ext) or {}).pop(tok, None)
            if ext in d and not d[ext]:
                d.pop(ext)
            _save(d)
    try:
        with open(Path(CTX["dir"]) / "voip.log", "a", encoding="utf-8") as f:
            f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} ext={ext} id={call_id} {' '.join(log)}\n")
    except OSError:
        pass
    return sent


# ---------------- من التطبيق (عن طريق Apache) ----------------

async def _body(request: Request) -> dict:
    try:
        b = json.loads(await request.body())
        return b if isinstance(b, dict) else {}
    except ValueError:
        raise HTTPException(400, "bad request")


@router.post("/app/voip-token")
async def voip_token(request: Request):
    """التطبيق بيسجّل (أو يشيل) توكن الآيفون على التحويلة"""
    b = await _body(request)
    ext, pw = str(b.get("ext", "")), str(b.get("password", ""))
    ok = await run_in_threadpool(CTX["check_ext"], ext, pw)
    if not ok:
        return JSONResponse({"detail": "unauthorized"}, 401)
    tok = str(b.get("token", "")).lower().strip()
    old = str(b.get("old", "")).lower().strip()
    env = "dev" if b.get("env") == "dev" else "prod"
    with LOCK:
        d = load()
        if old and old != tok:   # الموبايل غيّر التحويلة أو التوكن اتجدد
            for e in list(d):
                d[e].pop(old, None)
                if not d[e]:
                    d.pop(e)
        if tok:
            if not TOKEN_RE.match(tok):
                raise HTTPException(400, "bad token")
            for e in list(d):        # التوكن ده مايرنّش غير على تحويلة واحدة
                if e != ext and tok in d[e]:
                    d[e].pop(tok)
                    if not d[e]:
                        d.pop(e)
            devs = d.setdefault(ext, {})
            devs[tok] = {"env": env, "ts": int(time.time()), "app": str(b.get("app", ""))[:40]}
            if len(devs) > 5:        # أقصى 5 أجهزة للتحويلة — الأقدم بيتشال
                for t, _ in sorted(devs.items(), key=lambda x: x[1].get("ts", 0))[:-5]:
                    devs.pop(t)
        _save(d)
    return {"ok": True, "push": configured()}


@router.post("/app/voip-ready")
async def voip_ready(request: Request):
    """التطبيق صحي ووصل بالسنترال — السنترال يقدر يبعت المكالمة"""
    b = await _body(request)
    ext, pw, cid = str(b.get("ext", "")), str(b.get("password", "")), str(b.get("id", ""))
    if not ID_RE.match(cid):
        raise HTTPException(400, "bad id")
    ok = await run_in_threadpool(CTX["check_ext"], ext, pw)
    if not ok:
        return JSONResponse({"detail": "unauthorized"}, 401)
    now = time.time()
    with LOCK:
        for k in [k for k, t in READY.items() if now - t > 120]:
            READY.pop(k, None)
        READY[cid] = now
    return {"ok": True}


# ---------------- من السنترال (محلي بس) ----------------

@router.get("/app/voip-push")
async def voip_push(request: Request, ext: str = "", id: str = "", num: str = "", name: str = ""):
    _local_only(request)
    if not re.fullmatch(r"\d{2,6}", ext) or not ID_RE.match(id):
        return PlainTextResponse("0")
    n = await run_in_threadpool(push, ext, id, re.sub(r"[^\d+*#]", "", num), name)
    return PlainTextResponse(str(n))


@router.get("/app/voip-wait")
async def voip_wait(request: Request, id: str = ""):
    _local_only(request)
    return PlainTextResponse("1" if id in READY else "0")


@router.get("/app/voip-status")
async def voip_status(request: Request):
    """لأمر sudo nq-ios show"""
    _local_only(request)
    d = load()
    return {"configured": configured(), "topic": _cfg()["topic"],
            "devices": {e: len(v) for e, v in d.items()}}
