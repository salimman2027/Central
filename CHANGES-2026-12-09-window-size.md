# 2.5.1 — حجم الشاشة حر + زوم (09 ديسمبر 2026)

المشكلة: نافذة الويندوز كانت مقفولة على مقاسين بس (1180×720 و 1440×880)،
`resizable: false` و `maximizable: false`، والحد الأدنى = الأقصى، فكانت واخدة
الشاشة كلها على اللابتوب ومش بتتصغّر بالماوس.

## التعديل
- الشباك بقى حر: `resizable: true` و `maximizable: true` و `fullscreenable: true`،
  والحد الأدنى 1024×640، ومفيش حد أقصى. السحب من الأطراف والتكبير شغالين.
- مقاس مدمج جديد **1024×640**، وزرار الحجم بيلف: مدمج ← صغير ← كبير.
- زوم للمحتوى: **80% / 90% / 100% / 110%**، بيتطبق على التليفون واللوحة
  والقايمة مع بعض، وبيتحفظ في `config.json`.
  - زرار في الشريط العلوي بيعرض النسبة الحالية (100% مثلاً).
  - اختصارات: `Ctrl +` للتكبير، `Ctrl -` للتصغير، `Ctrl 0` للرجوع لـ 100%.
- الزوم والمقاس بيتحفظوا ويرجعوا مع كل تشغيل.

## ملفات متغيرة
- `desktop/main.js` — SIZES و setWinSize و setZoom/applyZoom و hotkeys و createWin
- `desktop/preload-shell.js` — `zoom` و `onZoom`
- `desktop/shell/index.html` — زرار `zoomBtn`
- `desktop/shell/shell.js` — زرار الزوم + أسماء المقاسات
- `desktop/shell/shell.css` — شكل زرار الزوم
- `desktop/package.json` — 2.5.0 ← 2.5.1

## تحقق
- `node --check` على `main.js` و `preload-shell.js` و `shell.js`: OK
- `python3 tests/check_syntax.py`: syntax OK

## ملحوظة
التعديل محلي في نسخة الريبو دي بس، ولم يُرفع على GitHub ولم يُنشر.
للبناء: `cd desktop && npm run dist`، أو ارفع على GitHub و Actions ←
"Windows app" يعمل `NQ-Phone-Setup.exe` في Releases.
