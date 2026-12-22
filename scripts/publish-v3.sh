#!/usr/bin/env bash
# Run from the separate v3 checkout as the checkout owner.
set -euo pipefail
cd "$(dirname "$0")/.."
target=/var/www/tfcbot/v3
if [[ "$(pwd -P)/" == "$(realpath /var/www/tfcbot)/"* ]]; then
  echo 'Use the separate checkout outside /var/www/tfcbot.' >&2
  exit 1
fi
branch=$(git branch --show-current)
if [[ $branch == feature/v3-wrapped && ${VITE_WRAPPED:-} != review ]]; then
  echo 'Use VITE_WRAPPED=review on the review branch.' >&2
  exit 1
fi
if [[ $branch != v3 && $branch != feature/v3-wrapped ]]; then
  echo 'Run this from the separate v3 branch checkout.' >&2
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

if [[ ${1:-} == --update ]]; then
  git pull --ff-only origin "$branch"
  exec bash scripts/publish-v3.sh
elif (( $# )); then
  echo 'Usage: bash scripts/publish-v3.sh [--update]' >&2
  exit 1
fi

# Older match detail GETs may persist MVPs. Require the read-only endpoint
# before replacing the public preview. This check only reads the match index.
node --input-type=module <<'NODE'
const response = await fetch("https://nonamepickup.servehalflife.com/api/matches?archive=1&limit=1", {
  signal: AbortSignal.timeout(10000)
});
if (!response.ok || (await response.json()).previewMatch !== true) {
  throw new Error("Publication stopped. The API needs read-only match support. See docs/v3/RELEASE.md.");
}
if (process.env.VITE_WRAPPED === "review") {
  for (const path of ["wrapped.html", "wrapped-data/years/community.json",
                      "wrapped-data/2026/community.json", "wrapped-data/2026/community.png"]) {
    const check = await fetch("https://nonamepickup.servehalflife.com/v3/" + path, {
      redirect: "manual", signal: AbortSignal.timeout(10000)
    });
    if (check.status !== 401 || !/^Basic /i.test(check.headers.get("www-authenticate") || "")) {
      throw new Error("Publication stopped. Check the Wrapped password gate on " + path);
    }
  }
}
NODE

# Include shared match rendering and playback sources in older sparse clones.
if [[ ! -f assets/js/match-analytics.js || ! -f assets/css/map-vision.css ]]; then
  git sparse-checkout add assets/js assets/css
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
for page in leaderboard player compare matches match map analytics mvp-breakdown live round-playback speedruns speedrun-map speedrun-maps speedrun-player speedrun-replay defense-iq tracker kicked coolest-dude wrapped map-vision-compare mvp-comparison pickup-live pickup-replay replay-v2 prediction-rules predictions vegasodds ping admin-elo index; do
  "${admin[@]}" install -m 644 "dist-v3/$page.html" "$target/$page.html.next"
  "${admin[@]}" mv -fT "$target/$page.html.next" "$target/$page.html"
done
echo 'Published https://nonamepickup.servehalflife.com/v3/'
