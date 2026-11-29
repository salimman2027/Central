# NQ Central — السنترال + التليفون + واتساب الشركة

كل المشروع في مكان واحد: السيرفر ولوحة التحكم، وتطبيق الأندرويد، وبرنامج الويندوز، وصفحة التليفون المشتركة.

## الفولدرات

| الفولدر / الملف | إيه هو |
|---|---|
| `server/` | السيرفر (Python / FastAPI) + لوحة التحكم `server/static/index.html` + `install.sh` |
| `app/` | تطبيق الأندرويد (Kotlin) |
| `app/src/main/assets/phone.html` | **شاشة التليفون** — نسخة واحدة بيستخدمها الأندرويد والويب (`/phone/`) والويندوز. عدّلها هنا بس |
| `desktop/` | برنامج الويندوز (Electron). `npm run sync-phone` بينسخ شاشة التليفون من `app/` |
| `docs/` | الأدلة (ربط واتساب، مثال ملف التحديث) |
| `.github/workflows/` | بناء الـ APK تلقائي، وبناء الويندوز يدوي |
| `VERSION` | رقم إصدار السيرفر |
| `CHANGES-*.md` | سجل التعديلات |
| `DEVELOPMENT.md` | دليل التطوير |

## تحديث السيرفر

مرة واحدة على السيرفر:
```bash
echo 'NQ_UPDATE_REPO=https://github.com/ittestnq-spec/NQ-Phone-v2026' | sudo tee -a /etc/nq-calls/env
```
وبعد كده مع كل تحديث:
```bash
sudo nq-update
```
(أول مرة لو `nq-update` القديم لسه بيسحب من ريبو تاني:
`cd /tmp && rm -rf nq && git clone -q https://github.com/ittestnq-spec/NQ-Phone-v2026 nq && sudo bash nq/server/install.sh`)

## تطبيق الأندرويد
أي `push` بيبني الـ APK لوحده: **Actions ← Build APK**، والرابط بيتنشر في **Releases ← latest**.

### على موبايل الموظف
1. ثبّت الـ APK (اسمح بـ "تثبيت من مصادر غير معروفة").
2. وافق على: المايك، الإشعارات، "تجاهل تحسين البطارية"، و"الإشعارات بملء الشاشة".
3. ادخل باسم المستخدم وكلمة السر (أو رقم التحويلة وباسوردها) مرة واحدة.
4. سامسونج: Settings ← Battery ← Background usage limits ← Never sleeping apps ← ضيف **NQ Phone**.
5. متقفلش التطبيق من قايمة التطبيقات المفتوحة (Swipe) — زرار الرجوع بيصغّره بس.

## برنامج الويندوز
- من GitHub: **Actions ← Build Windows ← Run workflow** ← نزّل `NQ-Phone-Windows` (فيه الـ EXE و `latest.json`).
- أو على جهازك (محتاج Node.js 20):
  ```bash
  cd desktop
  npm install
  npm start        # تشغيل للتجربة
  npm run build    # بيطلّع desktop/dist/NQ-Phone-Setup-<version>.exe
  ```
- عشان الموظفين ياخدوا التحديث من جوه البرنامج: ارفع الـ EXE و `latest.json` على Release في ريبو التحديثات
  (`nq-phone-releases`) — العنوان في `desktop/main.js` (`UPDATE_BASE`).

## واتساب الشركة
الدليل في `docs/NQ-WhatsApp-Guide.pdf`. الأوامر على السيرفر:
`sudo nq-setkey whatsapp` (الربط) و `sudo nq-setkey whatsapp-token` (تجديد التوكن).
الفحص من اللوحة: صفحة الواتساب ← 🩺.

## ممنوع يترفع
أي أسرار (توكنات، باسوردات، `env`، `htpasswd`). كلها على السيرفر في `/etc/nq-calls/env` بس.
