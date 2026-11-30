import os,sys,tempfile,json,datetime as dt
os.environ["NQ_DATA"]=tempfile.mkdtemp(); os.environ["NQ_CONF"]=tempfile.mkdtemp()
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1] / "server"))
import app as A
from fastapi.testclient import TestClient
A.check_ext_password=lambda e,p: p=="good"
A.DIAG.CTX["check_ext"]=lambda e,p: p=="good"
c=TestClient(A.app)
def ok(c_,m): print(("PASS " if c_ else "FAIL ")+m); assert c_
now=dt.datetime.now(dt.timezone.utc).isoformat()
ev=[{"t":now,"k":"start","m":"Win 2.4.5"},{"t":now,"k":"ws_down","d":{"code":1006}},{"t":now,"k":"call","d":{"dir":"out","dur":60,"q":{"mos":4.2,"rtt":80.5}}},
    {"t":now,"k":"call_bad","m":"RTP Timeout","d":{"q":{"mos":2.1}}},{"t":now,"k":"report","m":"البرنامج علّق"},{"t":now,"k":"evil","m":"x"},
    {"t":"bad-time","k":"freeze","d":{"ms":9000,"nested":{"a":"<b>"}}}]
r=c.post("/app/diag",content=json.dumps({"ext":"101","password":"bad","dev":{"id":"d1","app":"Win 2.4.5"},"events":ev}),headers={"Content-Type":"text/plain"})
ok(r.status_code==401,"wrong password rejected")
r=c.post("/app/diag",content=json.dumps({"ext":"101","password":"good","dev":{"id":"d1","app":"Win 2.4.5"},"events":ev}),headers={"Content-Type":"text/plain"})
ok(r.status_code==200 and r.json()["n"]==6,"stored 6 valid events (unknown kind dropped): %s"%r.text)
ok(c.options("/app/diag").status_code==200,"CORS preflight ok")
ok(c.get("/api/diag/summary").status_code==401,"summary needs dashboard login")
# bypass login: call functions directly
s=A.DIAG.diag_summary(days=1)
row=s["rows"][0]
ok(row["ext"]=="101" and row["calls"]==2 and row["badCalls"]==1,"summary counts calls")
ok(row["mos"]==3.15,"avg MOS %s"%row["mos"])
ok(row["counts"].get("ws_down")==1 and row["counts"].get("freeze")==1,"counts kinds")
ok(s["reports"][0]["m"]=="البرنامج علّق","report listed")
ok(row["devices"][0]["kind"]=="ويندوز","platform detected")
e=A.DIAG.diag_events(ext="101",days=1,problems=1)["events"]
ok(all(x["k"]!="call" for x in e) and len(e)==4,"problems filter %d"%len(e))
big=json.dumps({"ext":"101","password":"good","events":[{"k":"start","m":"x"*400}]*2000})
ok(c.post("/app/diag",content=big).status_code==413,"oversize body rejected")
for i in range(40): r=c.post("/app/diag",content=json.dumps({"ext":"102","password":"good","events":[]}))
ok(r.status_code==429,"rate limited")
print("ALL OK")
