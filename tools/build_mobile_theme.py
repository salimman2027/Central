#!/usr/bin/env python3
"""يولّد ثيم الموبايل من ثيم الويندوز (desktop/theme) ويحطه جوه phone.html (وبينسخ الخط).
شغّله بعد أي تعديل في desktop/theme:   python tools/build_mobile_theme.py
"""
import re, shutil
from pathlib import Path
R = Path(__file__).resolve().parent.parent
TH = R / "desktop" / "theme"; PH = R / "app/src/main/assets/phone.html"; FONTS = R / "app/src/main/assets/fonts"

def flatten(src):
    """بيفك الـ CSS nesting (عشان WebView القديم على أندرويد): html[..] body { .a{..} &.b{..} }  ->  html[..] body .a{..} html[..] body.b{..}"""
    out, i, n = [], 0, len(src)
    while i < n:
        j = src.find("{", i)
        if j < 0: out.append(src[i:]); break
        head = src[i:j].strip()
        # لاقي الـ } المقابلة
        d, k = 1, j + 1
        while k < n and d:
            d += (src[k] == "{") - (src[k] == "}"); k += 1
        body = src[j + 1:k - 1]
        if "{" in body and head.endswith(" body") or head == "html[data-nqm] body":
            decls, rules, m = [], [], 0
            while m < len(body):
                b = body.find("{", m); sc = body.find(";", m)
                if b >= 0 and (sc < 0 or b < sc):
                    d2, e = 1, b + 1
                    while e < len(body) and d2: d2 += (body[e] == "{") - (body[e] == "}"); e += 1
                    sel = body[m:b].strip(); rules.append((sel, body[b + 1:e - 1])); m = e
                else:
                    seg = body[m:sc + 1 if sc >= 0 else len(body)].strip()
                    if seg: decls.append(seg)
                    m = (sc + 1) if sc >= 0 else len(body)
            if decls: out.append(head + " { " + " ".join(decls) + " }\n")
            for sel, rb in rules:
                full = []
                for part in sel.split(","):
                    part = part.strip()
                    full.append(head + part[1:] if part.startswith("&") else head + " " + part)
                out.append(",".join(full) + " {" + rb + "}\n")
        else:
            out.append(src[i:k])
        i = k
    return "".join(out)

tokens = (TH / "tokens.css").read_text(encoding="utf8")
css = (TH / "phone.css").read_text(encoding="utf8").replace('@import "tokens.css";', "")
# شيل اللي مخصوص للديسكتوب: التابات المخفية، تمدد الشاشات، لوحة الجنب، وتعديلات شاشة الويندوز
css = css.split("/* ===== النسخة الأقوى")[0]
css = re.sub(r"^\s*\.tabbar, #tabbar \{ display:none !important; \}\n", "", css, flags=re.M)
css = re.sub(r"^\s*\.withtabs \{ padding-bottom:0 !important; \}\n", "", css, flags=re.M)
css = re.sub(r"^\s*&\.web \.screen, &\.web\.tabs \.screen, &\.tabs \.screen \{.*\}\n", "", css, flags=re.M)
css = re.sub(r"^\s*\.page, #scrSettings, #scrNote \{.*\}\n", "", css, flags=re.M)
css = css.replace("align-items:center !important; justify-content:center; }", "align-items:flex-end !important; }", 1) if False else css
all_css = (tokens + css).replace("html[data-nq]", "html[data-nqm]")

all_css += """
html[data-nqm] body {
  .page, #scrSettings, #scrNote { padding:18px 16px 98px !important; overflow-y:auto !important; background:transparent !important; }
  .page h2, #scrSettings h2 { font-size:20px; margin:0 0 14px; }
  .kgrid { grid-template-columns:1fr 1fr; }
  .sheet-bg { align-items:flex-end !important; justify-content:center; }
  .sheet { border-radius:22px 22px 0 0 !important; width:100% !important; max-width:520px !important; }
  &.web .screen { background:var(--n-bg) !important; }
  .tabbar { left:10px !important; right:10px !important; bottom:calc(10px + env(safe-area-inset-bottom)) !important; border-radius:22px; background:var(--n-surface) !important; border:1px solid var(--n-line) !important; box-shadow:0 10px 30px -10px rgba(26,34,56,.35) !important; backdrop-filter:none !important; padding:4px; }
  .tabbar button { border-radius:16px; padding:7px 0 8px !important; color:var(--n-muted) !important; text-shadow:none !important; font-size:10px !important; }
  .tabbar button.sel { background:var(--n-pri-soft) !important; color:var(--n-pri-text) !important; font-weight:600; }
  .withtabs { padding-bottom:84px !important; }
  #scrDial .topbar { margin:12px 12px 0; padding:10px 14px; }
  #scrDial > .viaseg, #scrDial > .ibar { margin-left:12px !important; margin-right:12px !important; }
  .display { margin:10px 12px 0; min-height:104px !important; padding:24px 14px 10px !important; }
  .display .num { font-size:clamp(28px,5.2vh,40px) !important; }
  .keypad { --k:min(70px,8.6vh,21vw) !important; margin-top:8px !important; gap:1.2vh 0 !important; }
  .dialrow { padding-bottom:0 !important; margin-top:6px !important; }
  .round { width:min(68px,8.6vh) !important; height:min(68px,8.6vh) !important; }
  .callscr { padding-top:max(48px,env(safe-area-inset-top)) !important; }
  #toast, .toast { bottom:96px !important; }
}
"""
all_css = flatten(all_css)
css_block = "\n  /* ===== NQ UI — تصميم الموبايل (متولّد من desktop/theme بـ tools/build_mobile_theme.py) ===== */\n" + all_css
fonts = ""
for w in (400, 500, 600, 700):
    fonts += f"@font-face{{font-family:'IBM Plex Sans Arabic';font-weight:{w};font-display:swap;src:url(fonts/ibm-plex-sans-arabic-arabic-{w}-normal.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F}}\n"
    fonts += f"@font-face{{font-family:'IBM Plex Sans Arabic';font-weight:{w};font-display:swap;src:url(fonts/ibm-plex-sans-arabic-latin-{w}-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+2000-206F}}\n"
html = PH.read_text(encoding="utf8")
html = re.sub(r"\n<style id=\"nq-ui-mobile\">.*?</style>", "", html, flags=re.S)
html = html.replace("</head>", f'\n<style id="nq-ui-mobile">\n{fonts}{css_block}\n</style>\n</head>', 1)
act = "<script>/* التصميم الجديد: على الموبايل والمتصفح (برنامج الويندوز بيحقن نسخته لوحده) */if(!window.NQDesk)document.documentElement.setAttribute('data-nqm','1');</script>"
if "setAttribute('data-nqm'" not in html:
    html = html.replace("<script>/* تطبيق Flutter", act + "\n<script>/* تطبيق Flutter", 1)
PH.write_text(html, encoding="utf8")
FONTS.mkdir(parents=True, exist_ok=True)
for f in (R / "desktop" / "assets" / "fonts").glob("*.woff2"): shutil.copy(f, FONTS / f.name)
print("mobile theme injected:", len(css_block), "bytes")
