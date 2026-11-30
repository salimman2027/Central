"""صحة الأجهزة: سجل الأعطال اللي بتحصل عند الموظفين

التليفون (ويندوز / أندرويد / ويب) بيسجّل اللي بيحصل: فصل من السنترال، فشل تسجيل، تهنيج الصفحة،
أخطاء JavaScript، وجودة الصوت في كل مكالمة، وبلاغات الموظف نفسه — وبيبعتها هنا كل دقيقتين.
المدير بيشوف ملخص لكل موظف في صفحة «🩺 صحة الأجهزة».

التخزين: DATA/diag/YYYY-MM-DD.jsonl (سطر لكل حدث) — بيتمسح اللي أقدم من 30 يوم.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import threading
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

router = APIRouter()
CTX: dict = {"dir": None, "tz": None, "scope": None, "check_ext": None, "names": None}
LOCK = threading.Lock()
KEEP_DAYS = 30
DAY_CAP = 40 * 1024 * 1024        # حد أقصى لملف اليوم (حماية من سيل)
EXT_RATE: dict = {}               # ext -> [timestamps] (حد لعدد الطلبات)
KINDS = {
    "start", "reg", "unreg", "reg_fail", "ws_down", "ws_up", "call", "call_bad", "ice_fail", "ice_drop",
    "js_err", "freeze", "net_on", "net_off", "mic_err", "report", "sleep", "wake",
    "render_gone", "unresponsive", "responsive", "gpu_gone", "load_fail", "main_err", "mem_high", "reload",
}
# اللي بيتعد «مشكلة» في الملخص
PROBLEM = {"reg_fail", "ws_down", "call_bad", "ice_fail", "js_err", "freeze", "net_off", "mic_err",
           "render_gone", "unresponsive", "gpu_gone", "load_fail", "main_err", "mem_high"}
HDR = {"Access-Control-Allow-Origin": "*"}


def _dir() -> Path:
    p = Path(CTX["dir"]) / "diag"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _today() -> dt.date:
    return dt.datetime.now(CTX["tz"]).date() if CTX.get("tz") else dt.date.today()


def _clip(v, n=300) -> str:
    return re.sub(r"[\x00-\x1f]", " ", str(v if v is not None else ""))[:n]


def _clean_d(d) -> dict:
    """تفاصيل الحدث: أرقام ونصوص قصيرة بس، مستوى واحد أو اتنين"""
    if not isinstance(d, dict):
        return {}
    out = {}
    for k, v in list(d.items())[:20]:
        k = _clip(k, 24)
        if isinstance(v, bool) or v is None:
            out[k] = v
        elif isinstance(v, (int, float)):
            out[k] = round(v, 2) if isinstance(v, float) else v
        elif isinstance(v, dict):
            out[k] = {_clip(a, 24): (round(b, 2) if isinstance(b, float) else b if isinstance(b, (int, bool)) or b is None else _clip(b, 80))
                      for a, b in list(v.items())[:16]}
        else:
            out[k] = _clip(v, 200)
    return out


def _prune():
    cut = _today() - dt.timedelta(days=KEEP_DAYS)
    for f in _dir().glob("*.jsonl"):
        try:
            if dt.date.fromisoformat(f.stem) < cut:
                f.unlink()
        except (ValueError, OSError):
            pass


_last_prune = [0.0]


@router.options("/app/diag")
def diag_opts():
    return JSONResponse({}, headers={**HDR, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type"})


@router.post("/app/diag")
async def app_diag(request: Request):
    """التليفون بيبعت الأحداث اللي اتسجّلت عنده (بالتحويلة وباسوردها)"""
    raw = await request.body()
    if len(raw) > 300_000:
        return JSONResponse({"detail": "كبير"}, 413, headers=HDR)
    try:
        b = json.loads(raw)
        ext, pw = str(b["ext"]), str(b["password"])
        events = b.get("events") or []
        dev = b.get("dev") or {}
        if not isinstance(events, list) or not isinstance(dev, dict):
            raise TypeError
    except (ValueError, KeyError, TypeError):
        return JSONResponse({"detail": "bad request"}, 400, headers=HDR)
    now = time.time()
    if len(EXT_RATE) > 1000:   # تنضيف التحويلات اللي ماعتتش بتبعت
        for k in [k for k, v in EXT_RATE.items() if not v or now - v[-1] > 600]:
            EXT_RATE.pop(k, None)
    EXT_RATE[ext] = [t for t in EXT_RATE.get(ext, []) if now - t < 600]
    if len(EXT_RATE[ext]) >= 30:   # أكتر من 30 طلب في 10 دقايق من نفس التحويلة
        return JSONResponse({"detail": "كتير"}, 429, headers=HDR)
    if not CTX["check_ext"](ext, pw):
        return JSONResponse({"detail": "unauthorized"}, 401, headers=HDR)
    EXT_RATE[ext].append(now)
    devi = {"id": _clip(dev.get("id"), 24), "app": _clip(dev.get("app"), 60)}
    recv = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    lines = []
    for e in events[:250]:
        if not isinstance(e, dict):
            continue
        k = _clip(e.get("k"), 20)
        if k not in KINDS:
            continue
        t = _clip(e.get("t"), 30)
        try:
            dt.datetime.fromisoformat(t.replace("Z", "+00:00"))
        except ValueError:
            t = recv
        lines.append(json.dumps({"t": t, "ext": ext, "dev": devi["id"], "app": devi["app"], "k": k,
                                 "m": _clip(e.get("m")), "d": _clean_d(e.get("d"))}, ensure_ascii=False))
    if lines:
        f = _dir() / f"{_today().isoformat()}.jsonl"
        with LOCK:
            if f.exists() and f.stat().st_size > DAY_CAP:
                return JSONResponse({"ok": True, "dropped": len(lines)}, headers=HDR)
            with open(f, "a", encoding="utf-8") as fh:
                fh.write("\n".join(lines) + "\n")
    if now - _last_prune[0] > 6 * 3600:
        _last_prune[0] = now
        _prune()
    return JSONResponse({"ok": True, "n": len(lines)}, headers=HDR)


def _read(days: int, ext: str | None = None) -> list[dict]:
    days = max(1, min(int(days or 1), KEEP_DAYS))
    t0 = _today()
    sc = CTX["scope"]() if CTX.get("scope") else None
    allowed = set(sc["exts"]) if sc is not None else None
    out = []
    for i in range(days - 1, -1, -1):
        f = _dir() / f"{(t0 - dt.timedelta(days=i)).isoformat()}.jsonl"
        if not f.exists():
            continue
        with open(f, encoding="utf-8") as fh:
            for line in fh:
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if ext and e.get("ext") != ext:
                    continue
                if allowed is not None and e.get("ext") not in allowed:
                    continue
                out.append(e)
    out.sort(key=lambda e: e.get("t", ""))
    return out


def _platform(app: str) -> str:
    a = (app or "").lower()
    return "ويندوز" if a.startswith("win") else "أندرويد" if a.startswith("v") else "آيفون" if "ios" in a or a[:1].isdigit() else "ويب"


@router.get("/api/diag/summary")
def diag_summary(days: int = 1):
    ev = _read(days)
    names = CTX["names"]() if CTX.get("names") else {}
    per: dict = {}
    for e in ev:
        x = per.setdefault(e["ext"], {"ext": e["ext"], "name": names.get(e["ext"], ""), "devices": {}, "last": "",
                                      "counts": {}, "calls": 0, "bad": 0, "mos": [], "reports": [], "errors": []})
        x["last"] = max(x["last"], e.get("t", ""))
        x["devices"][e.get("dev") or "?"] = {"app": e.get("app", ""), "kind": _platform(e.get("app", "")), "last": e.get("t", "")}
        k = e["k"]
        x["counts"][k] = x["counts"].get(k, 0) + 1
        d = e.get("d") or {}
        if k in ("call", "call_bad"):
            x["calls"] += 1
            q = d.get("q") or {}
            if isinstance(q, dict) and isinstance(q.get("mos"), (int, float)):
                x["mos"].append(q["mos"])
            if k == "call_bad":
                x["bad"] += 1
        if k == "report":
            x["reports"].append({"t": e["t"], "m": e.get("m", ""), "app": e.get("app", "")})
        if k in PROBLEM and k not in ("net_off",):
            x["errors"].append({"t": e["t"], "k": k, "m": e.get("m", "")})
    rows = []
    for x in per.values():
        c = x["counts"]
        mos = round(sum(x["mos"]) / len(x["mos"]), 2) if x["mos"] else None
        problems = sum(v for k, v in c.items() if k in PROBLEM)
        # درجة بسيطة: كل ما تقل كل ما الجهاز يحتاج متابعة
        score = 100 - min(100, c.get("ws_down", 0) * 3 + c.get("reg_fail", 0) * 5 + c.get("freeze", 0) * 2
                          + c.get("unresponsive", 0) * 8 + c.get("render_gone", 0) * 10 + c.get("gpu_gone", 0) * 6
                          + c.get("js_err", 0) + x["bad"] * 4 + c.get("ice_fail", 0) * 6 + c.get("mic_err", 0) * 6
                          + (max(0, 3.6 - mos) * 30 if mos is not None else 0))
        rows.append({"ext": x["ext"], "name": x["name"], "last": x["last"],
                     "devices": sorted(x["devices"].values(), key=lambda d: d["last"], reverse=True),
                     "counts": c, "calls": x["calls"], "badCalls": x["bad"], "mos": mos, "problems": problems,
                     "score": round(score), "reports": x["reports"][-5:], "lastErrors": x["errors"][-5:]})
    rows.sort(key=lambda r: (r["score"], r["name"] or r["ext"]))
    reports = sorted([dict(r, ext=x["ext"], name=x["name"]) for x in per.values() for r in x["reports"]],
                     key=lambda r: r["t"], reverse=True)[:30]
    return {"days": days, "rows": rows, "reports": reports, "total": len(ev)}


@router.get("/api/diag/events")
def diag_events(ext: str, days: int = 1, problems: int = 0):
    if not re.fullmatch(r"\d{2,6}", ext or ""):
        raise HTTPException(400, "التحويلة غلط")
    ev = _read(days, ext)
    if problems:
        ev = [e for e in ev if e["k"] in PROBLEM or e["k"] == "report"]
    return {"ext": ext, "events": ev[-400:][::-1]}
