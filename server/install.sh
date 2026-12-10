#!/usr/bin/env bash
# تركيب / تحديث لوحة مكالمات NQ على سيرفر السنترال (FreePBX على Debian)
# بيتشغّل من GitHub Actions أوتوماتيك، أو يدويًا:  sudo bash install.sh
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
APP=/opt/nq-calls
CONF=/etc/nq-calls
DATA=/var/lib/nq-calls
# اسم السيرفر: NQ_HOST في /etc/nq-calls/env (لو اتنقلنا لدومين الشركة) وإلا الاسم الحالي
HOST=${NQ_HOST:-$(grep -s '^NQ_HOST=' /etc/nq-calls/env | tail -1 | cut -d= -f2- || true)}
HOST=${HOST:-3.89.245.93.sslip.io}
RUN_USER=asterisk

# أسرار جاية من GitHub (بتتمسح بعد القراية)
if [[ -f /tmp/nq-secrets.env ]]; then set -a; . /tmp/nq-secrets.env; set +a; rm -f /tmp/nq-secrets.env; fi

# تركيب يدوي من غير GitHub secrets: يسأل عن الباسورد والمفتاح لو مش موجودين
if [[ -t 0 ]]; then
  if [[ -z "${NQ_DASH_PASSWORD:-}" && ! -f /etc/nq-calls/htpasswd ]]; then
    read -rsp "اختار باسورد للوحة المكالمات (user: admin): " NQ_DASH_PASSWORD; echo
  fi
  if [[ -z "${ANTHROPIC_API_KEY:-}" ]] && ! grep -q '^ANTHROPIC_API_KEY=.\+' /etc/nq-calls/env 2>/dev/null; then
    read -rsp "الصق مفتاح Anthropic API (أو Enter للتخطي): " ANTHROPIC_API_KEY; echo
  fi
fi

echo "== packages"
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq python3-venv python3-pip apache2-utils >/dev/null

echo "== app files"
mkdir -p "$APP" "$CONF" "$DATA/analysis"
cp -r "$SRC"/app.py "$SRC"/files_api.py "$SRC"/rubric.py "$SRC"/taxonomy.py "$SRC"/appointments.py "$SRC"/ownership.py "$SRC"/rep_portal.py "$SRC"/training.py "$SRC"/ops.py "$SRC"/targets.py "$SRC"/todo.py "$SRC"/remotedial.py "$SRC"/goals.py "$SRC"/opening.py "$SRC"/suspend.py "$SRC"/voip.py "$SRC"/diag.py "$SRC"/workcal.py "$SRC"/wa.py "$SRC"/eng.py "$SRC"/wainbox.py "$SRC"/analyzer.py "$SRC"/requirements.txt "$SRC"/static "$APP"/
[[ -f "$CONF/reps.json" ]] || cp "$SRC/reps.example.json" "$CONF/reps.json"
VER="$(cat "$SRC/../VERSION" 2>/dev/null || echo "?")"
echo "$VER" > "$APP/VERSION" 2>/dev/null || true
sed -i "s/__VER__/$VER/g" "$APP/static/index.html"
echo "   version: $VER"
chown -R "$RUN_USER:$RUN_USER" "$DATA"

# نسخة اللابتوب من التليفون (نفس صفحة التطبيق) على https://HOST/phone/
if [[ -d "$SRC/../app/src/main/assets" ]]; then
  rm -rf "$APP/phone"; cp -r "$SRC/../app/src/main/assets" "$APP/phone"
  sed -i "s/__VER__/$(cat "$SRC/../VERSION" 2>/dev/null)/g" "$APP/phone/phone.html"
  cp "$APP/phone/phone.html" "$APP/phone/index.html"
fi

echo "== python env"
[[ -x "$APP/venv/bin/python" ]] || python3 -m venv "$APP/venv"
NEWHASH=$(sha256sum "$APP/requirements.txt" | cut -d' ' -f1)
if [[ "$(cat "$APP/.req-hash" 2>/dev/null)" != "$NEWHASH" ]]; then
  "$APP/venv/bin/pip" install -q --upgrade pip
  "$APP/venv/bin/pip" install -q -r "$APP/requirements.txt"
  echo "$NEWHASH" > "$APP/.req-hash"
fi

echo "== settings"
touch "$CONF/env"; chmod 600 "$CONF/env"
setkv() { grep -q "^$1=" "$CONF/env" && sed -i "s|^$1=.*|$1=$2|" "$CONF/env" || echo "$1=$2" >> "$CONF/env"; }
MEM_GB=$(awk '/MemTotal/ {printf "%d", $2/1024/1024}' /proc/meminfo)
MEM_MB=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo)
CUR_MODEL=$(sed -n 's/^NQ_WHISPER_MODEL=//p' "$CONF/env")
# النموذج الأدق اللي الرام يستحمله (المختار يدويًا غير base/small بيفضل زي ما هو)
if [[ -z "$CUR_MODEL" || "$CUR_MODEL" == base || "$CUR_MODEL" == small ]]; then
  setkv NQ_WHISPER_MODEL "$([[ $MEM_MB -ge 2800 ]] && echo large-v3-turbo || echo small)"
fi
echo "   RAM: ${MEM_MB}MB — speech model: $(sed -n 's/^NQ_WHISPER_MODEL=//p' "$CONF/env")"
setkv NQ_AI_OUT "$DATA/analysis"
setkv HF_HOME "$DATA/models"
ANTHROPIC_API_KEY=$(printf '%s' "${ANTHROPIC_API_KEY:-}" | tr -d '[:space:]')
[[ -n "${ANTHROPIC_API_KEY:-}" ]] && setkv ANTHROPIC_API_KEY "$ANTHROPIC_API_KEY"
chown root:"$RUN_USER" "$CONF/env"; chmod 640 "$CONF/env"

echo "== service"
cat > /etc/systemd/system/nq-calls.service <<EOF
[Unit]
Description=NQ Calls dashboard
After=network.target mariadb.service

[Service]
User=$RUN_USER
Group=$RUN_USER
WorkingDirectory=$APP
EnvironmentFile=$CONF/env
ExecStart=$APP/venv/bin/uvicorn app:app --host 127.0.0.1 --port 8090 --root-path /calls
Restart=always
Nice=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q nq-calls
systemctl restart nq-calls

# المرحلة 2 (تحليل تسجيلات المكالمات): NQ_PHASE2=1 bash install.sh  (بيتفتكر بعد كده)
[[ "${NQ_PHASE2:-}" == 1 ]] && touch "$CONF/phase2"
[[ -f "$CONF/phase2" ]] && NQ_PHASE2=1
# لو faster-whisper متركّب قبل كده يبقى المرحلة 2 شغالة
"$APP/venv/bin/python" -c "import faster_whisper" 2>/dev/null && { NQ_PHASE2=1; touch "$CONF/phase2"; }
if [[ "${NQ_PHASE2:-}" == 1 ]]; then
  echo "== phase 2: call-recording analysis"
  apt-get install -y -qq ffmpeg >/dev/null
  # مساحة swap احتياطي عشان نموذج الصوت ميزاحمش السنترال على الرام
  if ! swapon --show | grep -q . && [[ $MEM_MB -lt 6000 ]]; then
    if fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile; then
      grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
      echo "   swap: 2G added"
    fi
  fi
  "$APP/venv/bin/pip" install -q -r "$SRC/requirements-phase2.txt"
  cat > /etc/cron.d/nq-calls <<EOF
30 1 * * * $RUN_USER set -a; . $CONF/env; nice -n 19 $APP/venv/bin/python $APP/analyzer.py --yesterday >> $DATA/nightly.log 2>&1
0 3 * * 6 $RUN_USER set -a; . $CONF/env; nice -n 19 $APP/venv/bin/python $APP/analyzer.py --last-week >> $DATA/weekly.log 2>&1
EOF
fi

echo "== web (https://$HOST/calls)"
if [[ -n "${NQ_DASH_PASSWORD:-}" ]]; then
  htpasswd -bcB "$CONF/htpasswd" admin "$NQ_DASH_PASSWORD" 2>/dev/null
fi
[[ -f "$CONF/htpasswd" ]] || { echo "!! no dashboard password set (NQ_DASH_PASSWORD)"; exit 1; }
# FreePBX بيشغّل Apache بيوزر asterisk مش www-data
WEB_USER=$(ps -o user= -C apache2 2>/dev/null | grep -v '^root' | head -1 || true)
WEB_GROUP=$( [[ -n "$WEB_USER" ]] && id -gn "$WEB_USER" 2>/dev/null || true )
WEB_GROUP=${WEB_GROUP:-www-data}
echo "   apache group: $WEB_GROUP"
chown root:"$WEB_GROUP" "$CONF/htpasswd"; chmod 660 "$CONF/htpasswd"   # السيرفر بيضيف يوزرات قادة الفرق

CERT=/etc/asterisk/keys/integration/certificate.pem
KEY=/etc/asterisk/keys/integration/webserver.key
[[ -f "/etc/asterisk/keys/$HOST.crt" ]] && { CERT="/etc/asterisk/keys/$HOST.crt"; KEY="/etc/asterisk/keys/$HOST.key"; }
[[ -f "/etc/asterisk/keys/$HOST.pem" ]] && CERT="/etc/asterisk/keys/$HOST.pem"

a2enmod -q ssl proxy proxy_http proxy_wstunnel headers rewrite >/dev/null
a2dissite -q nq-wss >/dev/null 2>&1 || true
cat > /etc/apache2/sites-available/nq-calls.conf <<EOF
<VirtualHost *:443>
  ServerName $HOST
  SSLEngine on
  SSLCertificateFile    $CERT
  SSLCertificateKeyFile $KEY

  # تليفون المتصفح على 443 (لو شبكة بتقفل 8089)
  SSLProxyEngine on
  SSLProxyVerify none
  SSLProxyCheckPeerName off
  SSLProxyCheckPeerCN off
  ProxyPass        /ws      wss://127.0.0.1:8089/ws
  ProxyPassReverse /ws      wss://127.0.0.1:8089/ws

  # التطبيق بيبعت ملخص المكالمة هنا (بيتحقق برقم التحويلة وباسوردها)
  ProxyPass        /calls-app/notes http://127.0.0.1:8090/app/notes
  ProxyPassReverse /calls-app/notes http://127.0.0.1:8090/app/notes
  # مشاركة الملفات بين الموظفين + اللينكات العامة
  ProxyPass        /calls-app/files http://127.0.0.1:8090/app/files timeout=600
  ProxyPassReverse /calls-app/files http://127.0.0.1:8090/app/files
  ProxyPass        /calls-app/f/ http://127.0.0.1:8090/app/f/
  ProxyPassReverse /calls-app/f/ http://127.0.0.1:8090/app/f/
  ProxyPass        /calls-app/upload http://127.0.0.1:8090/app/upload timeout=300
  ProxyPassReverse /calls-app/upload http://127.0.0.1:8090/app/upload
  ProxyPass        /calls-app/insight http://127.0.0.1:8090/app/insight
  ProxyPassReverse /calls-app/insight http://127.0.0.1:8090/app/insight
  ProxyPass        /calls-app/owner http://127.0.0.1:8090/app/owner
  ProxyPassReverse /calls-app/owner http://127.0.0.1:8090/app/owner
  ProxyPass        /calls-app/lookup http://127.0.0.1:8090/app/lookup
  ProxyPassReverse /calls-app/lookup http://127.0.0.1:8090/app/lookup
  ProxyPass        /calls-app/login http://127.0.0.1:8090/app/login
  ProxyPassReverse /calls-app/login http://127.0.0.1:8090/app/login
  ProxyPass        /calls-app/version http://127.0.0.1:8090/app/version
  ProxyPass        /calls-app/voip-token http://127.0.0.1:8090/app/voip-token
  ProxyPass        /calls-app/voip-ready http://127.0.0.1:8090/app/voip-ready
  ProxyPassReverse /calls-app/version http://127.0.0.1:8090/app/version
  ProxyPass        /calls-app/diag http://127.0.0.1:8090/app/diag
  ProxyPassReverse /calls-app/diag http://127.0.0.1:8090/app/diag
  ProxyPass        /calls-app/me http://127.0.0.1:8090/app/me
  ProxyPassReverse /calls-app/me http://127.0.0.1:8090/app/me
  ProxyPass        /calls-app/history http://127.0.0.1:8090/app/history
  ProxyPassReverse /calls-app/history http://127.0.0.1:8090/app/history
  ProxyPass        /calls-app/inbox http://127.0.0.1:8090/app/inbox
  ProxyPassReverse /calls-app/inbox http://127.0.0.1:8090/app/inbox
  ProxyPass        /calls-app/targets http://127.0.0.1:8090/app/targets
  ProxyPassReverse /calls-app/targets http://127.0.0.1:8090/app/targets
  ProxyPass        /calls-app/todo http://127.0.0.1:8090/app/todo
  ProxyPassReverse /calls-app/todo http://127.0.0.1:8090/app/todo
  ProxyPass        /calls-app/gw-event http://127.0.0.1:8090/app/gw-event
  ProxyPassReverse /calls-app/gw-event http://127.0.0.1:8090/app/gw-event
  ProxyPass        /calls-app/rdial http://127.0.0.1:8090/app/rdial timeout=40
  ProxyPassReverse /calls-app/rdial http://127.0.0.1:8090/app/rdial
  ProxyPass        /calls-app/goals http://127.0.0.1:8090/app/goals
  ProxyPassReverse /calls-app/goals http://127.0.0.1:8090/app/goals
  ProxyPass        /calls-app/wa-hook http://127.0.0.1:8090/app/wa-hook
  ProxyPassReverse /calls-app/wa-hook http://127.0.0.1:8090/app/wa-hook
  ProxyPass        /calls-app/wai/ http://127.0.0.1:8090/app/wai/
  ProxyPassReverse /calls-app/wai/ http://127.0.0.1:8090/app/wai/
  ProxyPass        /calls-app/wa http://127.0.0.1:8090/app/wa
  ProxyPassReverse /calls-app/wa http://127.0.0.1:8090/app/wa
  ProxyPass        /calls-app/training http://127.0.0.1:8090/app/training
  ProxyPassReverse /calls-app/training http://127.0.0.1:8090/app/training
  ProxyPass        /calls-app/eng http://127.0.0.1:8090/app/eng
  ProxyPassReverse /calls-app/eng http://127.0.0.1:8090/app/eng
  ProxyPass        /calls-app/partner-check http://127.0.0.1:8090/app/partner-check
  ProxyPassReverse /calls-app/partner-check http://127.0.0.1:8090/app/partner-check
  ProxyPass        /calls-app/password http://127.0.0.1:8090/app/password
  ProxyPassReverse /calls-app/password http://127.0.0.1:8090/app/password

  # التليفون من اللابتوب
  RedirectMatch ^/phone\$ /phone/
  Alias /phone/ $APP/phone/
  <Directory $APP/phone>
    Require all granted
    Header set Cache-Control "no-cache"
    AddType application/manifest+json .webmanifest
  </Directory>

  # لوحة المكالمات
  RedirectMatch ^/calls\$ /calls/
  <Location /calls/>
    # الدخول بصفحة تسجيل دخول جوه اللوحة (جلسة + زرار خروج) — اليوزرات في $CONF/htpasswd
    ProxyPass        http://127.0.0.1:8090/
    ProxyPassReverse http://127.0.0.1:8090/
  </Location>
</VirtualHost>
EOF
# أجهزة الشرايح (Dinstar) ممكن ماتعرفش تبعت HTTPS — مسار الأحداث بس متاح على http كمان (السيرفر بيقبل من IP الأجهزة بس)
cat > /etc/apache2/conf-available/nq-gw-event.conf <<'GWE'
ProxyPass        /calls-app/gw-event http://127.0.0.1:8090/app/gw-event
ProxyPassReverse /calls-app/gw-event http://127.0.0.1:8090/app/gw-event
GWE
a2enconf -q nq-gw-event >/dev/null 2>&1 || true
grep -qE '^\s*Listen\s+443' /etc/apache2/ports.conf /etc/apache2/conf-enabled/*.conf 2>/dev/null || echo "Listen 443" >> /etc/apache2/ports.conf
a2ensite -q nq-calls >/dev/null
apachectl configtest
systemctl reload apache2

# أمر تحديث سريع: sudo nq-update
# المصدر بيتحدد في /etc/nq-calls/env (مش متثبّت في الكود):
#   NQ_UPDATE_REPO=https://github.com/ittestnq-spec/NQ-Phone-v2026   (الافتراضي — ريبو الشركة)
#   NQ_UPDATE_REF=v1.2.3   (اختياري: tag أو commit معيّن — أأمن من آخر نسخة على main)
#   NQ_UPDATE_TOKEN=github_pat_...   (لو الريبو Private: توكن Fine-grained قراءة بس Contents: Read-only على الريبو ده بس)
# التحديث بيشتغل root على السيرفر كله، فأي حد يقدر يكتب في الريبو ده يقدر يتحكم في السيرفر.
cat > /usr/local/bin/nq-update <<'UPD'
#!/bin/bash
set -e
ENVF=/etc/nq-calls/env
REPO=$(grep -s '^NQ_UPDATE_REPO=' "$ENVF" | tail -1 | cut -d= -f2- || true); REF=$(grep -s '^NQ_UPDATE_REF=' "$ENVF" | tail -1 | cut -d= -f2- || true)
TOK=$(grep -s '^NQ_UPDATE_TOKEN=' "$ENVF" | tail -1 | cut -d= -f2- || true)
REPO=${REPO:-https://github.com/ittestnq-spec/NQ-Phone-v2026}
AUTH=(); [[ -n "$TOK" ]] && AUTH=(-c "http.extraHeader=Authorization: Basic $(printf 'x-access-token:%s' "$TOK" | base64 -w0)")
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
if ! GIT_TERMINAL_PROMPT=0 git "${AUTH[@]}" clone -q "$REPO" "$W/Central"; then
  echo "✖ مقدرتش أنزّل من $REPO"
  echo "  لو الريبو Private: اعمل توكن Fine-grained (Contents: Read-only على الريبو ده بس) وحطه:"
  echo "  echo 'NQ_UPDATE_TOKEN=github_pat_...' | sudo tee -a $ENVF"
  exit 1
fi
[[ -n "$REF" ]] && git -C "$W/Central" checkout -q "$REF"
echo "التحديث من: $REPO @ $(git -C "$W/Central" log -1 --format='%h — %an — %ad — %s' --date=short)"
if [[ -t 0 && "${1:-}" != "-y" ]]; then read -rp "أكمّل التثبيت؟ [y/N] " A; [[ "$A" == [yY]* ]] || { echo "اتلغى"; exit 1; }; fi
bash "$W/Central/server/install.sh"
UPD
chmod 755 /usr/local/bin/nq-update

echo "== backup (nightly 2:00)"
command -v rclone >/dev/null || apt-get install -y -qq rclone >/dev/null 2>&1 || true
command -v aws >/dev/null || apt-get install -y -qq awscli >/dev/null 2>&1 || "$APP/venv/bin/pip" install -q awscli >/dev/null 2>&1 || true
cat > /usr/local/bin/nq-backup <<'BAK'
#!/bin/bash
# نسخة احتياطية: قاعدة بيانات السنترال + بيانات اللوحة + إعدادات السنترال → /var/backups/nq (آخر 7 أيام)
# ولو متظبط bucket (sudo nq-setkey backup) → بتترفع على S3 مع التسجيلات
set -o pipefail
set -a; . /etc/nq-calls/env 2>/dev/null; set +a
DAY=$(date +%F); DIR=/var/backups/nq/$DAY; ST=/var/lib/nq-calls/backup.json; ERR=""
mkdir -p "$DIR"; chmod 700 /var/backups/nq
DUMP() { mysqldump --single-transaction --databases asterisk asteriskcdrdb "$@" 2>/tmp/nqb.err | gzip > "$DIR/db.sql.gz"; }
if ! DUMP; then   # لو root مش داخل → بيانات FreePBX
  U=$(sed -n "s/.*AMPDBUSER'\] *= *'\([^']*\)'.*/\1/p" /etc/freepbx.conf 2>/dev/null)
  P=$(sed -n "s/.*AMPDBPASS'\] *= *'\([^']*\)'.*/\1/p" /etc/freepbx.conf 2>/dev/null)
  MYSQL_PWD="$P" DUMP -u"$U" || ERR="قاعدة البيانات: $(head -c 200 /tmp/nqb.err)"
fi
tar czf "$DIR/files.tgz" --exclude=/var/lib/nq-calls/models /var/lib/nq-calls /etc/nq-calls /etc/asterisk 2>/dev/null || [[ $? == 1 ]] || ERR="${ERR:+$ERR · }ملفات"
find /var/backups/nq -mindepth 1 -maxdepth 1 -type d -mtime +7 -exec rm -rf {} + 2>/dev/null
S3=""
AWS=$(command -v aws || echo /opt/nq-calls/venv/bin/aws)
if [[ -n "${NQ_BACKUP_BUCKET:-}" ]]; then
  B="${NQ_BACKUP_BUCKET%/}"; [[ "$B" == s3://* ]] || B="s3://$B"; S3="$B"
  "$AWS" s3 cp --recursive --quiet "$DIR" "$B/daily/$DAY/" 2>/tmp/nqb.err || ERR="${ERR:+$ERR · }S3: $(tail -c 200 /tmp/nqb.err)"
  "$AWS" s3 sync --quiet /var/spool/asterisk/monitor "$B/recordings/" 2>>/tmp/nqb.err || ERR="${ERR:+$ERR · }تسجيلات S3"
  [[ -d /var/lib/nq-calls/mobile ]] && "$AWS" s3 sync --quiet /var/lib/nq-calls/mobile "$B/mobile/" 2>>/tmp/nqb.err
fi
# Google Drive (sudo nq-setkey google) — بيرفع على فولدر NQ-Backup في الدرايف
RC=/etc/nq-calls/rclone.conf
if [[ -f "$RC" ]] && grep -q '^\[gdrive\]' "$RC"; then
  G="gdrive:NQ-Backup"; S3="${S3:+$S3 + }Google Drive (NQ-Backup)"
  rclone --config "$RC" copy "$DIR" "$G/daily/$DAY" 2>/tmp/nqb.err || ERR="${ERR:+$ERR · }Google Drive: $(tail -c 200 /tmp/nqb.err)"
  rclone --config "$RC" copy /var/spool/asterisk/monitor "$G/recordings" 2>>/tmp/nqb.err || ERR="${ERR:+$ERR · }تسجيلات Google Drive"
  [[ -d /var/lib/nq-calls/mobile ]] && rclone --config "$RC" copy /var/lib/nq-calls/mobile "$G/mobile" 2>>/tmp/nqb.err
  rclone --config "$RC" delete "$G/daily" --min-age 30d 2>/dev/null; rclone --config "$RC" rmdirs "$G/daily" --leave-root 2>/dev/null
fi
SIZE=$(du -sh "$DIR" | cut -f1)
OK=$([[ -z "$ERR" ]] && echo true || echo false)
ERR="$ERR" python3 -c "import json,os,datetime as d;json.dump({'at':d.datetime.now(d.timezone.utc).isoformat(),'ok':$( [[ $OK == true ]] && echo True || echo False ),'s3':'$S3','size':'$SIZE','error':os.environ['ERR']},open('$ST','w'),ensure_ascii=False)"
chown asterisk:asterisk "$ST" 2>/dev/null
[[ $OK == true ]] && echo "✔ النسخة الاحتياطية اتعملت ($SIZE)${S3:+ واترفعت على $S3}" || { echo "✖ $ERR"; exit 1; }
BAK
chmod 755 /usr/local/bin/nq-backup
echo "0 2 * * * root /usr/local/bin/nq-backup >> /var/log/nq-backup.log 2>&1" > /etc/cron.d/nq-backup
[[ -f "$DATA/backup.json" ]] || /usr/local/bin/nq-backup >/dev/null 2>&1 || true

echo "== listen / whisper / barge (*741 / *742 / *743 + ext) + المكالمة الجماعية (*88 / *89)"
EC=/etc/asterisk/extensions_custom.conf; touch "$EC"
sed -i '/;; NQ-SPY-BEGIN/,/;; NQ-SPY-END/d; /include => nq-spy ;nq/d' "$EC"
if grep -q '^\[from-internal-custom\]' "$EC"; then
  sed -i '0,/^\[from-internal-custom\]/s//[from-internal-custom]\ninclude => nq-spy ;nq/' "$EC"
else
  printf '\n[from-internal-custom]\ninclude => nq-spy ;nq\n' >> "$EC"
fi
cat >> "$EC" <<'SPY'
;; NQ-SPY-BEGIN  (متضاف من لوحة NQ — بيتكتب تاني مع كل تحديث)
[nq-spy]
exten => _*741X.,1,Gosub(nq-spy-do,s,1(${EXTEN:4},qE))
exten => _*742X.,1,Gosub(nq-spy-do,s,1(${EXTEN:4},qwE))
exten => _*743X.,1,Gosub(nq-spy-do,s,1(${EXTEN:4},qBE))
;; المكالمة الجماعية من NQ Phone: الموظف بيدخل *88أوضة (هو صاحبها)، والعميل والزميل بيتحوّلوا لـ *89أوضة — لما الموظف يقفل الأوضة بتتقفل على الكل
exten => _*88XXXXXX,1,Answer()
 same => n,Set(CONFBRIDGE(user,marked)=yes)
 same => n,Set(CONFBRIDGE(user,admin)=yes)
 same => n,Set(CONFBRIDGE(user,quiet)=yes)
 same => n,Set(CONFBRIDGE(user,dsp_drop_silence)=yes)
 same => n,ConfBridge(nq${EXTEN:3})
 same => n,Hangup()
exten => _*89XXXXXX,1,Answer()
 same => n,Set(CONFBRIDGE(user,end_marked)=yes)
 same => n,Set(CONFBRIDGE(user,quiet)=yes)
 same => n,ConfBridge(nq${EXTEN:3})
 same => n,Hangup()
[nq-spy-do]
exten => s,1,Set(NQA=${DB(NQSPY/${CALLERID(num)})})
 same => n,GotoIf($["${NQA}" = "*"]?ok)
 same => n,GotoIf($["${REGEX("(^|,)${ARG1}(,|$)" ${NQA})}" = "1"]?ok)
 same => n,Playback(ss-noservice)
 same => n,Hangup()
 same => n(ok),Answer()
 same => n,ChanSpy(PJSIP/${ARG1}-,${ARG2})
 same => n,Hangup()
;; NQ-SPY-END
SPY
sed -i '/;; NQ-IOS-BEGIN/,/;; NQ-IOS-END/d' "$EC"
cat >> "$EC" <<'IOS'
;; NQ-IOS-BEGIN  (رنّة الآيفون والتطبيق مقفول — بيتكتب تاني مع كل تحديث. بيتفعّل لكل تحويلة بـ: sudo nq-ios on 105)
[nq-ios-wake]
exten => _X.,1,NoOp(NQ iOS wake ${EXTEN})
 same => n,Ringing()
 same => n,Set(NQID=nq${UNIQUEID})
 same => n,Set(NQN=${CURL(http://127.0.0.1:8090/app/voip-push?ext=${EXTEN}&id=${NQID}&num=${URIENCODE(${CALLERID(num)})}&name=${URIENCODE(${CALLERID(name)})})})
 same => n,GotoIf($["${NQN}" = "" | "${NQN}" = "0"]?dial)
 same => n,Set(I=0)
 same => n(w),GotoIf($["${CURL(http://127.0.0.1:8090/app/voip-wait?id=${NQID})}" = "1"]?dial)
 same => n,Wait(0.5)
 same => n,Set(I=$[${I} + 1])
 same => n,GotoIf($[${I} < 30]?w)
 same => n(dial),Set(NQD=${PJSIP_DIAL_CONTACTS(${EXTEN})})
 same => n,GotoIf($["${NQD}" = ""]?gone)
 same => n,Dial(${NQD},,b(nq-ios-hdr^s^1(${NQID})))
 same => n,Hangup()
 same => n(gone),Hangup(18)
[nq-ios-hdr]
exten => s,1,Set(PJSIP_HEADER(add,X-NQ-Push)=${ARG1})
 same => n,Return()
;; NQ-IOS-END
IOS
chown asterisk:asterisk "$EC" 2>/dev/null
asterisk -rx "module load app_confbridge.so" >/dev/null 2>&1 || true
asterisk -rx "dialplan reload" >/dev/null 2>&1 || true

# تغيير مفتاح Claude: sudo nq-setkey
cat > /usr/local/bin/nq-setkey <<'KEY'
#!/bin/bash
# sudo nq-setkey          -> مفتاح Claude (Anthropic) للتحليل
# sudo nq-setkey openai   -> مفتاح OpenAI لتحويل الصوت لنص
# sudo nq-setkey crm      -> توكن الـ CRM لتسجيل المواعيد
# sudo nq-setkey crm-login -> يوزر وباسورد الـ CRM (التوكن يتجدد لوحده)
# sudo nq-setkey telegram -> بوت تليجرام للتنبيهات والملخص اليومي
# sudo nq-setkey backup   -> bucket على S3 للنسخة الاحتياطية
# sudo nq-setkey google   -> النسخة الاحتياطية على Google Drive
# sudo nq-setkey partner  -> مفتاح بوابة الشركاء (فحص الرقم في الـ CRM والسنترال)
# sudo nq-setkey whatsapp -> ربط واتساب الشركة (WhatsApp Cloud API)
# sudo nq-setkey update   -> مصدر التحديث (nq-update): الريبو + توكن قراءة لو Private
set -e
F=/etc/nq-calls/env
setv() { local n=$1 v=$2; grep -v "^$n=" "$F" > "$F.tmp" || true; printf '%s=%s\n' "$n" "$v" >> "$F.tmp"; cat "$F.tmp" > "$F"; rm -f "$F.tmp"; }
if [[ "${1:-}" == update ]]; then
  CUR=$(grep -s '^NQ_UPDATE_REPO=' "$F" | tail -1 | cut -d= -f2- || true)
  read -rp "رابط الريبو [${CUR:-https://github.com/ittestnq-spec/NQ-Phone-v2026}]: " R
  R=${R:-${CUR:-https://github.com/ittestnq-spec/NQ-Phone-v2026}}
  read -rsp "توكن قراءة GitHub (سيبه فاضي لو الريبو Public — مش هيظهر وانت بتلصقه): " T; echo
  T=$(printf '%s' "$T" | tr -d '[:space:]')
  setv NQ_UPDATE_REPO "$R"; [[ -n "$T" ]] && setv NQ_UPDATE_TOKEN "$T"
  TOK=$(grep -s '^NQ_UPDATE_TOKEN=' "$F" | tail -1 | cut -d= -f2- || true)
  AUTH=(); [[ -n "$TOK" ]] && AUTH=(-c "http.extraHeader=Authorization: Basic $(printf 'x-access-token:%s' "$TOK" | base64 -w0)")
  if GIT_TERMINAL_PROMPT=0 git "${AUTH[@]}" ls-remote -q "$R" HEAD >/dev/null 2>&1; then echo "✔ السيرفر شايف الريبو — sudo nq-update هيتحدّث منه"; else echo "✖ السيرفر مش قادر يوصل للريبو — لو Private حط توكن صح"; exit 1; fi
  exit 0
fi
if [[ "${1:-}" == apple ]]; then
  echo "مفتاح الإشعارات من حساب أبل (developer.apple.com ← Keys ← مفتاح عليه Apple Push Notifications service):"
  read -rp "Key ID (10 حروف): " KID; read -rp "Team ID (10 حروف — من Membership): " TID
  read -rp "Bundle ID للتطبيق [sa.nq.phone]: " BID; BID=${BID:-sa.nq.phone}
  echo "الصق محتوى ملف الـ .p8 كله (من سطر BEGIN لسطر END) — مش هيتسجل في أي مكان غير السيرفر:"
  P8=""; while IFS= read -r L; do P8+="$L"$'\n'; [[ "$L" == *"END PRIVATE KEY"* ]] && break; done
  KID=$(printf '%s' "$KID" | tr -d '[:space:]'); TID=$(printf '%s' "$TID" | tr -d '[:space:]')
  [[ "$KID" =~ ^[A-Z0-9]{10}$ && "$TID" =~ ^[A-Z0-9]{10}$ ]] || { echo "✖ الـ Key ID والـ Team ID لازم يكونوا 10 حروف/أرقام كابيتال"; exit 1; }
  [[ "$P8" == *"BEGIN PRIVATE KEY"* && "$P8" == *"END PRIVATE KEY"* ]] || { echo "✖ محتوى الـ .p8 ناقص"; exit 1; }
  umask 027; printf '%s' "$P8" > /etc/nq-calls/apns.p8; chown root:asterisk /etc/nq-calls/apns.p8; chmod 640 /etc/nq-calls/apns.p8
  /opt/nq-calls/venv/bin/python -c "from cryptography.hazmat.primitives import serialization as s;s.load_pem_private_key(open('/etc/nq-calls/apns.p8','rb').read(),None)" 2>/dev/null || { echo "✖ ملف الـ .p8 مش سليم — انسخه تاني كامل"; exit 1; }
  setv NQ_APNS_KEY_ID "$KID"; setv NQ_APNS_TEAM_ID "$TID"; setv NQ_APNS_TOPIC "$BID"
  systemctl restart nq-calls
  echo "✔ مفتاح أبل اتحفظ. فعّل الآيفون لكل تحويلة بـ: sudo nq-ios on 105"
  exit 0
fi
if [[ "${1:-}" == crm-login ]]; then
  read -rp "يوزر الـ CRM: " U; read -rsp "باسورد الـ CRM: " P; echo; read -rp "companyDB (لو مش عارفه سيبه فاضي): " D
  [[ -n "$U" && -n "$P" ]] || { echo "✖ لازم يوزر وباسورد"; exit 1; }
  setv NQ_CRM_USER "$U"; setv NQ_CRM_PASS "$P"; setv NQ_CRM_DB "$D"
  BASE=$(python3 -c "import json;from urllib.parse import urlsplit as u;x=u(json.load(open('/var/lib/nq-calls/crm.json')).get('url') or 'https://national-quality-api-site-nq.premiumasp.net/');print(x.scheme+'://'+x.netloc)" 2>/dev/null || echo https://national-quality-api-site-nq.premiumasp.net)
  BODY=$(U="$U" P="$P" D="$D" python3 -c "import json,os;print(json.dumps({'username':os.environ['U'],'password':os.environ['P'],'companyDB':os.environ['D']}))")
  R=$(curl -s -X POST "$BASE/api/v1/authentication/sign-in" -H 'Content-Type: application/json; ver=1.0' -d "$BODY")
  systemctl restart nq-calls
  if printf '%s' "$R" | grep -q '"accessToken" *: *"[^"]'; then echo "✔ الدخول على الـ CRM شغال — التوكن هيتجدد لوحده"; else echo "✖ الـ CRM رفض الدخول: $(printf '%s' "$R" | head -c 300)"; fi
  exit 0
fi
if [[ "${1:-}" == telegram ]]; then
  echo "1) في تليجرام كلّم @BotFather واكتب /newbot وخد التوكن"
  echo "2) اعمل جروب وضيف البوت فيه واكتب في الجروب /start  (أو ابعت /start للبوت نفسه في الخاص)"
  read -rsp "الصق توكن البوت (مش هيظهر وانت بتلصقه): " T; echo
  T=$(printf '%s' "$T" | tr -d '[:space:]')
  OUT=$(TG_T="$T" python3 - <<'PY'
import json, os, sys, urllib.parse, urllib.request
t = os.environ["TG_T"]
def call(m, **kw):
    try:
        r = urllib.request.urlopen(f"https://api.telegram.org/bot{t}/{m}", urllib.parse.urlencode(kw).encode() if kw else None, timeout=15)
        return json.load(r)
    except urllib.error.HTTPError as e:
        try: return json.load(e)
        except Exception: return {"ok": False, "description": str(e)}
    except Exception as e:
        return {"ok": False, "description": str(e)}
me = call("getMe")
if not me.get("ok"):
    print("✖ التوكن غلط أو ناقص — انسخه تاني من BotFather (" + str(me.get("description")) + ")", file=sys.stderr); sys.exit(1)
print("✔ البوت: @" + me["result"]["username"], file=sys.stderr)
chats = {}
for u in call("getUpdates").get("result", []):
    for k in ("message", "my_chat_member", "channel_post", "edited_message"):
        c = (u.get(k) or {}).get("chat")
        if c: chats[c["id"]] = c.get("title") or c.get("first_name") or str(c["id"])
if not chats:
    print("✖ البوت لسه ماوصلوش ولا رسالة — اكتب /start في الجروب (أو في الخاص مع البوت) وشغّل الأمر تاني", file=sys.stderr); sys.exit(1)
cid = list(chats)[-1]
if len(chats) > 1:
    print("لقيت أكتر من شات:", file=sys.stderr)
    for i, (k, v) in enumerate(chats.items(), 1): print(f"  {i}) {v}", file=sys.stderr)
    sys.stderr.write("اختار رقم: "); sys.stderr.flush()
    try: cid = list(chats)[int(open("/dev/tty").readline().strip()) - 1]
    except Exception: pass
r = call("sendMessage", chat_id=cid, text="✅ تنبيهات NQ اتوصلت هنا")
if not r.get("ok") and (r.get("parameters") or {}).get("migrate_to_chat_id"):
    cid = r["parameters"]["migrate_to_chat_id"]; r = call("sendMessage", chat_id=cid, text="✅ تنبيهات NQ اتوصلت هنا")
if not r.get("ok"):
    print("✖ تليجرام رفض الرسالة: " + str(r.get("description")), file=sys.stderr); sys.exit(1)
print(f"✔ وصلت رسالة تجربة على: {chats.get(cid, cid)}", file=sys.stderr)
print(cid)
PY
) || { echo "✖ اتلغى"; exit 1; }
  setv NQ_TG_TOKEN "$T"; setv NQ_TG_CHAT "$OUT"; systemctl restart nq-calls
  echo "✔ التنبيهات هتوصل هنا من دلوقتي"
  exit 0
fi
if [[ "${1:-}" == whatsapp-token ]]; then   # تجديد التوكن بس (الأرقام زي ما هي)
  PID=$(grep -s '^NQ_WA_PHONE_ID=' "$F" | cut -d= -f2- || true); [[ -n "$PID" ]] || { echo "✖ واتساب مش متربط — استخدم: sudo nq-setkey whatsapp"; exit 1; }
  read -rsp "التوكن الدائم (System User — Never expire): " TOK; echo
  TOK=$(printf '%s' "$TOK" | tr -d '[:space:]'); [[ -n "$TOK" ]] || { echo "✖ اتلغى"; exit 1; }
  R=$(curl -s "https://graph.facebook.com/${NQ_WA_GRAPH_VERSION:-v25.0}/$PID?fields=display_phone_number,verified_name" -H "Authorization: Bearer $TOK")
  echo "$R" | grep -q display_phone_number || { echo "✖ Meta رفض التوكن: $R"; exit 1; }
  setv NQ_WA_TOKEN "$TOK"; systemctl restart nq-calls
  WABA=$(grep -s '^NQ_WA_WABA_ID=' "$F" | cut -d= -f2- || true)
  [[ -n "$WABA" ]] && curl -s -X POST "https://graph.facebook.com/${NQ_WA_GRAPH_VERSION:-v25.0}/$WABA/subscribed_apps" -H "Authorization: Bearer $TOK" >/dev/null
  echo "✔ التوكن اتجدد — متربط بالرقم: $(echo "$R" | python3 -c 'import json,sys;j=json.load(sys.stdin);print(j.get("display_phone_number"),"—",j.get("verified_name"))')"
  echo "✔ اشتركنا في الرسايل الواردة. Verify token للـ webhook: $(grep -s '^NQ_WA_VERIFY=' "$F" | cut -d= -f2- || true)"
  exit 0
fi
if [[ "${1:-}" == whatsapp ]]; then
  echo "بيانات WhatsApp Cloud API من developers.facebook.com ← تطبيقك ← WhatsApp ← API Setup:"
  read -rp "Phone number ID: " PID; read -rp "WhatsApp Business Account ID (WABA ID): " WABA
  read -rsp "Access token (الدائم من System User): " TOK; echo
  read -rsp "App secret (App settings ← Basic — إجباري عشان نتأكد إن الرسايل جاية من Meta): " SEC; echo
  TOK=$(printf '%s' "$TOK" | tr -d '[:space:]'); SEC=$(printf '%s' "$SEC" | tr -d '[:space:]')
  [[ -n "$PID" && -n "$TOK" ]] || { echo "✖ ناقص بيانات"; exit 1; }
  if [[ -z "$SEC" ]]; then
    SEC=$(grep -s '^NQ_WA_APP_SECRET=' "$F" | cut -d= -f2- || true)
    [[ -n "$SEC" ]] && echo "(هنستخدم الـ App secret المتسجّل قبل كده)" || { echo "✖ الـ App secret إجباري — من غيره رسايل العملاء هتترفض"; exit 1; }
  fi
  [[ "$SEC" =~ ^[0-9a-fA-F]{32}$ ]] || echo "⚠ الـ App secret عادةً 32 حرف/رقم (hex) — اتأكد إنك نسخته صح"
  VER=$(grep -s '^NQ_WA_VERIFY=' "$F" | cut -d= -f2- || true); [[ -n "$VER" ]] || VER=$(python3 -c "import secrets;print(secrets.token_urlsafe(18))")
  setv NQ_WA_PHONE_ID "$PID"; setv NQ_WA_WABA_ID "$WABA"; setv NQ_WA_TOKEN "$TOK"; setv NQ_WA_VERIFY "$VER"
  setv NQ_WA_APP_SECRET "$SEC"
  systemctl restart nq-calls
  R=$(curl -s "https://graph.facebook.com/${NQ_WA_GRAPH_VERSION:-v25.0}/$PID?fields=display_phone_number,verified_name" -H "Authorization: Bearer $TOK")
  echo "$R" | grep -q display_phone_number && echo "✔ متربط بالرقم: $(echo "$R" | python3 -c 'import json,sys;j=json.load(sys.stdin);print(j.get("display_phone_number"),"—",j.get("verified_name"))')" || echo "✖ Meta رفض البيانات: $R"
  if [[ -n "$WABA" ]]; then   # نشترك في رسايل الـ WABA (نفس زرار 🔧 في اللوحة)
    S=$(curl -s -X POST "https://graph.facebook.com/${NQ_WA_GRAPH_VERSION:-v25.0}/$WABA/subscribed_apps" -H "Authorization: Bearer $TOK")
    echo "$S" | grep -q '"success":true' && echo "✔ اشتركنا في الرسايل الواردة للـ WABA" || echo "⚠ الاشتراك في الرسايل مانجحش: $S (جرّب 🔧 من اللوحة)"
  fi
  echo; echo "دلوقتي في Meta ← WhatsApp ← Configuration ← Webhook ← Edit:"
  H=$(grep -s '^NQ_HOST=' "$F" | cut -d= -f2- || true); [[ -n "$H" ]] || H="$(curl -s -m 3 http://169.254.169.254/latest/meta-data/public-ipv4 || hostname -I | cut -d' ' -f1).sslip.io"
  echo "   Callback URL:  https://$H/calls-app/wa-hook"
  echo "   Verify token:  $VER"
  echo "   وبعدها اعمل Subscribe على: messages"
  exit 0
fi
if [[ "${1:-}" == email ]]; then
  echo "إرسال التقرير اليومي بالإيميل (SMTP). مثال Gmail: smtp.gmail.com / 587 / إيميلك / App Password (مش باسورد الإيميل):"
  echo "  الـ App Password من: myaccount.google.com ← Security ← 2-Step Verification ← App passwords"
  read -rp "SMTP server [smtp.gmail.com]: " SH; SH=${SH:-smtp.gmail.com}
  read -rp "Port [587]: " SP; SP=${SP:-587}
  read -rp "اليوزر (الإيميل اللي هيبعت): " SU
  read -rsp "الباسورد / App password: " SW; echo
  read -rp "اسم المرسل يظهر كـ [NQ Call Center]: " SN; SN=${SN:-NQ Call Center}
  SW=$(printf '%s' "$SW" | tr -d ' '); [[ -n "$SU" && -n "$SW" ]] || { echo "✖ ناقص بيانات"; exit 1; }
  setv NQ_SMTP_HOST "$SH"; setv NQ_SMTP_PORT "$SP"; setv NQ_SMTP_USER "$SU"; setv NQ_SMTP_PASS "$SW"; setv NQ_SMTP_NAME "$SN"
  systemctl restart nq-calls
  python3 - "$SH" "$SP" "$SU" "$SW" <<'PY' && echo "✔ الإيميل اتربط — حط إيميلات المديرين من اللوحة ودوس 📧 تجربة" || echo "✖ السيرفر رفض الدخول — اتأكد من البيانات (Gmail لازم App Password)"
import smtplib, ssl, sys
h, p, u, w = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
s = smtplib.SMTP_SSL(h, p, timeout=15, context=ssl.create_default_context()) if p == 465 else smtplib.SMTP(h, p, timeout=15)
if p != 465: s.starttls(context=ssl.create_default_context())
s.login(u, w); s.quit()
PY
  exit 0
fi
if [[ "${1:-}" == partner ]]; then
  K=$(python3 -c "import secrets;print(secrets.token_urlsafe(32))")
  setv NQ_PARTNER_KEY "$K"; systemctl restart nq-calls
  echo "✔ مفتاح بوابة الشركاء اتعمل. انسخ السطر ده وحطه في GitHub (مستودع newCustomer):"
  echo "   Settings → Secrets and variables → Actions → New repository secret"
  echo "   الاسم:  CENTRAL_KEY"
  echo "   القيمة: $K"
  echo "(لو عملت الأمر ده تاني المفتاح القديم هيبطل)"
  exit 0
fi
if [[ "${1:-}" == google ]]; then
  command -v rclone >/dev/null || apt-get install -y -qq rclone >/dev/null
  echo "1) من الموبايل بس (رابط تفتحه وتوافق)"
  echo "2) عندي سطر التوكن من rclone على اللاب"
  read -rp "اختار 1 أو 2 [1]: " WAY
  if [[ "${WAY:-1}" == 2 ]]; then
    read -rp "الصق السطر هنا: " TOK
  else
    pkill -f "rclone authorize" 2>/dev/null || true; LOG=$(mktemp)
    rclone authorize drive --auth-no-open-browser >"$LOG" 2>&1 & RP=$!
    for i in $(seq 1 20); do LOCAL=$(grep -o 'http://127.0.0.1:53682/auth[^ ]*' "$LOG" | head -1 || true); [[ -n "$LOCAL" ]] && break; sleep 0.5; done
    GURL=$( [[ -n "$LOCAL" ]] && curl -s --noproxy '*' -o /dev/null -w '%{redirect_url}' "$LOCAL" )
    [[ -n "$GURL" ]] || { kill $RP 2>/dev/null; echo "✖ rclone مش راضي يبدأ: $(tail -c 300 "$LOG")"; exit 1; }
    echo; echo "① انسخ الرابط ده وافتحه في متصفح الموبايل:"; echo; echo "$GURL"; echo
    echo "② اختار حساب جوجل ودوس Allow / سماح"
    echo "③ هتلاقي صفحة فيها خطأ (ده طبيعي) — انسخ الرابط اللي فوق في شريط العنوان كله (بيبدأ بـ http://127.0.0.1:53682)"
    read -rp "الصق الرابط هنا: " BACK
    [[ "$BACK" == http://127.0.0.1:53682/* ]] || { kill $RP 2>/dev/null; echo "✖ الرابط لازم يبدأ بـ http://127.0.0.1:53682"; exit 1; }
    curl -s --noproxy '*' -o /dev/null "$BACK" || true
    for i in $(seq 1 30); do kill -0 $RP 2>/dev/null || break; sleep 0.5; done; kill $RP 2>/dev/null || true
    TOK=$(tr -d '\n' < "$LOG" | grep -o '{"access_token"[^}]*}' | tail -1 || true); rm -f "$LOG"
    [[ -n "$TOK" ]] || { echo "✖ جوجل مارجّعش التوكن — جرّب تاني من الأول (الرابط بيخلص بسرعة)"; exit 1; }
  fi
  TOK=$(printf '%s' "$TOK" | sed 's/^.*\({.*}\).*$/\1/')
  [[ "$TOK" == "{"*"}" ]] || { echo "✖ ده مش التوكن — لازم يبدأ بـ { ويخلص بـ }"; exit 1; }
  RC=/etc/nq-calls/rclone.conf; rm -f "$RC"
  printf '[gdrive]\ntype = drive\nscope = drive\ntoken = %s\n' "$TOK" > "$RC"; chmod 600 "$RC"
  rclone --config "$RC" mkdir gdrive:NQ-Backup && echo "✔ اتربط بجوجل درايف — الفولدر NQ-Backup" || { echo "✖ مش قادر يكتب في الدرايف"; exit 1; }
  echo "بنجرّب نسخة دلوقتي (أول مرة بتاخد وقت عشان التسجيلات)..."; /usr/local/bin/nq-backup; exit $?
fi
if [[ "${1:-}" == backup ]]; then
  echo "اعمل bucket في AWS S3 (مثلاً nq-backup-2026) — ولو السيرفر عليه IAM role فيها صلاحية S3 سيب المفاتيح فاضية"
  read -rp "اسم الـ bucket: " B; [[ -n "$B" ]] || exit 1
  read -rp "AWS Access Key ID (أو Enter): " AK
  if [[ -n "$AK" ]]; then read -rsp "AWS Secret Access Key: " SK; echo; setv AWS_ACCESS_KEY_ID "$AK"; setv AWS_SECRET_ACCESS_KEY "$SK"; fi
  RG=$(curl -s -m 3 http://169.254.169.254/latest/meta-data/placement/region || true); setv AWS_DEFAULT_REGION "${RG:-us-east-1}"
  setv NQ_BACKUP_BUCKET "$B"; systemctl restart nq-calls
  echo "بنجرّب نسخة دلوقتي..."; /usr/local/bin/nq-backup; exit $?
fi
if [[ "${1:-}" == crm ]]; then
  NAME=NQ_CRM_TOKEN; PFX=""; LBL="الـ CRM"
elif [[ "${1:-}" == openai ]]; then
  NAME=OPENAI_API_KEY; PFX=sk-; LBL="OpenAI"
else
  NAME=ANTHROPIC_API_KEY; PFX=sk-ant-; LBL="Anthropic"
fi
read -rsp "الصق مفتاح $LBL الجديد: " K; echo
K=$(printf '%s' "$K" | tr -d '[:space:]')
[[ "$K" == $PFX* ]] || { echo "✖ المفتاح لازم يبدأ بـ $PFX"; exit 1; }
if grep -q "^$NAME=" "$F"; then sed -i "s|^$NAME=.*|$NAME=$K|" "$F"; else echo "$NAME=$K" >> "$F"; fi
systemctl restart nq-calls
if [[ $NAME == NQ_CRM_TOKEN ]]; then
  echo "✔ توكن الـ CRM اتحفظ — جرّب تأكيد موعد من اللوحة"; exit 0
fi
if [[ $NAME == OPENAI_API_KEY ]]; then
  CODE=$(curl -s -o /dev/null -w '%{http_code}' https://api.openai.com/v1/models -H "Authorization: Bearer $K")
else
  CODE=$(curl -s -o /dev/null -w '%{http_code}' https://api.anthropic.com/v1/models -H "x-api-key: $K" -H "anthropic-version: 2023-06-01")
fi
[[ "$CODE" == 200 ]] && echo "✔ مفتاح $LBL شغال واتحفظ" || echo "✖ $LBL رفض المفتاح (كود $CODE) — اتأكد إنك نسخته كامل وإن الحساب عليه رصيد"
KEY
chmod 755 /usr/local/bin/nq-setkey

# انتظار المكالمات على السنترال: off = اللي في مكالمة ميرنش عنده تاني (المتصل ياخد مشغول / يروح للي بعده)
cat > /usr/local/bin/nq-callwaiting <<'CW'
#!/bin/bash
# sudo nq-callwaiting off   -> قفل انتظار المكالمات لكل التحويلات
# sudo nq-callwaiting on    -> رجّعه
# sudo nq-callwaiting       -> يعرض الحالة
MODE="${1:-show}"
EXTS=$(asterisk -rx "pjsip show endpoints" 2>/dev/null | awk '/^ Endpoint:/{print $2}' | cut -d/ -f1 | grep -E '^[0-9]{2,6}$' | sort -u)
[[ -z "$EXTS" ]] && { echo "✖ مش لاقي تحويلات (السنترال شغال؟)"; exit 1; }
for e in $EXTS; do
  case "$MODE" in
    off) asterisk -rx "database del CW $e" >/dev/null ;;
    on)  asterisk -rx "database put CW $e ENABLED" >/dev/null ;;
  esac
  v=$(asterisk -rx "database get CW $e" 2>/dev/null | sed -n 's/^Value: //p')
  printf "  %-6s %s\n" "$e" "${v:-مقفول}"
done
[[ "$MODE" == off ]] && echo "✔ انتظار المكالمات اتقفل: اللي في مكالمة مش هيرن عنده مكالمة تانية"
[[ "$MODE" == on ]] && echo "✔ انتظار المكالمات اتفتح"
CW
chmod 755 /usr/local/bin/nq-callwaiting

# رنّة الآيفون والتطبيق مقفول: التحويلة بتعدّي على nq-ios-wake (push → يستنى التطبيق يصحى → يرن)
cat > /usr/local/bin/nq-ios <<'NQIOS'
#!/bin/bash
# sudo nq-ios on 105 106   -> التحويلات دي ترن على الآيفون حتى لو التطبيق مقفول
# sudo nq-ios on all       -> كل التحويلات
# sudo nq-ios off 105      -> ترجع زي الأول (off all = الكل)
# sudo nq-ios              -> مين متفعّل + الأجهزة المسجلة + آخر الإشعارات
set -e
MODE="${1:-show}"; shift || true
U=$(sed -n "s/.*AMPDBUSER'\] *= *'\([^']*\)'.*/\1/p" /etc/freepbx.conf 2>/dev/null)
P=$(sed -n "s/.*AMPDBPASS'\] *= *'\([^']*\)'.*/\1/p" /etc/freepbx.conf 2>/dev/null)
N=$(sed -n "s/.*AMPDBNAME'\] *= *'\([^']*\)'.*/\1/p" /etc/freepbx.conf 2>/dev/null); N=${N:-asterisk}
SQL() { MYSQL_PWD="$P" mysql -N -u"$U" "$N" -e "$1"; }
if [[ "$MODE" == show ]]; then
  echo "التحويلات اللي بترن على الآيفون والتطبيق مقفول:"
  SQL "SELECT id FROM devices WHERE dial LIKE 'Local/%@nq-ios-wake%'" | sed 's/^/  /' | grep . || echo "  (ولا واحدة)"
  echo; curl -s http://127.0.0.1:8090/app/voip-status | python3 -c 'import json,sys;j=json.load(sys.stdin);print("مفتاح أبل:", "✔ متظبط" if j["configured"] else "✖ ناقص (sudo nq-setkey apple)");print("أجهزة آيفون متسجلة:", j["devices"] or "ولا جهاز لسه — افتح التطبيق وسجّل دخول")'
  echo; echo "آخر الإشعارات:"; tail -5 /var/lib/nq-calls/voip.log 2>/dev/null || echo "  (لسه)"
  exit 0
fi
[[ "$MODE" == on || "$MODE" == off ]] && [[ $# -gt 0 ]] || { echo "الاستخدام: sudo nq-ios on|off 105 [106 ...]"; exit 1; }
asterisk -rx "module show like func_curl" | grep -q func_curl || { echo "✖ موديول func_curl مش شغال في السنترال"; exit 1; }
# all = كل التحويلات (اللي مالهاش آيفون متسجّل بترن على طول زي الأول)
[[ "$1" == all ]] && set -- $(SQL "SELECT id FROM devices WHERE tech='pjsip' AND (dial=CONCAT('PJSIP/',id) OR dial=CONCAT('Local/',id,'@nq-ios-wake')) ORDER BY id")
for e in "$@"; do
  [[ "$e" =~ ^[0-9]{2,6}$ ]] || { echo "✖ $e مش رقم تحويلة"; continue; }
  CUR=$(SQL "SELECT dial FROM devices WHERE id='$e'")
  [[ -n "$CUR" ]] || { echo "✖ التحويلة $e مش موجودة"; continue; }
  if [[ "$MODE" == on ]]; then
    [[ "$CUR" == PJSIP/$e || "$CUR" == Local/$e@nq-ios-wake ]] || { echo "✖ $e: الـ Dial بتاعها '$CUR' — مش هغيّره"; continue; }
    D="Local/$e@nq-ios-wake"
  else D="PJSIP/$e"; fi
  SQL "UPDATE devices SET dial='$D' WHERE id='$e'; UPDATE sip SET data='$D' WHERE id='$e' AND keyword='dial'"
  asterisk -rx "database put DEVICE $e/dial $D" >/dev/null
  echo "✔ $e: $D"
done
asterisk -rx "dialplan reload" >/dev/null
[[ "$MODE" == on ]] && echo "خلاص — افتح تطبيق الآيفون مرة وسجّل دخول على التحويلة، وبعدها يرن حتى لو مقفول"
NQIOS
chmod 755 /usr/local/bin/nq-ios

echo "== check"
# اللوحة محتاجة تسجيل دخول دلوقتي — بنتأكد إن السيرفر شغال من الصفحة الرئيسية (مش محمية)
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS -o /dev/null http://127.0.0.1:8090/; then break; fi; sleep 2
done
if curl -fsS -o /dev/null http://127.0.0.1:8090/ && [[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8090/api/config)" == 401 ]]; then
  echo "service OK (اللوحة محمية بتسجيل دخول ✔)"
else
  echo "✖ السيرفر مش بيرد — journalctl -u nq-calls -n 30"
fi
journalctl -u nq-calls -n 8 --no-pager 2>/dev/null | grep -iE "error|exception" | tail -3 || true
echo "DONE  ->  https://$HOST/calls/   (user: admin)"
