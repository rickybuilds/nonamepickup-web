#!/usr/bin/env bash
# One-time upgrade from the audited Classic preview and private Wrapped checkouts.
set -Eeuo pipefail
trap 'echo "Stopped at line $LINENO. Check the preceding output." >&2' ERR
api=/var/www/tfcbot
web=/root/noname-v3
db=/root/tfcbot/elo.db
base=4c2149744809e0e09323d452797a7c442e6380f7
target=c15ac5a4a04a90c391543be9001ee5a1bea82f4b
old=fa3ca5b7456c563b3a55df0fca860333ccf04641
new=$(git -C "$web" rev-parse FETCH_HEAD)
[[ $EUID == 0 && -s $db && -f $api/v3/.noname-v3 ]]
[[ $(git -C "$web" rev-parse "$new^") == 43d470af5a4d10d197d88659409972a4d734658b ]]
[[ $(git -C "$web" branch --show-current) == feature/v3-wrapped && $(git -C "$web" rev-parse HEAD) == "$old" ]]
[[ $(git -C "$api" branch --show-current) == feature/v3-match-preview-api && $(git -C "$api" rev-parse HEAD) == "$base" ]]
for repo in "$web" "$api"; do git -C "$repo" diff --quiet HEAD --; done
systemctl is-active --quiet noname-wrapped.timer
pm2 describe tfcapi >/dev/null
pid=$(pm2 pid tfcapi)
if ! grep -Fx "$db" < <(readlink /proc/"$pid"/fd/*) >/dev/null; then
  echo "Could not verify that tfcapi has $db open. No update made."
  exit 1
fi
# Keep the PM2 runtime unchanged. npm's node package may nest the binary.
tools=/root/noname-build-node24
legacy=/root/wrapped-only-server/build-tools/node_modules
buildpath=
for bin in "$tools/node_modules/node/bin" "$legacy/node/bin" "$legacy/.bin" \
           "$legacy"/node-linux-*/bin /root/.nvm/versions/node/v24.*/bin "$(dirname "$(command -v node)")"; do
  if [[ -x $bin/node ]] && "$bin/node" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)'; then
    buildpath="$bin:$PATH"
    break
  fi
done
if [[ -z $buildpath ]]; then
  echo "Installing a private Node 24 build runtime in $tools"
  mkdir -p -m 700 "$tools"
  npm install --prefix "$tools" --no-save --no-package-lock --no-audit --no-fund node@24
  buildpath="$tools/node_modules/node/bin:$PATH"
fi
PATH="$buildpath" node -e 'console.log("Build runtime",process.version); if(parseInt(process.versions.node)<24)process.exit(1)'
cd "$api"
git fetch origin refs/heads/feature/pickup-audit-api
[[ $(git rev-parse FETCH_HEAD) == "$target" ]]
backup=$(mktemp -d /root/pickup-upgrade.XXXXXXXX)
echo "Backup: $backup"
cp -a "$api/v3" "$backup/v3"
git archive "$target" scripts/event_audit.py scripts/wrapped_events.py | tar -x -C "$backup"
seed="$db.event-audit.json"
if [[ -f $seed ]]; then cp -p "$seed" "$backup/previous-index"; fi
echo "Auditing the live database read-only. This can take several minutes."
(umask 077; ionice -c3 python3 "$backup/scripts/event_audit.py" "$db" > "$backup/events.json")
python3 - "$backup/events.json" <<'PY'
import json,sys
a=json.load(open(sys.argv[1]))
print(a['matches'], a['totals'])
if not a['matches'] or not a['totals'].get('killRows'):
    sys.exit('Empty audit')
PY
# Preserve both original commits as local rollback references.
git -C "$web" branch "backup/$(basename "$backup")" "$old"
timer=0
switched=0
published=0
finish() {
  rc=$?
  trap - EXIT
  set +e
  if ((rc)); then
    echo "Update stopped. Check $backup and the preceding error."
    if ((switched)); then
      git -C "$api" switch feature/v3-match-preview-api && pm2 restart tfcapi
    fi
    if [[ -f $backup/previous-index ]]; then install -m 600 "$backup/previous-index" "$seed"; fi
    if ((published)); then cp -a "$backup/v3/." "$api/v3/"; fi
    if [[ $(git -C "$web" rev-parse HEAD) == "$new" ]]; then
      git -C "$web" switch "backup/$(basename "$backup")"
    fi
  fi
  if ((timer)); then systemctl start noname-wrapped.timer || exit 1; fi
  exit "$rc"
}
trap finish EXIT
timer=1
systemctl stop noname-wrapped.timer
while systemctl is-active --quiet noname-wrapped.service ||
      [[ $(systemctl show -p ActiveState --value noname-wrapped.service) == activating ]]; do sleep 3; done
cd "$web"
if [[ $(git config --bool core.sparseCheckout || true) == true ]]; then
  git sparse-checkout add api/src/db scripts apps/web
fi
git merge --ff-only "$new"
[[ -s api/src/db/weaponTotals.sql && -s scripts/wrapped_worker.py ]]
cd "$api"
install -m 600 "$backup/events.json" "$seed.next"
mv "$seed.next" "$seed"
if [[ $(git config --bool core.sparseCheckout || true) == true ]]; then
  git sparse-checkout add scripts api/src
fi
git switch -c feature/pickup-audit-api "$target"
switched=1
[[ -s scripts/event_audit.py && -s api/src/db/weaponTotals.sql ]]
pm2 restart tfcapi
url='https://nonamepickup.servehalflife.com/api/player/1291623909950754817/granular?matchId=5J3Z9T&includeSample=1&limit=20'
curl -fsS --max-time 20 --retry 8 --retry-all-errors --retry-delay 3 "$url&review=$(date +%s)" |
  python3 -c 'import sys,json; s=json.load(sys.stdin)["data"]["sample"]; print(s); sys.exit(0 if (s["enemyKills"],s["teamKills"])==(108,12) else 1)'
cd "$web"
published=1
PATH="$buildpath" VITE_WRAPPED=review bash scripts/publish-v3.sh
# Keep the prior private recap available while the new cache builds.
trap - EXIT
systemctl start noname-wrapped.timer
systemctl start noname-wrapped.service
journalctl -u noname-wrapped.service -n 8 --no-pager
systemctl is-active noname-wrapped.timer
echo "Check the authenticated /v3/wrapped-data/status page for the new cutoff."
