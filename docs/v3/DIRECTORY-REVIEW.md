# NoName V3 directory review

The directory is the footer list defined by Community.tsx. Main navigation, contextual links and direct URLs are separate. No directory changes were made. The last column is for Ricky's decisions. Keep restricted tools off public menus.

## Existing V3 pages

| Page | File | Directory now | Keep or show? |
|---|---|---|---|
| Home | index.html | No, logo | |
| Match archive | matches.html | Yes | |
| Match report | match.html | No, match link | |
| Players | leaderboard.html | No, main nav | |
| Player profile | player.html | No, player link | |
| Compare players | compare.html | Yes | |
| Map directory and map history | map.html | Yes | |
| Analytics | analytics.html | Yes | |
| Defense IQ | defense-iq.html | Yes | |
| MVP breakdown | mvp-breakdown.html | Yes | |
| Watch live | live.html | Yes | |
| Recorded pickups | round-playback.html | Yes | |
| Speedruns | speedruns.html | No, main nav | |
| Speedrun maps | speedrun-maps.html | Yes | |
| Speedrun map | speedrun-map.html | No, map link | |
| Runner profile | speedrun-player.html | No, player link | |
| Speedrun replay | speedrun-replay.html | No, run link | |
| Identity history | tracker.html | Yes | |
| Missed votes | kicked.html | Yes | |
| Community honors | coolest-dude.html | Yes | |
| Wrapped | wrapped.html | Conditional on available archive | |

Support NoName is a conditional external link. It has no separate V3 page.

## New direct pages

Keep these tools unlisted. Map Vision comparison remains available from a match report for comparing two recordings of the same map. Retired replay links open round playback. A bare pickup-live link opens Watch Live.

These builds reuse Classic templates, scripts, styles and shared root assets with V3 branding and URL handling. They are not React rewrites. The first ten ship on every V3 publish. No directory or More menu entries are added.

| Page | File | Directory now | Show? |
|---|---|---|---|
| A. Compare match heatmaps | map-vision-compare.html | No | |
| B. MVP comparison | mvp-comparison.html | No | |
| C. Server latency | ping.html | No | |
| D. Pickup live viewer | pickup-live.html | No, needs feed | |
| E. Pickup replay | pickup-replay.html | No, needs match | |
| F. Alternate replay URL | replay-v2.html | No, needs match | |
| G. Predictions | predictions.html | No | |
| H. Prediction rules | prediction-rules.html | No | |
| I. Vegas odds | vegasodds.html | No | |
| J. Admin Elo | admin-elo.html | No, direct URL only | No |
| K. Muted messages | muted.html | No, operator build only | No |

Admin Elo ships at /v3/admin-elo.html without a password gate added by V3. Anyone with the URL can open it unless the server restricts access. Verify search, replay windows, ledger navigation and pool paging after publishing.

## Muted messages review

Run `node apps/web/direct-pages.mjs /srv/noname-operator-review` from the checkout with web dependencies installed. Use a new private output path. The script creates only the muted messages page and its operator-assets subdirectory. Keep the folder outside the document root. Do not copy it into the public build.

Before enabling the moderator route, match its Classic access rules on the exact V3 path, its operator assets and its data endpoints. Verify denied anonymous requests and successful authorized access separately. Confirm moderator access with an operator. Keep the Classic URLs in service. Unlisted and noindex are not access controls.

## Other checks before cutover

- Keep root /assets/, /data/ and /api/ available. The extra pages are emitted at build time. Review built output, not the Vite development server. The latency template comes from the separate API checkout's ping.html. Sync it when that implementation changes.
- Verify saved live and replay URLs with parameters, map assets, MVP CSV, prediction history, and latency reads on desktop and mobile. Do not submit results as part of a read-only review.
- Separate projects and service routes still need a scope decision. Preserve /ffl/, /spelling/, /spelling-invaders/ and both parent tools, /analysis/dashboard/ and its soldier report, /analysis/soldier/voteresults.html, /docs/server-build.html, restricted HLTV review, /live/, /hltv/, /refactor/ and /craps-activity/. None were added to the directory or converted in this pass.
