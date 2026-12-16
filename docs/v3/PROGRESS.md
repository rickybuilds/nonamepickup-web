# NoName Pickup V3

Start here. Branch `v3` starts at `568c8cd` on main. Production still uses the root HTML pages.

From the V3 checkout with Node 24 and npm, run

```sh
cd apps/web
npm ci
npm run dev
```

For a local production bundle run `npm run build` then `npm run preview`. Both servers read the public homepage feeds listed in [API.md](API.md). No local database or bot credentials required. The build alone needs a host with those same /api paths.

See [the server preview guide](PREVIEW.md) to publish under /v3/ alongside the main site.

## December 13, 2026 · Phases 0–2

- Finished the [repository audit](AUDIT.md) across [40 HTML files](FEATURE-INVENTORY.md), [118 mounted Express paths](API.md), [database ownership](DATABASE.md), calculations, delivery and access boundaries. Deployment-specific verification is deferred to release.
- Built the isolated [web app](ARCHITECTURE.md) and [design system](DESIGN-SYSTEM.md). Added queue and live scores, activity windows, match search, team rosters, newswire, spotlight, Elo changes, MVPs, map rankings, legends, daily records and a directory. Existing pages and the backend remain in place.
- TypeScript and Vite built successfully with third-party module directive warnings. Reviewed desktop and phone layouts with public data. No automated tests run under repository instructions.

## Phase 3 · Player pages

- Added searchable standings, a shareable profile and two-player comparisons. Homepage links now enter the V3 player pages. Matches, maps and speedruns still open the established pages.
- Built at both / and /v3/. Reviewed desktop and mobile layouts with public data. The production web server was not changed. No tests run under repository instructions.
- The V3 event tab provides summary data, aliases, role time, rivals, filters and a paged log. Keep the classic profile link available for the original detailed breakdowns. Before cutover review data parity, including empty history, linked IDs, restricted ratings, unclassified events and the 5,000-row ceiling.

## Phase 4 · Matches and maps

- Added the searchable match archive, game reports with round stats and capture timelines, and a map directory with player records and rivalries.
- Restored the 💎 supporter badge. Linked the new pages from home and player views. Replay links and map layers use the existing viewers.

## Phase 5 · Analysis

- Added the analytics overview, career and per-game records, map and weapon rankings, capture and estimated defense ratings, and per-player MVP scoring details.
- Reconciled PKZCKG with the report. The base of 50 plus 74.04, −4.89, 18.69 and 4.31 gives 142.15 raw. The four display categories sum to 80.7. On phantom_lg the capture sample for davjs scored 8.143 and conceded 5.857 per game, giving +2.29 net over seven games.

## Match detail follow-up

- Restored the eight original dashboard views, including filtered CSV, full JSON, class playtime, building details and recorded Map Vision playback. Removed the duplicate rating list, capture timeline and scoreboard below the dashboard. Player / Class shows the full-match Elo change next to each name when public.
- Compared 2NNEMT against the original. The 29:58 match shows 261 and 227 kills, 43,732 and 39,850 damage and a 100–80 score. The scoreboard docks outside the replay area by default. Layers includes the option to float it again.

## Phase 6 · Spectating

- Added live.html for GameWatchParty, live scores, captures, rosters and the waiting queue. The player loads on request. The broadcast is shared across scoreboards.
- Added round-playback.html with recent matches, round availability and match ID lookup. The standalone viewer shares the report's Map Vision renderer.
- Reviewed the active siege match GFMMDQ and the GameWatchParty embed locally. Reviewed 2NNEMT round 1 on desktop and mobile. Multiple simultaneous matches still need review.

## Phase 7 · Speedruns

- Added the speedrun hub, map catalogue, map detail, runner profile and replay pages. Updated V3 navigation and the runner link on pickup profiles. FFL stays separate and Predictions keeps its existing destination.
- Preserved the timer feeds and comparisons. Fixed a display issue that dropped a millisecond when converting replay times to fractional seconds.
- Reviewed desktop and mobile layouts with public data. Played mortality_lg through the local /v3/ preview with textured geometry. Its leaderboard, replay and finish split all displayed 0:30.912.

## Phase 7.5 · Community

- Added Defense IQ, Missed Votes, Community Honors and Identity History. Defense IQ uses the shared script and history available before the selected match. Identity History displays masked addresses. Phase 8.5 limits tag submission to the root release.
- Added player search across V3 with the / shortcut, grouped navigation and direct links from match reports and profiles.
- Reviewed all four pages locally with public data on desktop and mobile. No public tags were submitted.

## Phase 8 · Shared services

- Moved standings out of app.js. Shared record, identity, MVP and combat filters now serve multiple routes. Analytics and defense ratings use one report delivery helper.
- Documented [clients and compatibility](API.md). The separate Discord bot and production API were not modified.

## Phase 8.5 · Final hardening

- Updated rating privacy, preview isolation, simultaneous live selection, classic link handling and player drilldowns.
- Added paginated archive filtering, lightweight player lookup, profile standings rank and deferred recording metadata.
- Both builds passed. See the [release review and rollback plan](RELEASE.md). Phase 9 remains on hold pending isolated runtime review and separate release approval.
