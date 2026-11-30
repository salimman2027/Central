// NQ Phone لويندوز — برنامج واحد: التليفون + لوحة التحكم في شباك واحد بقائمة جانبية.
// التليفون شغّال طول الوقت في الخلفية (عشان المكالمات توصل) حتى وأنت بتتصفح الداشبورد.
const { app, BrowserWindow, WebContentsView, Tray, Menu, shell, session, ipcMain, Notification, nativeImage, protocol, net, powerMonitor } = require("electron");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { spawn } = require("child_process");
const fs = require("fs");
const { pathToFileURL } = require("url");

// ---------- الإعدادات ----------
function readCfg() { try { return JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8")); } catch (e) { return {}; } }
function writeCfg(o) { try { fs.writeFileSync(path.join(app.getPath("userData"), "config.json"), JSON.stringify({ ...readCfg(), ...o })); } catch (e) {} }
const SERVER = process.env.NQ_SERVER || "https://3.89.245.93.sslip.io/phone/";
const ORIGIN = new URL(SERVER).origin, HOST = new URL(SERVER).host;
const PHONE_URL = ORIGIN + "/phone/", DASH_URL = process.env.NQ_DASH || ORIGIN + "/calls/";

const THEMES = { light: { side: "#0F1B2D", sym: "#C9D1E6", top: "#FFFFFF", topSym: "#14202E" }, dark: { side: "#08111C", sym: "#C9D1E6", top: "#13202F", topSym: "#C9D1E6" } };
// أزرار الويندوز: على القايمة الغامقة لونها زي القايمة، وفي وضع القايمة المصغّرة (بتبقى تحت الشريط العلوي) لونها زي الشريط العلوي
function ovlOpts() { const t = THEMES[theme], mini = sideW <= 100; return { color: mini ? t.top : t.side, symbolColor: mini ? t.topSym : t.sym, height: mini ? 64 : 44 }; }
function applyOverlay() { try { win && win.setTitleBarOverlay && win.setTitleBarOverlay(ovlOpts()); } catch (e) {} }
let win = null, tray = null, quitting = false, phoneV = null, dashV = null, section = "phone", sideW = 256, topH = 64, theme = "light", noAuto = false;
let callActive = false;

if (!app.requestSingleInstanceLock()) { app.quit(); }
// الاتصال من الـ CRM: روابط tel: و callto: و nqcall: بتفتح البرنامج (أو بتتبعت للنسخة المفتوحة) والرقم بيتكتب في شاشة الاتصال
function numFromArgs(argv) {
  for (const a of argv || []) {
    const m = /^(?:tel|callto|sip|nqcall):(?:\/\/)?(?:dial\/)?(.+)$/i.exec(String(a).trim());
    if (!m) continue;
    let n = ""; try { n = decodeURIComponent(m[1]); } catch (e) { n = m[1]; }
    n = n.split("@")[0].split("?")[0].replace(/[^\d+*#]/g, "").slice(0, 20);
    if (n.replace(/\D/g, "").length >= 2) return n;
  }
  return "";
}
let pendingDial = "";
function dialFromCrm(n) {
  if (!n) return;
  pendingDial = n;
  if (win) { setSection("phone"); showWin(); }
  const wc = phoneV && phoneV.webContents;
  if (!wc || wc.isDestroyed() || wc.isLoading()) return;   // هيتكتب أول ما صفحة التليفون تخلص تحميل
  pendingDial = "";
  wc.executeJavaScript(`try{show("scrDial");NQHome.fill(${JSON.stringify(n)});const d=document.getElementById("dialNum");d&&d.focus()}catch(e){}`).catch(() => {});
}
app.on("second-instance", (e, argv) => { showWin(); dialFromCrm(numFromArgs(argv)); });
pendingDial = numFromArgs(process.argv);
app.setAppUserModelId("sa.nq.phone");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");

protocol.registerSchemesAsPrivileged([]);

function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// ---------- نسخة التليفون المدمجة (فيها تحسينات الصوت وانتظار المكالمات) بتتخدم على نفس عنوان السيرفر ----------
const WEB = path.join(__dirname, "web", "phone");
function bundledPhone() {
  session.defaultSession.protocol.handle("https", (req) => {
    try {
      const u = new URL(req.url);
      if (u.host === HOST && (u.pathname === "/phone" || u.pathname.startsWith("/phone/"))) {
        let rel = u.pathname.replace(/^\/phone\/?/, "");
        if (!rel || rel === "index.html") rel = "phone.html";
        const f = path.normalize(path.join(WEB, rel));
        if (f.startsWith(WEB) && fs.existsSync(f) && fs.statSync(f).isFile()) {
          if (rel === "phone.html") {
            const html = fs.readFileSync(f, "utf8").replace(/__VER__/g, app.getVersion());
            return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
          }
          return net.fetch(pathToFileURL(f).toString());
        }
      }
    } catch (e) {}
    return net.fetch(req, { bypassCustomProtocolHandlers: true });
  });
}

// لينك من الصفحة: يتفتح بره بس لو نوعه آمن — مش file: ولا أي بروتوكول بيشغّل برامج على الجهاز
const SAFE_EXT = new Set(["http:", "https:", "mailto:", "tel:", "sms:", "whatsapp:"]);
function safeOpen(u) {
  try { const x = new URL(u); if (SAFE_EXT.has(x.protocol)) shell.openExternal(x.toString()); else diag("main_err", "blocked link " + x.protocol); } catch (e) {}
}

// ---------- ثبات وحماية من الأعطال + سجل الأعطال ----------
// كل حدث بيتكتب في %APPDATA%\NQ Phone\logs\YYYY-MM-DD.jsonl (آخر 14 يوم)، وبيتبعت لصفحة التليفون
// اللي بتبعته للسيرفر (لوحة «🩺 صحة الأجهزة»). من قايمة الأيقونة: «فتح فولدر السجلات» و«بلّغ عن مشكلة».
const LOG_DIR = () => path.join(app.getPath("userData"), "logs");
function writeLog(ev) {
  try { fs.mkdirSync(LOG_DIR(), { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR(), new Date().toISOString().slice(0, 10) + ".jsonl"), JSON.stringify(ev) + "\n"); } catch (e) {}
}
function pruneLogs() {
  try { const cut = Date.now() - 14 * 864e5;
    fs.readdirSync(LOG_DIR()).forEach(f => { const p = path.join(LOG_DIR(), f); try { if (fs.statSync(p).mtimeMs < cut) fs.unlinkSync(p); } catch (e) {} }); } catch (e) {}
}
const pendingDiag = [];
// حدث من البرنامج نفسه (مش من الصفحة): يتكتب في الملف ويتبعت للصفحة عشان يوصل للسيرفر
function diag(k, m, d) {
  const ev = { t: new Date().toISOString(), k, m: m ? String(m).slice(0, 300) : "", d: Object.assign({ src: "win" }, d || {}) };
  writeLog(ev); pendingDiag.push(ev); if (pendingDiag.length > 200) pendingDiag.splice(0, pendingDiag.length - 200);
  diagToPage();
}
function diagToPage() {
  const wc = phoneV && phoneV.webContents;
  if (!pendingDiag.length || !wc || wc.isDestroyed() || wc.isLoading() || wc._nqHung) return;
  const evs = pendingDiag.splice(0);
  wc.executeJavaScript(`try{if(window.NQDiag){${JSON.stringify(evs)}.forEach(e=>NQDiag.add(e.k,e.m,e.d,1));true}else false}catch(e){false}`)
    .then(ok => { if (!ok) pendingDiag.unshift(...evs); }).catch(() => pendingDiag.unshift(...evs));
}
function logErr(m) { diag("main_err", m); }
process.on("uncaughtException", e => logErr(String(e && e.stack || e).slice(0, 300)));
process.on("unhandledRejection", e => logErr(String(e && e.stack || e).slice(0, 300)));
app.whenReady().then(() => {
  pruneLogs();
  try { ["nqcall", "callto", "tel"].forEach(p => app.setAsDefaultProtocolClient(p)); } catch (e) {}
  diag("start", "Win " + app.getVersion(), { os: os.release(), ram: Math.round(os.totalmem() / 1048576), cpu: (os.cpus()[0] || {}).model || "" });
  const kick = () => [phoneV, dashV].forEach(v => { try { if (v && !v.webContents.isDestroyed()) v.webContents.executeJavaScript("try{window.dispatchEvent(new Event('online'));if(window.NQPhone&&NQPhone.ua&&!NQPhone.ua.isConnected())NQPhone.ua.start();}catch(e){}"); } catch (e) {} });
  try {
    powerMonitor.on("suspend", () => diag("sleep"));
    powerMonitor.on("resume", () => { diag("wake"); setTimeout(kick, 3000); });
    powerMonitor.on("lock-screen", () => writeLog({ t: new Date().toISOString(), k: "lock" }));
    powerMonitor.on("unlock-screen", () => { writeLog({ t: new Date().toISOString(), k: "unlock" }); setTimeout(kick, 1500); });
  } catch (e) {}
  setInterval(kick, 60000);
  // كارت الشاشة / خدمة الصوت وقعت
  app.on("child-process-gone", (e, d) => { if (d && d.reason !== "clean-exit") diag(d.type === "GPU" ? "gpu_gone" : "render_gone", d.type + " " + d.reason, { code: d.exitCode || 0 }); });
  // الذاكرة كل 10 دقايق في الملف بس، ولو عالية جدًا تتبعت
  setInterval(() => {
    try { const mb = Math.round(app.getAppMetrics().reduce((a, x) => a + ((x.memory && x.memory.workingSetSize) || 0), 0) / 1024);
      writeLog({ t: new Date().toISOString(), k: "mem", d: { mb } });
      if (mb > 1500) diag("mem_high", "", { mb }); } catch (e) {}
  }, 600000);
  setInterval(diagToPage, 15000);
});

// ---------- الشباك والـ views ----------
function mkView(url, kind) {
  const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, "preload-view.js"), contextIsolation: true, sandbox: false, backgroundThrottling: false, spellcheck: false } });
  v.kind = kind; v.setVisible(false);
  const wc = v.webContents;
  wc.setWindowOpenHandler(({ url: u }) => {
    try { const x = new URL(u); if (x.protocol === "https:" && x.host === HOST) { wc.loadURL(u); return { action: "deny" }; } } catch (e) {}
    safeOpen(u); return { action: "deny" };
  });
  // البرنامج مايفتحش جواه غير صفحات السيرفر بتاعنا — أي حاجة تانية تتفتح بره (لو نوعها آمن) أو تترفض
  wc.on("will-navigate", (e, u) => {
    let x = null; try { x = new URL(u); } catch (z) {}
    if (x && x.protocol === "https:" && x.host === HOST) return;
    e.preventDefault(); safeOpen(u);
  });
  wc.on("did-fail-load", (e, code, desc, u, isMain) => {
    if (!isMain || code === -3) return;
    diag("load_fail", kind + " " + desc, { code });
    wc.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(
      `<html dir="rtl"><body style="font-family:Segoe UI,Tahoma;text-align:center;padding:90px 20px;color:#47516b;background:#f4f6f8"><div style="font-size:52px">📡</div><h2>مش قادر يوصل للسيرفر</h2><p style="opacity:.7">بيحاول تاني لوحده…</p></body></html>`));
    setTimeout(() => { if (!wc.isDestroyed()) wc.loadURL(url); }, 5000);
  });
  // لو الصفحة وقعت أو علقت: نرجّعها لوحدها من غير ما الموظف يعمل حاجة
  wc.on("render-process-gone", (e, d) => { diag("render_gone", kind + " " + (d && d.reason), { code: (d && d.exitCode) || 0, call: callActive ? 1 : 0 });
    if (!wc.isDestroyed()) setTimeout(() => { try { wc.reload(); } catch (z) {} }, 800); });
  // علقت: نستنى 20 ثانية. لو رجعت لوحدها خلاص. ولو في مكالمة شغالة مانعملش reload أبدًا (كان بيقطع المكالمة).
  wc.on("unresponsive", () => {
    wc._nqHung = Date.now(); diag("unresponsive", kind, { call: kind === "phone" && callActive ? 1 : 0 });
    clearTimeout(wc._nqHangT);
    const check = () => {
      if (wc.isDestroyed() || !wc._nqHung) return;
      if (kind === "phone" && callActive) { wc._nqHangT = setTimeout(check, 10000); return; }
      diag("reload", kind + " after hang " + Math.round((Date.now() - wc._nqHung) / 1000) + "s");
      wc._nqHung = 0; try { wc.reload(); } catch (z) {}
    };
    wc._nqHangT = setTimeout(check, 20000);
  });
  wc.on("responsive", () => { if (!wc._nqHung) return; const ms = Date.now() - wc._nqHung; wc._nqHung = 0; clearTimeout(wc._nqHangT); diag("responsive", kind, { ms }); });
  if (kind === "phone") wc.on("did-finish-load", () => { setTimeout(diagToPage, 3000); if (pendingDial) setTimeout(() => dialFromCrm(pendingDial), 800); });
  hotkeys(wc);
  wc.on("dom-ready", () => { applyThemeTo(v); layout(); });
  wc.loadURL(url);
  win.contentView.addChildView(v);
  return v;
}

function layout() {
  if (!win) return;
  const b = win.getContentBounds(); const w = b.width, h = b.height;
  const r = { x: 0, y: topH, width: Math.max(0, w - sideW), height: Math.max(0, h - topH) };
  [phoneV, dashV].forEach(v => v && v.setBounds(r));
  applyOverlay();
}
function overlay(on) {
  if (on) { [phoneV, dashV].forEach(v => v && v.setVisible(false)); }
  else { if (phoneV) phoneV.setVisible(section === "phone"); if (dashV) dashV.setVisible(section === "dash"); }
}
function hotkeys(wc) {
  wc.on("before-input-event", (e, i) => {
    if (i.type === "keyDown" && (i.control || i.meta) && i.key.toLowerCase() === "k") { e.preventDefault(); send("shell:palette"); }
  });
}
function setSection(s) {
  section = s === "dash" ? "dash" : "phone"; writeCfg({ section });
  if (phoneV) phoneV.setVisible(section === "phone"); if (dashV) dashV.setVisible(section === "dash");
  const v = section === "phone" ? phoneV : dashV; try { v && v.webContents.focus(); } catch (e) {}
  send("shell:section", section);
}
function send(ch, ...a) { try { win && !win.isDestroyed() && win.webContents.send(ch, ...a); } catch (e) {} }

function applyThemeTo(v) {
  if (!v || v.webContents.isDestroyed()) return;
  v.webContents.executeJavaScript(`(function(){try{localStorage.setItem('nq_theme','${theme}')}catch(e){}document.documentElement.dataset.theme='${theme}';document.documentElement.dataset.themePref='${theme}';})()`).catch(() => {});
}
function setTheme(t) {
  theme = t === "dark" ? "dark" : "light"; writeCfg({ theme });
  [phoneV, dashV].forEach(applyThemeTo);
  applyOverlay();
  send("shell:theme", theme);
  try { dashV && dashV.webContents.executeJavaScript("try{window.refresh&&refresh()}catch(e){}").catch(() => {}); } catch (e) {}
}

/* حجمين بس للشاشة (صغير / كبير) — مش بيتكبّر ويتصغّر بالماوس عشان الشكل يفضل مظبوط */
const SIZES = { small: { w: 1180, h: 720 }, large: { w: 1440, h: 880 } };
let winSize = "small";
function fitSize(k) {
  const { screen } = require("electron");
  const wa = (win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()).workArea;
  const z = SIZES[k] || SIZES.small;
  return { width: Math.min(z.w, wa.width), height: Math.min(z.h, wa.height), wa };
}
function setWinSize(k, save = true) {
  winSize = k === "large" ? "large" : "small"; if (save) writeCfg({ size: winSize });
  if (!win) return;
  const { width, height, wa } = fitSize(winSize), b = win.getBounds();
  let x = Math.round(b.x + (b.width - width) / 2), y = Math.round(b.y + (b.height - height) / 2);
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - width)); y = Math.max(wa.y, Math.min(y, wa.y + wa.height - height));
  win.setResizable(true); win.setMinimumSize(1, 1); win.setBounds({ x, y, width, height }); win.setMinimumSize(width, height); win.setMaximumSize(width, height); win.setResizable(false);
  layout(); send("shell:size", winSize);
}

function createWin() {
  const cfg = readCfg(); theme = cfg.theme === "dark" ? "dark" : "light"; section = cfg.section === "dash" ? "dash" : "phone";
  win = new BrowserWindow({
    width: 1180, height: 720, resizable: false, maximizable: false, fullscreenable: false, title: "NQ Phone",
    icon: path.join(__dirname, "assets", "icon.png"), autoHideMenuBar: true, backgroundColor: theme === "dark" ? "#0B1522" : "#F4F6F8",
    titleBarStyle: "hidden", titleBarOverlay: ovlOpts(),
    webPreferences: { preload: path.join(__dirname, "preload-shell.js"), contextIsolation: true, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, "shell", "index.html")); hotkeys(win.webContents);
  phoneV = mkView(PHONE_URL, "phone"); dashV = mkView(DASH_URL, "dash");
  win.on("resize", layout); win.on("maximize", layout); win.on("unmaximize", layout);
  setWinSize(cfg.size === "large" ? "large" : "small", false);
  win.webContents.on("did-finish-load", () => { setSection(section); setTheme(theme); layout(); send("shell:cfg", { phone: PHONE_URL, dash: DASH_URL, version: app.getVersion() }); send("shell:size", winSize); });
  win.on("close", (e) => {
    if (!quitting) {
      e.preventDefault(); win.hide();
      if (!app._hintShown && Notification.isSupported()) { app._hintShown = true;
        new Notification({ title: "NQ Phone لسه شغّال", body: "البرنامج في الأيقونة جنب الساعة وهيرن لما تيجي مكالمة. للخروج: كليك يمين على الأيقونة ← خروج." }).show(); }
    }
  });
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "assets", "tray.png")));
  tray.setToolTip("NQ Phone — متصل بالسنترال");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "افتح NQ Phone", click: () => { setSection("phone"); showWin(); } },
    { label: "افتح لوحة التحكم", click: () => { setSection("dash"); showWin(); } },
    { label: "إعادة تحميل", click: () => { phoneV && phoneV.webContents.reload(); dashV && dashV.webContents.reload(); } },
    { type: "separator" },
    { label: "📣 بلّغ عن مشكلة", click: () => { setSection("phone"); showWin(); try { phoneV.webContents.executeJavaScript("try{NQDiag.openReport()}catch(e){}"); } catch (e) {} } },
    { label: "📂 فتح فولدر السجلات", click: () => { try { fs.mkdirSync(LOG_DIR(), { recursive: true }); } catch (e) {} shell.openPath(LOG_DIR()); } },
    { type: "separator" },
    { label: "يشتغل مع تشغيل الويندوز", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked, args: ["--hidden"] }) },
    { type: "separator" },
    { label: "خروج", click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on("click", showWin);
}

// ---------- دخول واحد: نفس بيانات التليفون تفتح لوحة التحكم ----------
async function dashLogin(user, pass) {
  if (noAuto || !user || !pass) return;
  try {
    const r = await session.defaultSession.fetch(DASH_URL + "api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: user, password: pass, remember: true }), credentials: "include" });
    if (r.ok && dashV) dashV.webContents.reload();
  } catch (e) {}
}

app.whenReady().then(() => {
  const ok = (wc, perm) => { try { return new URL(wc.getURL()).host === HOST && ["media", "notifications", "clipboard-read", "clipboard-sanitized-write", "fullscreen"].includes(perm); } catch (e) { return false; } };
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(ok(wc, perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ok(wc, perm));
  bundledPhone();
  if (!app.getLoginItemSettings().wasOpenedAtLogin && process.argv.indexOf("--hidden") < 0 && !fs.existsSync(path.join(app.getPath("userData"), ".nq-login"))) {
    app.setLoginItemSettings({ openAtLogin: true, args: ["--hidden"] });
    try { fs.writeFileSync(path.join(app.getPath("userData"), ".nq-login"), "1"); } catch (e) {}
  }
  createWin(); createTray();
  if (process.argv.includes("--hidden")) win.once("ready-to-show", () => win.hide());
});

// ---------- IPC ----------
ipcMain.on("shell:layout", (e, o) => { if (o.side) sideW = o.side; if (o.top) topH = o.top; layout(); });
ipcMain.on("shell:section", (e, s) => setSection(s));
ipcMain.on("shell:overlay", (e, on) => overlay(!!on));
ipcMain.on("shell:dial", (e, n) => {
  const num = String(n || "").replace(/[^\d+*#]/g, ""); if (!num || !phoneV) return;
  setSection("phone"); overlay(false);
  phoneV.webContents.executeJavaScript(`try{show('scrDial');document.getElementById('dialNum').textContent=${JSON.stringify(num)};NQPhone.call(${JSON.stringify(num)})}catch(e){}`).catch(() => {});
});
ipcMain.on("shell:theme", (e, t) => setTheme(t));
ipcMain.on("shell:size", (e, k) => setWinSize(k === "toggle" ? (winSize === "large" ? "small" : "large") : k));
ipcMain.on("shell:nav", (e, o) => {
  setSection(o.view); const v = o.view === "dash" ? dashV : phoneV;
  if (v && o.id) v.webContents.send("nq:nav", o.id);
});
ipcMain.on("shell:click", (e, o) => { const v = o.view === "dash" ? dashV : phoneV; v && v.webContents.send("nq:click", o.selector); });
ipcMain.on("shell:dashLogout", async () => {
  noAuto = true;
  try { await session.defaultSession.fetch(DASH_URL + "api/auth/logout", { method: "POST", credentials: "include" }); } catch (e) {}
  dashV && dashV.webContents.reload();
});
ipcMain.on("view:state", (e, st) => { if (st.kind === "phone") callActive = !!st.inCall; send("shell:state", st); });
ipcMain.on("view:creds", (e, c) => { noAuto = false; setTimeout(() => dashLogin(c.user, c.pass), 1500); });
ipcMain.on("nq:ring", () => { setSection("phone"); showWin(); if (win) { win.setAlwaysOnTop(true); win.flashFrame(true); setTimeout(() => win && win.setAlwaysOnTop(false), 3000); } });
ipcMain.on("nq:call", (e, on) => { if (win) { win.flashFrame(false); tray && tray.setToolTip(on ? "NQ Phone — في مكالمة" : "NQ Phone — متصل بالسنترال"); } });
ipcMain.on("nq:version", (e) => { e.returnValue = app.getVersion(); });
ipcMain.on("nq:diag", (e, ev) => { if (ev && typeof ev === "object" && typeof ev.k === "string") writeLog({ t: String(ev.t || new Date().toISOString()).slice(0, 30), k: ev.k.slice(0, 20), m: String(ev.m || "").slice(0, 300), d: ev.d, from: "page" }); });

// ---------- التحديث من جوه البرنامج ----------
// بترفع على GitHub Release ملفين بس: latest.json + ملف الـ Setup. كل موظف بيظهرله زرار "تحديث" وبيدوس عليه وخلاص.
const UPDATE_BASE = process.env.NQ_UPDATE || (readCfg().updateUrl || "https://github.com/ittestnq-spec/NQ-Phone-v2026/releases/latest/download/");
let updInfo = null, updBusy = false;
const vnum = (v) => String(v || "0").split(".").map((x) => parseInt(x, 10) || 0);
const newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; };
const sendUpd = (o) => { try { win.webContents.send("shell:updprog", o); } catch (e) {} };
async function checkUpdate(manual) {
  if (updBusy) return;
  if (manual) sendUpd({ state: "checking" });
  try {
    const r = await session.defaultSession.fetch(UPDATE_BASE + "latest.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (j && j.version && j.file && /^[\w.\- ]+\.exe$/i.test(j.file) && j.sha256 && newer(j.version, app.getVersion())) {
      updInfo = j; win && win.webContents.send("shell:update", { version: j.version, notes: j.notes || "" });
      if (manual) installUpdate();
    } else if (manual) sendUpd({ state: "uptodate" });
  } catch (e) { if (manual) sendUpd({ error: "مقدرش أوصل لسيرفر التحديثات — اتأكد من النت وجرّب تاني" }); }
}
ipcMain.on("shell:update-check", (e, manual) => checkUpdate(!!manual));
ipcMain.on("shell:update-install", () => installUpdate());
async function installUpdate() {
  if (!updInfo || updBusy) return; updBusy = true;
  const send = sendUpd;
  try {
    const r = await session.defaultSession.fetch(UPDATE_BASE + encodeURIComponent(updInfo.file), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const total = +r.headers.get("content-length") || 0, hash = crypto.createHash("sha256"), chunks = []; let got = 0;
    const rd = r.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(Buffer.from(value)); hash.update(value); got += value.length; send({ pct: total ? Math.round(got * 100 / total) : 0 }); }
    if (hash.digest("hex").toLowerCase() !== String(updInfo.sha256).toLowerCase()) throw new Error("الملف مش سليم (sha256)");
    const f = path.join(os.tmpdir(), "NQ-Phone-Update-" + updInfo.version + ".exe");
    fs.writeFileSync(f, Buffer.concat(chunks), { mode: 0o755 });
    send({ done: true });
    const ch = spawn(f, ["/S", "/R"], { detached: true, stdio: "ignore" });
    ch.on("error", (e) => { updBusy = false; send({ error: "مقدرش يشغّل المثبّت: " + e.message }); });
    ch.on("spawn", () => { ch.unref(); setTimeout(() => { quitting = true; app.quit(); }, 600); });
  } catch (e) { updBusy = false; send({ error: String(e.message || e) }); }
}
app.whenReady().then(() => { setTimeout(checkUpdate, 15000); setInterval(checkUpdate, 30 * 60 * 1000); });


app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => { /* بيفضل شغّال في الأيقونة */ });
