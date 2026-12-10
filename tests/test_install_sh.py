"""install.sh: مع set -euo pipefail أي grep مالقاش حاجة بيوقّف التحديث كله من غير رسالة —
لازم كل $(grep ...) يبقى معاه || true، والسطر بتاع NQ_HOST يشتغل من غير ما يكون موجود في env"""
import pathlib, re, subprocess, sys
R = pathlib.Path(__file__).resolve().parent.parent
sh = (R / "server/install.sh").read_text(encoding="utf-8")
bad = [l for l in sh.splitlines() if re.search(r"\$\(grep", l) and "|| true" not in l]
for l in bad: print("✖ grep من غير || true:", l.strip()[:120])
line = next(l for l in sh.splitlines() if l.startswith("HOST=${NQ_HOST"))
fb = next(l for l in sh.splitlines() if l.startswith("HOST=${HOST"))
r = subprocess.run(["bash", "-c", "set -euo pipefail\n" + line.replace("/etc/nq-calls/env", "/tmp/nq-no-such-env") + "\n" + fb + '\necho "H=$HOST"'], capture_output=True, text=True)
ok = r.returncode == 0 and "H=3.89.245.93.sslip.io" in r.stdout
print("NQ_HOST من غير env:", "OK" if ok else f"✖ وقف ({r.returncode}) {r.stderr[:200]}")
r2 = subprocess.run(["bash", "-n", str(R / "server/install.sh")], capture_output=True, text=True)
print("bash -n:", "OK" if r2.returncode == 0 else r2.stderr)
sys.exit(1 if bad or not ok or r2.returncode else 0)
