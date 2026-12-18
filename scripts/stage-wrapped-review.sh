#!/usr/bin/env bash
# From the extracted private bundle. Does not edit the active site or reload Nginx.
set -euo pipefail
cd "$(dirname "$0")"
if (( EUID != 0 )); then echo "Run as root."; exit 1; fi
group=${1:-www-data}
getent group "$group" >/dev/null
command -v htpasswd >/dev/null || { echo "Install apache2-utils first."; exit 1; }
target=/srv/noname-wrapped-review
password=/etc/nginx/noname-wrapped.htpasswd
snippet=/etc/nginx/snippets/noname-wrapped-review.conf
for file in "$target" "$snippet" "$password"; do
  if [[ -e "$file" || -L "$file" ]]; then echo "Already exists: $file. Stopping without overwriting."; exit 1; fi
done
[[ -f site/index.html && -f site/wrapped.html && -f site/recaps/2026/community.json && -f wrapped-review.conf ]]
umask 027
echo "Choose a new password for the Wrapped reviewer account (ricky)."
htpasswd -cB "$password" ricky
chown root:"$group" "$password"
chmod 640 "$password"
install -d -m 750 -g "$group" "$target"
cp -R site/. "$target/"
chown -R root:"$group" "$target"
find "$target" -type d -exec chmod 750 {} +
find "$target" -type f -exec chmod 640 {} +
install -d /etc/nginx/snippets
install -m 644 wrapped-review.conf "$snippet"
echo "Staged privately. Include $snippet inside the correct HTTPS server block before validating Nginx."
