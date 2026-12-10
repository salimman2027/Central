"""فحص سريع قبل أي رفع: Python + JavaScript (جوه صفحات HTML وملفات الويندوز) + سكريبتات bash"""
import glob, re, subprocess, sys, tempfile, ast
from pathlib import Path
R = Path(__file__).resolve().parents[1]
bad = 0
for f in glob.glob(str(R / "server" / "*.py")) + glob.glob(str(R / "dev" / "*.py")):
    try: ast.parse(open(f, encoding="utf-8").read(), f)
    except SyntaxError as e: print("PY ✖", f, e); bad += 1
for f in ["server/static/index.html", "app/src/main/assets/phone.html", "desktop/web/phone/phone.html", "desktop/shell/index.html"]:
    p = R / f
    if not p.exists(): continue
    for i, b in enumerate(re.findall(r"<script(?![^>]*src)[^>]*>(.*?)</script>", p.read_text(encoding="utf-8"), re.S)):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as t: t.write(b)
        r = subprocess.run(["node", "--check", t.name], capture_output=True, text=True)
        if r.returncode: print("JS ✖", f, i, r.stderr[:400]); bad += 1
for f in glob.glob(str(R / "desktop" / "*.js")) + glob.glob(str(R / "desktop" / "scripts" / "*.js")) + glob.glob(str(R / "desktop" / "shell" / "*.js")):
    r = subprocess.run(["node", "--check", f], capture_output=True, text=True)
    if r.returncode: print("JS ✖", f, r.stderr[:400]); bad += 1
for f in glob.glob(str(R / "server" / "*.sh")) + glob.glob(str(R / "*" / "setup.sh")):
    r = subprocess.run(["bash", "-n", f], capture_output=True, text=True)
    if r.returncode: print("SH ✖", f, r.stderr[:400]); bad += 1
a, d = R / "app/src/main/assets/phone.html", R / "desktop/web/phone/phone.html"
if a.read_bytes() != d.read_bytes():
    print("✖ desktop/web/phone/phone.html مش متطابقة مع app/src/main/assets/phone.html — انسخها"); bad += 1
print("syntax:", "OK" if not bad else f"{bad} مشكلة"); sys.exit(1 if bad else 0)
