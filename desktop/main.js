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

const THEMES = { light: { side: "#151C33", sym: "#C9D1E6", top: "#FFFFFF", topSym: "#1A2238" }, dark: { side: "#0A0F1E", sym: "#C9D1E6", top: "#161D33", topSym: "#C9D1E6" } };
// أزرار الويندوز: على القايمة الغامقة لونها زي القايمة، وفي وضع القايمة المصغّرة (بتبقى تحت الشريط العلوي) لونها زي الشريط العلوي
function ovlOpts() { const t = THEMES[theme], mini = sideW <= 100; return { color: mini ? t.top : t.side, symbolColor: mini ? t.topSym : t.sym, height: mini ? 60 : 44 }; }
function applyOverlay() { try { win && win.setTitleBarOverlay && win.setTitleBarOverlay(ovlOpts()); } catch (e) {} }
let win = null, tray = null, quitting = false, phoneV = null, dashV = null, section = "phone", sideW = 256, topH = 60, theme = "light", noAuto = false;
let callActive = false;

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on("second-instance", () => showWin());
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

// ---------- ثبات وحماية من الأعطال ----------
function logErr(m) { try { require("fs").appendFileSync(path.join(app.getPath("userData"), "nq-errors.log"), new Date().toISOString() + " " + m + "\n"); } catch (e) {} }
process.on("uncaughtException", e => logErr("uncaught " + (e && e.stack || e)));
process.on("unhandledRejection", e => logErr("rejection " + (e && e.stack || e)));
app.whenReady().then(() => {
  const kick = () => [phoneV, dashV].forEach(v => { try { if (v && !v.webContents.isDestroyed()) v.webContents.executeJavaScript("try{window.dispatchEvent(new Event('online'));if(window.NQPhone&&NQPhone.ua&&!NQPhone.ua.isConnected())NQPhone.ua.start();}catch(e){}"); } catch (e) {} });
  try { powerMonitor.on("resume", () => setTimeout(kick, 3000)); powerMonitor.on("unlock-screen", () => setTimeout(kick, 1500)); } catch (e) {}
  setInterval(kick, 60000);
});

// ---------- الشباك والـ views ----------
function mkView(url, kind) {
  const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, "preload-view.js"), contextIsolation: true, sandbox: false, backgroundThrottling: false, spellcheck: false } });
  v.kind = kind; v.setVisible(false);
  const wc = v.webContents;
  wc.setWindowOpenHandler(({ url: u }) => {
    try { if (new URL(u).host === HOST) { wc.loadURL(u); return { action: "deny" }; } } catch (e) {}
    shell.openExternal(u); return { action: "deny" };
  });
  wc.on("will-navigate", (e, u) => { try { const x = new URL(u); if (x.host !== HOST && /^https?:$/.test(x.protocol)) { e.preventDefault(); shell.openExternal(u); } } catch (z) {} });
  wc.on("did-fail-load", (e, code, desc, u, isMain) => {
    if (!isMain || code === -3) return;
    wc.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(
      `<html dir="rtl"><body style="font-family:Segoe UI,Tahoma;text-align:center;padding:90px 20px;color:#47516b;background:#f2f4f9"><div style="font-size:52px">📡</div><h2>مش قادر يوصل للسيرفر</h2><p style="opacity:.7">بيحاول تاني لوحده…</p></body></html>`));
    setTimeout(() => { if (!wc.isDestroyed()) wc.loadURL(url); }, 5000);
  });
  // لو الصفحة وقعت أو علقت: نرجّعها لوحدها من غير ما الموظف يعمل حاجة
  wc.on("render-process-gone", (e, d) => { logErr("render-gone " + (d && d.reason)); if (!wc.isDestroyed()) setTimeout(() => { try { wc.reload(); } catch (z) {} }, 800); });
  wc.on("unresponsive", () => { logErr("unresponsive"); setTimeout(() => { try { if (!wc.isDestroyed()) wc.reload(); } catch (z) {} }, 8000); });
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

function createWin() {
  const cfg = readCfg(); theme = cfg.theme === "dark" ? "dark" : "light"; section = cfg.section === "dash" ? "dash" : "phone";
  win = new BrowserWindow({
    width: 1040, height: 760, minWidth: 880, minHeight: 600, title: "NQ Phone",
    icon: path.join(__dirname, "assets", "icon.png"), autoHideMenuBar: true, backgroundColor: theme === "dark" ? "#0E1322" : "#F2F4F9",
    titleBarStyle: "hidden", titleBarOverlay: ovlOpts(),
    webPreferences: { preload: path.join(__dirname, "preload-shell.js"), contextIsolation: true, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, "shell", "index.html")); hotkeys(win.webContents);
  phoneV = mkView(PHONE_URL, "phone"); dashV = mkView(DASH_URL, "dash");
  win.on("resize", layout); win.on("maximize", layout); win.on("unmaximize", layout);
  win.webContents.on("did-finish-load", () => { setSection(section); setTheme(theme); layout(); send("shell:cfg", { phone: PHONE_URL, dash: DASH_URL, version: app.getVersion() }); });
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

// ---------- التحديث من جوه البرنامج ----------
// بترفع على GitHub Release ملفين بس: latest.json + ملف الـ Setup. كل موظف بيظهرله زرار "تحديث" وبيدوس عليه وخلاص.
const UPDATE_BASE = process.env.NQ_UPDATE || (readCfg().updateUrl || "https://github.com/khaledmahmoudmostafa94-cpu/nq-phone-releases/releases/latest/download/");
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
