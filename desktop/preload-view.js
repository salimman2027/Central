// بيتحمّل جوه صفحة التليفون وصفحة لوحة التحكم: بيطبّق التصميم الجديد، وبيبلّغ الشباك الرئيسي بالحالة، وبينفّذ أوامر القائمة الجانبية.
const { contextBridge, ipcRenderer, webFrame, clipboard } = require("electron");
const fs = require("fs"), path = require("path");
const KIND = /^\/phone(\/|$)/.test(location.pathname) ? "phone" : (location.protocol.startsWith("http") ? "dash" : "other");
const R = (...p) => path.join(__dirname, ...p);

if (KIND === "phone") {
  contextBridge.exposeInMainWorld("NQDesk", {
    ring: (num) => ipcRenderer.send("nq:ring", String(num || "")),
    callState: (on) => ipcRenderer.send("nq:call", !!on),
    version: () => ipcRenderer.sendSync("nq:version"),
    clip: () => { try { return clipboard.readText(); } catch (e) { return ""; } },
    diag: (ev) => { try { ipcRenderer.send("nq:diag", ev); } catch (e) {} },
    sideMini: (on) => ipcRenderer.send("view:miniside", !!on),
    focusExit: () => ipcRenderer.send("shell:focus", false),
  });
  ipcRenderer.on("nq:focus", (e, on) => { try { document.body.classList.toggle("nq-focus", !!on); } catch (z) {} });
}

function fontCss() {
  const f = (sub, w, range) => { try { const b = fs.readFileSync(R("assets", "fonts", `ibm-plex-sans-arabic-${sub}-${w}-normal.woff2`)).toString("base64");
    return `@font-face{font-family:'IBM Plex Sans Arabic';font-weight:${w};font-style:normal;font-display:swap;src:url(data:font/woff2;base64,${b}) format('woff2');unicode-range:${range}}`; } catch (e) { return ""; } };
  const AR = "U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F", LA = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
  return [400, 500, 600, 700].map(w => f("arabic", w, AR) + f("latin", w, LA)).join("\n");
}
function themeCss() {
  try {
    const tokens = fs.readFileSync(R("theme", "tokens.css"), "utf8");
    let own = fs.readFileSync(R("theme", KIND === "phone" ? "phone.css" : "dashboard.css"), "utf8").replace(/@import[^;]+;/g, "");
    if (KIND === "phone") own += "\n" + fs.readFileSync(R("theme", "phone-desktop.css"), "utf8");
    return fontCss() + "\n" + tokens + "\n" + own;
  } catch (e) { return ""; }
}
function inject() {
  if (KIND === "other") return;
  document.documentElement.setAttribute("data-nq", "1");
  if (document.body) document.body.classList.add("nq-embed");
  let st = document.getElementById("nq-theme");
  if (!st) { st = document.createElement("style"); st.id = "nq-theme"; st.textContent = themeCss(); (document.body || document.documentElement).appendChild(st); }
}
document.addEventListener("DOMContentLoaded", inject);
window.addEventListener("load", () => { inject(); if (KIND === "phone") { try { webFrame.executeJavaScript(fs.readFileSync(R("phone-extra.js"), "utf8")); } catch (e) {} } const st = document.getElementById("nq-theme"); if (st && st.nextElementSibling) st.parentNode.appendChild(st); });

// ---------- الحالة ----------
const $ = (s) => document.querySelector(s), txt = (s) => { const e = $(s); return e ? (e.textContent || "").trim() : ""; };
function phoneState() {
  const on = $(".screen.on"), scr = on ? on.id : "";
  const badges = {}; [["scrLog", "#logBadge"], ["scrStats", "#sBadge"], ["scrPerf", "#pBadge"], ["scrChats", "#waBadge"], ["scrFiles", "#tBadge"], ["scrDial", "#todoBadge"]].forEach(([k, s]) => { const t = txt(s); if (t) badges[k] = t; });
  const wa = $("#waTab"), cw = $("#cwBar");
  /* إصلاح 2.6.2 (شاشة معلقة): «في مكالمة» لازم تعني جلسة SIP حية فعلاً،
     مش مجرد إن شاشة المكالمة ظاهرة — الشاشة ممكن تفضل ظاهرة من جلسة
     يتيمة ماتت من غير إشعار. العلامة data-nq-live-call بيحطها حارس
     phone-extra.js من الجلسة نفسها (NQPhone.session مش منتهية)؛ وقبل
     ما الحارس يشتغل (أول ثانيتين) الشاشة وحدها كافية. */
  const liveFlag = document.body.dataset.nqLiveCall;
  const inCall = liveFlag === "1" || (liveFlag !== "0" && (scr === "scrCall" || scr === "scrIncoming"));
  return { kind: "phone", screen: scr, reg: !!$("#regDot") && !$("#regDot").classList.contains("off"), ext: txt("#whoExt"), st: txt("#whoSt"), badges,
    waHidden: wa ? wa.hidden : true, inCall, ringing: scr === "scrIncoming", callNum: scr === "scrIncoming" ? txt("#inNum") : txt("#cNum"), callState: txt("#cState"),
    waiting: !!(cw && cw.classList.contains("on")), waitNum: txt("#cwNum"), held: !!$("#heldChip.on") };
}
function dashState() {
  const groups = []; const tabs = $(".tabs");
  if (tabs) [...tabs.children].forEach(el => {
    if (el.classList.contains("tab")) groups.push({ label: "", items: [{ p: el.dataset.p, label: el.textContent.trim(), count: "" }] });
    else if (el.classList.contains("tgrp")) {
      const g = { label: (el.querySelector(".tgbtn") ? el.querySelector(".tgbtn").childNodes[0].textContent : "").trim(), items: [] };
      el.querySelectorAll(".tmenu .tab").forEach(t => { const c = t.querySelector(".tcount"); g.items.push({ p: t.dataset.p, label: [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim(), count: c ? c.textContent.trim() : "" }); });
      groups.push(g);
    }
  });
  const act = $(".tab.active");
  return { kind: "dash", locked: document.body.classList.contains("locked") || !!($("#loginWall") && !$("#loginWall").hidden), page: act ? act.dataset.p : "", groups,
    who: txt("#whoBox"), live: txt("#lastUpd"), health: txt("#hlPill"), rep: document.body.classList.contains("rep") };
}
let last = "";
function report() {
  if (KIND === "other" || !document.body) return;
  let st; try { st = KIND === "phone" ? phoneState() : dashState(); } catch (e) { return; }
  const j = JSON.stringify(st); if (j !== last) { last = j; ipcRenderer.send("view:state", st); }
}
setInterval(report, 700);

// ---------- أوامر من القائمة الجانبية ----------
ipcRenderer.on("nq:nav", (e, id) => {
  if (KIND === "phone") {
    const st = phoneState();
    if (id === "scrDial" && st.inCall && st.screen !== "scrDial") { webFrame.executeJavaScript("show(document.getElementById('scrIncoming').classList.contains('on')?'scrIncoming':'scrCall')").catch(() => {}); return; }
    if (id === "scrDial" && st.inCall) { webFrame.executeJavaScript("show('scrCall')").catch(() => {}); return; }
    const b = $(`#tabbar button[data-s="${id}"]`); if (b) b.click();
  } else { const t = $(`.tab[data-p="${id}"]`); if (t) t.click(); }
});
ipcRenderer.on("nq:click", (e, sel) => { const el = $(sel); if (el) el.click(); });

// ---------- التقاط بيانات الدخول (في الذاكرة بس) عشان لوحة التحكم تفتح لوحدها ----------
if (KIND === "phone") {
  const grab = () => { const u = $("#ext"), p = $("#pwd"); if (u && p && u.value.trim() && p.value) ipcRenderer.send("view:creds", { user: u.value.trim(), pass: p.value }); };
  document.addEventListener("click", (e) => { const b = e.target && e.target.closest && e.target.closest("button"); if (b && /signIn/.test(b.getAttribute("onclick") || "")) grab(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target && (e.target.id === "pwd" || e.target.id === "ext")) grab(); }, true);
}
