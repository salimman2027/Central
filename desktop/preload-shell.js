const { contextBridge, ipcRenderer } = require("electron");
const on = (ch, cb) => ipcRenderer.on(ch, (e, ...a) => cb(...a));
contextBridge.exposeInMainWorld("nqShell", {
  onState: cb => on("shell:state", cb), onSection: cb => on("shell:section", cb), onTheme: cb => on("shell:theme", cb), onCfg: cb => on("shell:cfg", cb),
  nav: (view, id) => ipcRenderer.send("shell:nav", { view, id }), section: s => ipcRenderer.send("shell:section", s),
  theme: t => ipcRenderer.send("shell:theme", t), size: k => ipcRenderer.send("shell:size", k), onSize: cb => on("shell:size", cb), layout: o => ipcRenderer.send("shell:layout", o),
  onPalette: cb => on("shell:palette", cb), overlay: o => ipcRenderer.send("shell:overlay", o), dial: n => ipcRenderer.send("shell:dial", n),
  onUpdate: cb => on("shell:update", cb), onUpdProg: cb => on("shell:updprog", cb), updateInstall: () => ipcRenderer.send("shell:update-install"), updateCheck: (m) => ipcRenderer.send("shell:update-check", !!m),
  click: (view, selector) => ipcRenderer.send("shell:click", { view, selector }), dashLogout: () => ipcRenderer.send("shell:dashLogout"),
});
