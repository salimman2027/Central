"""تصليحات ثبات برنامج الويندوز (NQGuard + اللي متفعّل بـ IS_DESK في phone.html)

بيشغّل الكود الحقيقي من phone.html جوه Node على مكالمات متمثّلة (من غير متصفح):
- ترقيم الأرقام (أرضي سعودي) شغال في الويندوز بس
- رسالة «الاتصال بالسنترال اتقطع» بدل «اتلغت قبل ما ترن»، و«لم يرد» لما البرنامج يقفلها بعد RING_MAX
- نغمة الرنين، وقفل المكالمة اللي من غير رد، ورجوع المايك لما محرك الصوت يقف / المايك يتشال / الصوت يقف
- فحص الاتصال بالسنترال: يعيد الدخول لو الخط ميت — وعمره ما يقطع مكالمة شغالة
- الأندرويد والويب (IS_DESK=false): نفس السلوك القديم
"""
import json, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = (ROOT / "app/src/main/assets/phone.html").read_text(encoding="utf-8")
DESK = (ROOT / "desktop/web/phone/phone.html").read_text(encoding="utf-8")


def cut(start, end):
    i = SRC.index(start)
    j = SRC.index(end, i)
    return SRC[i:j]


def main():
    assert SRC == DESK, "desktop/web/phone/phone.html مش متزامن — شغّل node desktop/scripts/sync-web.js"
    for k in ("const IS_DESK = !!window.NQDesk;", "register_expires: IS_DESK ? 120 : 600", "if (IS_DESK) NQGuard.wire(s, this.direction);"):
        assert k in SRC, k
    if not shutil.which("node"):
        print("SKIP (no node)"); return
    js = "\n".join([
        cut("function pbxNumber(n) {", "\n}\n") + "\n}",
        "const NQPhoneProto = {" + cut("  outcome(ev, info, ringAt, userHang) {", "  /* ---- internal ---- */") + "};",
        cut("const NQGuard = {", "if (IS_DESK) NQGuard.start();"),
    ])
    harness = r"""
const out = {}; let IS_DESK = true; const sleep = ms => new Promise(r => setTimeout(r, ms));
const diag = []; const toasts = [];
global.NQDiag = { add: (k, m, d) => diag.push([k, m]) }; global.toast = t => toasts.push(t);
global.store = { get: (k, d) => d }; global.CONFIG = { domain: "pbx" };
const els = { cState: { textContent: "" }, remoteAudio: { srcObject: null, paused: false, play: () => Promise.resolve() }, remoteRaw: {} };
global.$ = id => els[id];
let oscStarted = 0;
class AC { constructor() { this.state = "running"; this.currentTime = 0; this.destination = {}; }
  createGain() { return { gain: { value: 0, setTargetAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  createOscillator() { return { frequency: {}, connect() {}, start() { oscStarted++; }, stop() {} }; } close() {} }
global.window = { AudioContext: AC };
global.addEventListener = () => {}; global.document = { addEventListener() {}, hidden: false };
global.navigator = { onLine: true };
const NQAudio = global.NQAudio = { cons: {}, cur: null, rx: null, rctx: null, _gum: async () => ({ getAudioTracks: () => [mkTrack()], getTracks: () => [] }) };
function mkTrack() { return { kind: "audio", readyState: "live", enabled: true, stop() {} }; }
function mkSession(dir) {
  const h = {}; const sender = { track: mkTrack(), sent: 0, replaced: [], async replaceTrack(t) { this.replaced.push(t); this.track = t; },
    async getStats() { return new Map([["o", { type: "outbound-rtp", kind: "audio", packetsSent: this.sent }]]); } };
  const s = { ended: false, isEnded() { return this.ended; }, on(e, f) { (h[e] = h[e] || []).push(f); }, emit(e, a) { (h[e] || []).forEach(f => f(a)); },
    connection: { getSenders: () => [sender], getStats: async () => new Map([["i", { type: "inbound-rtp", kind: "audio", audioLevel: s.level || 0 }]]) }, sender };
  return s;
}
let logins = 0;
const NQPhone = global.NQPhone = Object.assign({ session: null, callStart: null, held: null, conf: null, muted: false, _ringAt: 0, peer: "0555", direction: "out",
  ext: "105", pass: "x", simOnly: false, hangups: 0,
  hangup() { this.hangups++; this._userHang = true; if (this.session) { this.session.ended = true; this.session.emit("failed", {}); } },
  login() { logins++; } });
""" + js + r"""
Object.assign(NQPhone, NQPhoneProto);
(async () => {
  // ---- الأرقام
  out.landline = [pbxNumber("112345678"), pbxNumber("966112345678"), pbxNumber("00966112345678"), pbxNumber("555123456"), pbxNumber("01012345678")];
  IS_DESK = false; out.landlineWeb = pbxNumber("112345678"); IS_DESK = true;

  // ---- رسائل نتيجة المكالمة
  NQPhone.ua = { isConnected: () => false, _nqDown: Date.now() };
  out.drop = (NQPhone.outcome({ message: { status_code: 487 } }, { cause: "Canceled" }, 0, false) || {}).k;
  out.connErr = (NQPhone.outcome(null, { cause: "Connection Error" }, 0, false) || {}).k;
  NQPhone.ua = { isConnected: () => true, _nqDown: 0 };
  out.cancelNormal = (NQPhone.outcome({ message: { status_code: 487 } }, { cause: "Canceled" }, 0, false) || {}).k;
  NQPhone._nqTimeout = true; out.timeout = (NQPhone.outcome(null, { cause: "Canceled" }, Date.now() - 70000, true) || {}).k; NQPhone._nqTimeout = false;
  IS_DESK = false; NQPhone.ua = { isConnected: () => false, _nqDown: Date.now() };
  out.dropWeb = (NQPhone.outcome({ message: { status_code: 487 } }, { cause: "Canceled" }, 0, false) || {}).k; IS_DESK = true;

  // ---- مكالمة صادرة من غير رنين من الشبكة: نغمة + عدّاد + قفل بعد RING_MAX
  NQGuard.RING_MAX = 3; NQGuard.RINGBACK_AFTER = 0;
  let s = mkSession("out"); NQPhone.session = s; NQPhone.callStart = null; NQPhone.hangups = 0;
  NQGuard.wire(s, "out"); NQGuard.t0 = Date.now() - 1000;
  await NQGuard._tick(); out.toneOn = !!NQGuard.tone && oscStarted > 0; out.stateText = els.cState.textContent;
  NQGuard.t0 = Date.now() - 4000; await NQGuard._tick(); out.timeoutHang = NQPhone.hangups === 1 && NQPhone._nqTimeout === true; out.toneOffAfterEnd = !NQGuard.tone;
  // صوت رنين حقيقي من الشبكة → نسكّت نغمتنا
  s = mkSession("out"); NQPhone.session = s; NQPhone._nqTimeout = false; NQGuard.RING_MAX = 70; NQGuard.wire(s, "out"); NQGuard.t0 = Date.now() - 1000;
  await NQGuard._tick(); const had = !!NQGuard.tone; s.level = 0.3; await NQGuard._tick(); out.earlyStopsTone = had && !NQGuard.tone && s._nqSig.early === 1;
  s.emit("accepted"); out.answerChime = toasts.includes("✅ العميل رد");

  // ---- وسط المكالمة: محرك الصوت وقف → المايك المباشر
  NQPhone.callStart = Date.now(); const raw = mkTrack();
  NQAudio.cur = { raw: { getAudioTracks: () => [raw] }, ctx: { state: "suspended", resume() {} } };
  await NQGuard._micCheck(s); await NQGuard._micCheck(s); await sleep(5);
  out.engineFallback = s.sender.track === raw && diag.some(d => d[0] === "mic_err" && /direct mic/.test(d[1]));
  // المايك اتشال → مايك جديد
  NQAudio.cur = null; s.sender.track.readyState = "ended"; NQGuard.mic.lastFix = 0;
  await NQGuard._micCheck(s); await sleep(5); out.reacquire = s.sender.track !== raw && s.sender.track.readyState === "live";
  // الصوت واقف 6 ثواني وهو مش كاتم → مايك جديد
  NQGuard.mic.lastFix = 0; const before = s.sender.replaced.length;
  for (let i = 0; i < 8; i++) await NQGuard._micCheck(s); await sleep(5); out.stallFix = s.sender.replaced.length > before;
  // كاتم → مابنلمسش حاجة
  NQPhone.muted = true; NQGuard.mic.lastFix = 0; const b2 = s.sender.replaced.length;
  for (let i = 0; i < 8; i++) await NQGuard._micCheck(s); out.mutedUntouched = s.sender.replaced.length === b2; NQPhone.muted = false;

  // ---- فحص الاتصال بالسنترال
  let optFail = null; logins = 0;
  NQPhone.ua = { isConnected: () => true, isRegistered: () => true, sendOptions: (t, b, o) => optFail(o.eventHandlers) };
  optFail = h => h.failed({ originator: "remote", cause: "Not Found" }); NQGuard.health(); NQGuard.health(); out.remoteReplyAlive = logins === 0;
  optFail = h => h.failed({ originator: "system", cause: "Request Timeout" });
  NQPhone.session = s; s.ended = false; NQGuard.health(); NQGuard.health(); out.noReconnectInCall = logins === 0 && NQGuard._pendingReconnect === true;
  NQPhone.session = null; NQGuard.s = s; s.ended = true; NQGuard._stop(); await sleep(1600); out.reconnectAfterCall = logins === 1;
  NQGuard.fails = 0; NQGuard.health(); NQGuard.health(); out.deadLineReconnect = logins === 2;
  NQPhone._authT = 1; NQGuard.health(); NQGuard.health(); out.respectsAuthRetry = logins === 2; NQPhone._authT = 0;
  console.log(JSON.stringify(out));
})().catch(e => { console.log(JSON.stringify({ error: String(e && e.stack || e) })); });
"""
    r = subprocess.run(["node", "-e", harness], capture_output=True, text=True, timeout=60)
    line = (r.stdout.strip().splitlines() or [""])[-1]
    try:
        o = json.loads(line)
    except ValueError:
        print(r.stdout, r.stderr); sys.exit(1)
    if "error" in o:
        print(o["error"]); sys.exit(1)
    exp = {
        "landline": ["0112345678", "0112345678", "0112345678", "0555123456", "00201012345678"],
        "landlineWeb": "112345678",
        "drop": "net", "connErr": "net", "cancelNormal": "cancel", "timeout": "noans", "dropWeb": "cancel",
        "toneOn": True, "timeoutHang": True, "toneOffAfterEnd": True, "earlyStopsTone": True, "answerChime": True,
        "engineFallback": True, "reacquire": True, "stallFix": True, "mutedUntouched": True,
        "remoteReplyAlive": True, "noReconnectInCall": True, "reconnectAfterCall": True, "deadLineReconnect": True, "respectsAuthRetry": True,
    }
    bad = {k: (o.get(k), v) for k, v in exp.items() if o.get(k) != v}
    for k in exp:
        print(("PASS " if k not in bad else "FAIL ") + k + ("" if k not in bad else f"  got={bad[k][0]!r} want={bad[k][1]!r}"))
    assert "بيتصل" in o.get("stateText", ""), o.get("stateText")
    if bad:
        sys.exit(1)
    print("ALL OK")


if __name__ == "__main__":
    main()
