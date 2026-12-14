#!/usr/bin/env bash
# Run from the separate v3 checkout as the checkout owner.
set -euo pipefail
cd "$(dirname "$0")/.."
target=/var/www/tfcbot/v3
if [[ $(git branch --show-current) != v3 ]]; then
  echo 'Run this from the v3 branch.' >&2
  exit 1
fi
if [[ ! -d /var/www/tfcbot || -L "$target" || -L "$target/assets" ]]; then
  echo 'Check the site root and preview directory. Expected regular directories.' >&2
  exit 1
fi
if [[ -e "$target" && ! -f "$target/.noname-v3" ]]; then
  echo 'The preview path already exists and is not managed by this script.' >&2
  exit 1
fi

cd apps/web
npm ci --include=dev
npm run build -- --base=/v3/ --outDir=dist-v3

# Publish only the generated files. Keep older hashed assets for cached HTML.
admin=()
if (( EUID != 0 )); then admin=(sudo); fi
"${admin[@]}" install -d -m 755 "$target" "$target/assets"
"${admin[@]}" install -m 644 /dev/null "$target/.noname-v3"
"${admin[@]}" install -m 644 dist-v3/assets/* "$target/assets/"
for page in leaderboard player compare index; do
  "${admin[@]}" install -m 644 "dist-v3/$page.html" "$target/$page.html.next"
  "${admin[@]}" mv -fT "$target/$page.html.next" "$target/$page.html"
done
echo 'Published https://nonamepickup.servehalflife.com/v3/'
