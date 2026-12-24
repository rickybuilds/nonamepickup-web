#!/usr/bin/env bash
# Upgrade only the existing authenticated review. Keep its static data for rollback.
set -euo pipefail
cd "$(dirname "$0")/.."
conf=/etc/nginx/snippets/noname-wrapped-review.conf
sock=/run/noname-wrapped/api.sock
[[ $EUID == 0 && $(pwd -P) == /root/noname-v3 && $(git branch --show-current) == v3 ]]
[[ -s /root/tfcbot/elo.db && -s /etc/nginx/noname-wrapped.htpasswd ]]
grep -Fq 'location ^~ /v3/wrapped-data/' "$conf"
grep -Fq 'auth_basic_user_file /etc/nginx/noname-wrapped.htpasswd;' "$conf"
nginx -t
for bin in /root/wrapped-only-server/build-tools/node_modules/node-linux-*/bin; do
  if [[ -x $bin/node ]]; then export PATH="$bin:$PATH"; fi
done
node -e 'const [m,n]=process.versions.node.split(".").map(Number); if(!(m>22||m===22&&n>=12||m===20&&n>=19))throw Error("Use the V3 build Node runtime")'
archive=/root/archive/wrapped
install -d -m 700 "$archive"
backup=$(mktemp -d "$archive/wrapped-live.XXXXXXXX")
echo "Review config backup: $backup/review.conf"
cp -p "$conf" "$backup/review.conf"
python3 - "$conf" "$backup/live.conf" <<'PY'
from pathlib import Path
import sys
s=Path(sys.argv[1]).read_text()
alias='alias /srv/noname-wrapped-review/;'
proxy='proxy_pass http://unix:/run/noname-wrapped/api.sock:/;'
if s.count(alias)==1:
    s=s.replace(alias,proxy+'''
    proxy_set_header Authorization "";
    proxy_set_header Cookie "";
    proxy_cache off;
    proxy_pass_request_body off;
    proxy_set_header Content-Length "";''')
if s.count(proxy)!=1 or s.count('auth_basic "NoName Wrapped";')!=2 or s.count('if ($https != on)')!=2:
    raise SystemExit('Unexpected review snippet. No changes installed.')
Path(sys.argv[2]).write_text(s)
PY
if [[ ! -x /usr/bin/gunicorn ]]; then
  apt-get update
  NEEDRESTART_MODE=l apt-get install -y gunicorn
fi
/usr/bin/python3 -c 'import PIL,gunicorn,zoneinfo; zoneinfo.ZoneInfo("America/New_York")'
test -r /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
install -d -m 0700 /var/lib/noname-wrapped
systemctl stop noname-wrapped.timer 2>/dev/null || true
for service in noname-wrapped noname-wrapped-api; do
  cat >"/etc/systemd/system/$service.service" <<'UNIT'
[Unit]
Description=NoName Wrapped private review
After=local-fs.target

[Service]
WorkingDirectory=/root/noname-v3/scripts
Environment=PYTHONDONTWRITEBYTECODE=1
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=yes
NoNewPrivileges=yes
RestrictAddressFamilies=AF_UNIX
ReadWritePaths=/var/lib/noname-wrapped
MemoryMax=512M
UNIT
done
cat >>/etc/systemd/system/noname-wrapped.service <<'UNIT'
Type=oneshot
ExecStart=/usr/bin/python3 wrapped_worker.py
Nice=15
IOSchedulingClass=idle
CPUQuota=40%
TimeoutStartSec=45min
UNIT
cat >>/etc/systemd/system/noname-wrapped-api.service <<'UNIT'
Group=www-data
RuntimeDirectory=noname-wrapped
RuntimeDirectoryMode=0750
ExecStart=/usr/bin/gunicorn --workers 1 --bind unix:/run/noname-wrapped/api.sock --umask 7 wrapped_api:application
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
cat >/etc/systemd/system/noname-wrapped.timer <<'UNIT'
[Unit]
Description=Check for completed pickups and late imports

[Timer]
OnBootSec=1min
OnUnitInactiveSec=60s
AccuracySec=5s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
echo "Seeding the cache. First run can take several minutes."
systemctl start noname-wrapped.service
systemctl enable --now noname-wrapped.timer
systemctl enable noname-wrapped-api.service
systemctl restart noname-wrapped-api.service
for i in {1..20}; do
  if runuser -u www-data -- curl -fsS --unix-socket "$sock" http://localhost/2026/community.json >/dev/null; then break; fi
  sleep 1
done
for path in years/community.json 2026/community.json 2026/community.png status; do
  runuser -u www-data -- curl -fsS --unix-socket "$sock" "http://localhost/$path" >/dev/null
done
rollback() {
  cp -p "$backup/review.conf" "$conf"
  nginx -t && systemctl reload nginx
}
trap rollback ERR
install -m 0644 "$backup/live.conf" "$conf"
nginx -t
systemctl reload nginx
VITE_WRAPPED=review bash scripts/publish-v3.sh
trap - ERR
curl -fsS --unix-socket "$sock" http://localhost/status | python3 -c '
import json,sys
for period in json.load(sys.stdin)["periods"]:
    audit=period.get("eventAudit")
    if not audit: continue
    totals=audit["totals"]
    print("Wrapped audit",period["year"],period["games"],"pickups")
    print(json.dumps(totals,indent=2))
    print("Missing player stats:",period.get("missingPlayerStats",[]))
    if totals.get("enemyMismatch") or totals.get("teamMismatch"):
        print("Review unresolved event counts at /v3/wrapped-data/audit")
'
echo "Live private review ready. Existing Wrapped password unchanged."
