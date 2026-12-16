# Runtime boundaries

The first browser app lives in apps/web with its own package lock. Vite bundles existing artwork from assets/images. React owns rendering, CSS Modules own layout, and TanStack Query owns network state. The search term and selected match ID stay local. A refresh resolves the selection against the latest rows.

- src/main.tsx mounts navigation, queue and results. Queue failure leaves the match list usable.
- src/feeds.ts keeps request paths, polling, cancellation and response types together. Types describe expected JSON. They do not validate every field at runtime.
- src/Results.tsx uses the roster already in the list payload. Selecting a row adds no network request. The desktop view pins details alongside the list. Narrow screens place them below the selection.
- vite.config.js forwards only the homepage feed paths and removes cookies and authorization. Keep authenticated workflows separate from this public preview.

The existing Express service stays under api. Its server.js initializes storage and ingestion, app.js wires middleware and optional routers, and routes/index.js registers common routes. Keep these entry points stable while moving one feature at a time. Extract shared packages when a second consumer needs the same contract.

LiveBoard.tsx combines the queue snapshot and pending results. Results.tsx keeps the completed archive independent of this more volatile list. Community.tsx presents aggregate data from communityFeeds.ts. Query keys deduplicate shared consumers. Polling stops in background tabs under the query defaults. The preview is rooted at / and links to the original site until each destination is migrated.

## Player pages

Vite builds twenty HTML entries sharing main.tsx. Relative leaderboard.html, player.html?id= and compare.html?p1=&p2= links stay under the selected base path. The player screens load in separate chunks. Query state is shared within a page and recreated on navigation.

- players.ts reads /api/leaderboard?limit=2000&days=0. Compute the same visible ranks on both pages after filtering hidden Elo and fewer than ten games. Preserve ties in API order. Search the full response by player name, Discord ID, primary Steam name or Steam ID. Search never reassigns rank. The server supplies 30-day activity and trend history. Inactive standings omit win rate, form and record.
- Profile.tsx consumes /api/player/:id/v3. Trust server aggregation across linked Steam accounts. Suppress peak, changes and history whenever ratings.hidden is true. Do not use the API profile rank, which includes players below ten games.
- HistoryPanel.tsx reads /recent?limit=15 for the overview and requests up to 5,000 rows for the extended views. Exclude admin adjustments from game records. Missing team membership stays unresolved and is excluded from group results. Count games by local start time. Order teammates by shared wins and opponents by losses against them. Win percentages exclude ties.
- Events.tsx requests /granular and /granular/events when the event view is open. The event log uses 20-row offset pages. Filters are exact server values. Imported data coverage can differ from rated match totals.
- Compare.tsx uses /api/compare with two distinct text IDs. The server provides lifetime shared totals separately from the last 25 shared matches. /api/supporters has its own envelope.

## Matches and maps

- matches.html loads 20 matches per page. Search, filtering and alternate sorts fetch the full archive in batches of up to 5,000. The URL stores the filters and page.
- match.html?id= uses /api/match/:id. Roster links use player IDs. Game logs show recorded names separately. Dashboard.tsx mounts the shared match analytics and replay renderer on a dedicated DOM node. IDs take priority over unique name matches. vision.ts docks scores next to the map and groups optional controls under Layers. The prototype comparison link stays on the main site.
- map.html lists maps from /api/mapaverages. map.html?map= requests player records and up to 5,000 matches per map. The existing /assets/js/map-flag-deaths.js viewer loads on demand.

## Analysis

- Analytics.tsx preserves the analytics.html fragments. Overview and records use /api/analytics?limit=5. The rating tabs request /api/stats/capture-ratings or /api/stats/defense-ratings independently. ReportUI.tsx checks cache and refresh headers.
- Capture samples use linked games. Estimated defense samples use class and map team-rounds. The minimum applies to player rankings only. Map charts count team outcomes once.
- Breakdown.tsx reads the match API for the requested ID or latest match. The API owns rankings, formula version, raw components, display scores and the historical award source.

## Spectating

- live.html polls /api/queue every second and checks pending matches every ten seconds. liveData.ts joins records by match ID with a unique map fallback and removes active players from the waiting list. The former /live/ path redirected to the homepage during review.
- round-playback.html?match=2NNEMT&round=1 shares the report renderer, geometry and replay clock. The archive checks each round independently against the availability endpoint and the overview manifest. The old 3D viewer endpoint returned HTTP 410 and directed clients to round playback. Keep the tactical endpoint and existing ingestion paths intact.

## Speedruns

- The runner profile shares ProfileFrame.tsx with pickup profiles. The other four speedrun pages own their markup in apps/web so sparse builds can omit the root HTML files. Keep their element IDs aligned with the shared timer and replay scripts. React renders the V3 navigation and footer outside the timer-owned DOM. speedHelpers.ts supplies map previews and optional supporter badges without starting the classic navigation.
- The timer UI keeps its existing public feeds and identifiers. speedruns.css applies V3 styles over the shared layout. The replay entry alone bundles Three.js 0.165.0 and its matching GLTFLoader. Maps, player models and sprites retain the production asset paths at the site root.
- Replay times use integer milliseconds for formatting. Recorded checkpoint timing and frame-derived splits remain separately labelled. Neither the database nor the Discord bot needs an update.

The local preview forwards the replay loader's /assets/maps/ fallback to the public map worker. Production still uses the original worker URL and site asset paths.
