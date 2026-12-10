// بينسخ صفحة التليفون (app/src/main/assets) جوه البرنامج عشان يشتغل بالتحسينات من غير ما تحتاج تحدّث السيرفر
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "..", "app", "src", "main", "assets"), dst = path.join(__dirname, "..", "web", "phone");
fs.rmSync(dst, { recursive: true, force: true }); fs.mkdirSync(dst, { recursive: true });
fs.cpSync(src, dst, { recursive: true });
console.log("phone web synced →", dst);
