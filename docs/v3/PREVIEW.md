# Publish the V3 pages alongside production

The separate checkout belongs outside the public directory. Use a server account with repository access, Node.js 24, npm, Bash and permission to install static files under /var/www/tfcbot. The script requests sudo for file installation when run by a regular user. The existing site must serve static directories with index.html and the same-origin /api/ endpoints.

## Phase 8.5 prerequisite

The publisher checks the public match index for previewMatch=true before installing any static files. If the API is older, leave the current preview in place. No preview command upgrades the production API. Use the [isolated staging instructions](RELEASE.md) to review the new version privately. Local proxy requests allow GET and HEAD only. Public preview builds disable tag posting and use the dedicated read-only match route. They still share public feeds with production.

The current preview requires the [Wrapped authentication gate](WRAPPED-REVIEW.md) and review mode before publication.

## First publication

```bash
git clone --depth 1 --single-branch --branch v3 --sparse "$(git -C /var/www/tfcbot remote get-url origin)" "$HOME/noname-v3" &&
cd "$HOME/noname-v3" &&
git sparse-checkout set apps/web assets/images assets/js assets/css scripts &&
VITE_WRAPPED=review bash scripts/publish-v3.sh
```

## Refresh after a push

Run this from any directory as the user who created the clone. The script checks the checkout location and branch before pulling. If the script is missing, use the first publication commands above. Never pull v3 in /var/www/tfcbot. For clones created before --update was added, first run `git -C "$HOME/noname-v3" pull --ff-only origin v3` after confirming that checkout is on v3.

```bash
VITE_WRAPPED=review bash "$HOME/noname-v3/scripts/publish-v3.sh" --update
```

Open [the preview](https://nonamepickup.servehalflife.com/v3/). Anyone who can access that URL can see it. The production homepage stays at /. A pull alone updates source only. Publishing builds into dist-v3, copies the hashed assets first and switches leaderboard.html, player.html, compare.html, matches.html, match.html, map.html, analytics.html, mvp-breakdown.html, live.html, round-playback.html, the five speedrun pages and the four community pages before index.html. It preserves older assets for cached pages. The local development and preview commands still use /.

If the script reports an existing unmanaged directory, inspect that path before proceeding. If the URL returns the existing homepage or a 404 after publication, check the active Nginx root, index and location rules for /v3/ before changing the site configuration. No service restart is part of this publication.

After publication, open [standings](https://nonamepickup.servehalflife.com/v3/leaderboard.html), [Ricky’s profile](https://nonamepickup.servehalflife.com/v3/player.html?id=255834576742645761) or [compare players](https://nonamepickup.servehalflife.com/v3/compare.html). The publisher adds assets/js and assets/css to older sparse checkouts before building. The server continues to serve class artwork and map overviews from /assets/.

## Matches and maps

Use the same update command to publish [the archive](https://nonamepickup.servehalflife.com/v3/matches.html), [a report](https://nonamepickup.servehalflife.com/v3/match.html?id=PKZCKG) and [the directory](https://nonamepickup.servehalflife.com/v3/map.html). Map profiles use map.html?map=schtop.

## Analysis

The update command publishes [analytics](https://nonamepickup.servehalflife.com/v3/analytics.html), [capture ratings](https://nonamepickup.servehalflife.com/v3/analytics.html#capture-ratings), [defense ratings](https://nonamepickup.servehalflife.com/v3/analytics.html#defense-ratings) and [MVP breakdowns](https://nonamepickup.servehalflife.com/v3/mvp-breakdown.html?id=PKZCKG).

The same update publishes [Watch live](https://nonamepickup.servehalflife.com/v3/live.html) and [Recorded pickups](https://nonamepickup.servehalflife.com/v3/round-playback.html). Open [2NNEMT round 1](https://nonamepickup.servehalflife.com/v3/round-playback.html?match=2NNEMT&round=1) for a recorded example.

The update also publishes [speedruns](https://nonamepickup.servehalflife.com/v3/speedruns.html) and the [map catalogue](https://nonamepickup.servehalflife.com/v3/speedrun-maps.html). From [mortality_lg](https://nonamepickup.servehalflife.com/v3/speedrun-map.html?map=mortality_lg), open Watch world record to review map rendering on the production origin.
