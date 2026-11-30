// node scripts/make-latest.js dist/NQ-Phone-Setup-2.4.0.exe "ملاحظات النسخة"  → بيطلّع dist/latest.json
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const f = process.argv[2]; if (!f) { console.error("usage: node scripts/make-latest.js <Setup.exe> [notes]"); process.exit(1); }
const m = path.basename(f).match(/(\d+\.\d+\.\d+)/); if (!m) { console.error("اسم الملف لازم يحتوي رقم النسخة"); process.exit(1); }
const sha = crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const out = path.join(path.dirname(f), "latest.json");
fs.writeFileSync(out, JSON.stringify({ version: m[1], file: path.basename(f), sha256: sha, notes: process.argv[3] || "" }, null, 2));
console.log("OK →", out, "\n", fs.readFileSync(out, "utf8"));
