"""⏸ إيقاف تحويلة: التخزين، DND في السنترال، المدير بس، والرجوع بيرجّع DND زي ما كان"""
import sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import suspend as S  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

cmds, astdb, scope = [], {}, {"v": None}
def ast(c):
    cmds.append(c)
    p = c.split()
    if p[:2] == ["database", "get"]:
        return f"Value: {astdb[p[3]]}" if p[3] in astdb else "Database entry not found."
    if p[:2] == ["database", "put"]:
        astdb[p[3]] = p[4]
    if p[:2] == ["database", "del"]:
        astdb.pop(p[3], None)
    return ""
S.CTX.update(dir=tempfile.mkdtemp(), asterisk=ast, names=lambda: {"201": "Ali"}, scope=lambda: scope["v"])
app = FastAPI(); app.include_router(S.router); c = TestClient(app)
ok = lambda cond, m: print(("PASS " if cond else "FAIL ") + m) or (cond or sys.exit(1))
scope["v"] = {"team"}
ok(c.put("/api/reps/suspend", json={"ext": "201", "on": True}).status_code == 403, "leaders can't suspend")
scope["v"] = None
ok(c.put("/api/reps/suspend", json={"ext": "x", "on": True}).status_code == 400, "bad ext rejected")
ok(c.put("/api/reps/suspend", json={"ext": "201", "on": True}).json()["suspended"], "suspend ok")
ok(S.is_suspended("201") and astdb.get("201") == "YES", "stored + DND on")
it = c.get("/api/reps/suspended").json()["items"]
ok(it and it[0]["ext"] == "201" and it[0]["name"] == "Ali", "listed with previous name")
c.put("/api/reps/suspend", json={"ext": "201", "on": False})
ok(not S.is_suspended("201") and "201" not in astdb, "resume removes DND")
astdb["202"] = "YES"   # الموظف كان عامل DND بنفسه
c.put("/api/reps/suspend", json={"ext": "202", "on": True}); c.put("/api/reps/suspend", json={"ext": "202", "on": False})
ok(astdb.get("202") == "YES", "resume keeps the employee's own DND")
print("ALL OK")
