// بينسخ شاشة التليفون من app/src/main/assets (المصدر الوحيد) لـ desktop/web/phone قبل التشغيل أو البناء.
// كده phone.html بيتعدّل في مكان واحد بس، والأندرويد والويب والويندوز كلهم بياخدوا نفس النسخة.
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..", "..", "app", "src", "main", "assets");
const DST = path.join(__dirname, "..", "web", "phone");

fs.rmSync(DST, { recursive: true, force: true });
fs.mkdirSync(DST, { recursive: true });
fs.cpSync(SRC, DST, { recursive: true });
console.log("phone page synced:", path.relative(process.cwd(), SRC), "→", path.relative(process.cwd(), DST));
