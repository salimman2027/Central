"""⏸ إيقاف تحويلة مؤقتًا (موظف مشي / في إجازة طويلة)

المدير من «مستخدمي النظام والفرق» يوقف التحويلة:
- التطبيق واللوحة مايقبلوش دخول بيها (حتى لو الموبايل القديم لسه شايل الباسورد) → التطبيق بيخرج لوحده.
- السنترال: «ممنوع الإزعاج» (DND) على التحويلة → المكالمات الواردة مابترنش عليها.
- في التقارير اسمها بيظهر «⏸ موقوفة» وتاريخ الإيقاف، ومكالماتها القديمة فاضلة زي ما هي.
- قايمة «التحويلات الموقوفة» عشان تدّيها لموظف جديد: «▶️ رجّعها» وبعدين حط اسم الموظف الجديد.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import threading
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

router = APIRouter()
CTX: dict = {"dir": Path("/var/lib/nq-calls"), "asterisk": lambda c: None, "names": lambda: {},
             "scope": lambda: None, "tz": dt.timezone(dt.timedelta(hours=3)), "on_change": lambda: None}
LOCK = threading.Lock()
MSG = "التحويلة دي موقوفة مؤقتًا — كلّم المدير"


def _f() -> Path:
    return Path(CTX["dir"]) / "rep_suspended.json"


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


def is_suspended(ext) -> bool:
    return str(ext) in load()


def _dnd(ext: str, on: bool) -> bool | None:
    """DND في السنترال (نفس اللي FreePBX بيعمله بـ *76) — بيرجّع حالته قبل التغيير"""
    ast = CTX["asterisk"]
    before = ast(f"database get DND {ext}")
    was = bool(before and "YES" in before)
    if on:
        ast(f"database put DND {ext} YES")
        ast(f"devstate change Custom:DND{ext} BUSY")
    else:
        ast(f"database del DND {ext}")
        ast(f"devstate change Custom:DND{ext} NOT_INUSE")
    return was


@router.get("/api/reps/suspended")
def api_list():
    names = CTX["names"]()
    d = load()
    return {"items": [{"ext": e, "at": v.get("at", ""), "name": v.get("name") or names.get(e, ""), "note": v.get("note", "")}
                      for e, v in sorted(d.items(), key=lambda x: int(x[0]) if x[0].isdigit() else 0)]}


@router.put("/api/reps/suspend")
async def api_suspend(request: Request):
    if CTX["scope"]() is not None:
        raise HTTPException(403, "للمدير بس")
    b = await request.json()
    ext = str(b.get("ext") or "").strip()
    if not re.fullmatch(r"\d{2,6}", ext):
        raise HTTPException(400, "رقم تحويلة غلط")
    on = bool(b.get("on"))
    with LOCK:
        d = load()
        if on:
            if ext not in d:
                was = _dnd(ext, True)
                d[ext] = {"at": dt.datetime.now(CTX["tz"]).isoformat(timespec="seconds"),
                          "name": CTX["names"]().get(ext, ""), "note": str(b.get("note") or "").strip()[:200],
                          "dndBefore": bool(was)}
        elif ext in d:
            if not d[ext].get("dndBefore"):   # لو كان عامل DND بنفسه قبل الإيقاف نسيبه زي ما هو
                _dnd(ext, False)
            d.pop(ext)
        _save(d)
    try:
        CTX["on_change"]()
    except Exception:  # noqa: BLE001
        pass
    return {"ok": True, "suspended": on, "ext": ext}
