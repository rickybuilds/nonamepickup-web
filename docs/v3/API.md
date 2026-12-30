# Public feeds used in V3

## Phase 8.5 · Client changes

- GET /api/matches?archive=1 accepts q, map, result and sort alongside limit, offset and includePending. The result and sort labels are the fixed choices in Archive.tsx. Total counts matching matches before pagination. Timestamp ties use match ID. The response includes archive=true and previewMatch=true. An older server falls back to client-side archive filtering.
- GET /api/match/:matchId/preview shares the detail serializer and skips MVP persistence. Match reports, awards and playback use this route outside the authorized root build. No fallback to the older mutating GET. The ordinary production detail endpoint retains its behavior.
- GET /api/players/search?directory=1 returns directory=true and identity rows without rating or match history. Search includes linked Steam accounts. Quick Find falls back to the bounded leaderboard on older APIs. GET /api/player/:discordId/v3 adds ratings.standings_rank for public players with ten completed games, breaking ties by player ID. Existing ratings.rank keeps its previous eligibility rule.
- Private rank, peak, adjustments, delta and per-map averages are nullable. Private profiles sort after public Elo standings and are excluded from rating gain lists. Shadow replays omit hidden player rows and their validation details. Affected games suppress pools and shares. Public analytics leader rating fields are always null to avoid persisting balances across preference changes.
- See [release review](RELEASE.md) for server prerequisites, remaining compatibility checks and recovery.

## Phase 8 · Shared read services

The public methods, paths, parameters and responses stay the same. These are GET routes under /api. This inventory identifies readers in this repository. The Discord bot is maintained separately. Its HTTP usage is unverified for every row, so keep each route compatible with existing callers. No Discord command, queue file, ingestion format, database schema, rating write or MVP writer changes here.

| Routes | Known clients | Behavior to preserve |
| --- | --- | --- |
| /leaderboard, /players/search | V3 players.ts including QuickFind and standings, classic main.js and index.js. Classic search uses /players/search directly. | Primary Steam selection, hidden ratings, string IDs, date window and order. Only the standings handler adds ranked history. |
| /home, /topplayers | Community.tsx, communityFeeds.ts and classic index.js | Completed game totals, streaks and period deltas keep their original scopes. |
| /player/:discordId/v3, /player/:id/recent, /player/:id/permap | Profile.tsx, HistoryPanel.tsx and classic player.js use profile and recent. No direct permap caller identified. | Distinct canonical MVP matches across linked IDs, admin adjustments, per-map outcomes and profile winner normalization. |
| /player/:id/granular, /player/:id/granular/events | Events.tsx and classic player.js | Identical combat selection for summaries and pages. Only missing Discord IDs permit a linked Steam fallback. Direct Steam lookups remain account-specific. |
| /analytics, /stats/defense-ratings | Analytics.tsx, Ratings.tsx, classic analytics.js and defense-ratings.js | Report-specific cache headers, 503 retry delays, analytics limit and defense summary and selection validation. |

The leaderboard handler now lives in routes/leaderboard.js. lib/playerRecords.js supplies record columns and team membership. lib/playerIdentity.js builds parameterized combat filters and MVP lookups. helpers/reportRoute.js handles compression and delivery through the existing report cache. No additional dependencies are required.

The static preview still uses the production API. Pulling v3 or publishing HTML does not switch that service. Before Phase 9, compare these routes against the prior API on an isolated database copy and confirm external consumers with the Discord bot owner. Keep the production checkout on main until cutover.

GET /api/queue refreshes every 15 seconds while visible. routes/queue.js reads the bot queue and active server snapshots. A successful HTTP response with ok=false is a failure. Use max from the payload and keep active games independent of waiting players.

GET /api/matches?limit=20 refreshes every minute while visible. routes/matches.js defaults to completed 4v4 pickups with eight expected players. includePending=1 changes that scope. Rows sort by created_at descending. serializers/match.js assigns blueTeam and redTeam using ID sets and preserves nullable scores. The public archive remains the source for older matches.

GET /api/matches?limit=20&includePending=1 supplies the in-progress fallback every 30 seconds. Prefer server snapshots and join by match ID. Map alone cannot reliably identify concurrent matches. Missing scores stay unknown.

The following GET requests share a five-minute browser cache and refresh cycle. All require ok=true and use the data property. Queue is the exception with top-level fields. Only the paths used here and above are forwarded by apps/web/vite.config.js.

| Path | Fields consumed | Scope |
| --- | --- | --- |
| /api/home | summary, playerLegends | Completed matches, distinct players, history and record holders |
| /api/stats/players | topActiveList | Two most active in 30 days |
| /api/stats/streaks | currentStreakLeaders | Two longest current winning runs |
| /api/stats/mostGamesAndTies | mostGames | All tied player and day pairs at the maximum |
| /api/stats/mvps?limit=5 | leaders, rateLeader | Distinct MVP games and best rate at 25+ games |
| /api/topplayers?days=30 | id, player, record, delta, hidden | Server caps at 20. Exclude hidden rows before displaying the top ten |
| /api/mapaverages | map, games, games7d, games30d | Completed pickups per map, all time and over the previous 7 and 30 days |

## Mounted route index

At 568c8cd the 117 method declarations in api/src expand to 118 paths. The viewer registers both map and model resources. Prefixes come from app.js and routes/index.js. Enabled features, authentication, file serving and services outside Express are covered in [the audit](AUDIT.md). The index describes code, not deployed availability.

| Source | Method | Mounted path |
| --- | --- | --- |
| api/src/app.js | GET | `/admin/hltv-review` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/auth/options` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/auth/login` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/session` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/auth/logout` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/account/password` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/users` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/users` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/users/:id/reset` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/users/:id/disable` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/statistics` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/players/:steam/history` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/statistics/shots` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/statistics/pipe-timings` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/investigation` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/players/:steam/timeline` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/events/:event` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/storage-summary` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/worker-status` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/jobs` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/demos/:id/upstream` |
| api/src/hltv/router.js | POST | `/api/admin/hltv/demos/:id/actions/:action` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/retention-preview` |
| api/src/hltv/router.js | GET | `/api/admin/hltv/demos/:id/file` |
| api/src/hltv/viewer.js | POST | `/api/admin/hltv/viewer/session` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/page` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/web/:file` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/demos` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/demo/:id/open` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/demo/:id/:file` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/map/:game/:name` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/model/:game/:name` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/sound/:game/*path` |
| api/src/hltv/viewer.js | GET | `/api/admin/hltv/viewer/sprite/:game/sprites/:name` |
| api/src/predictions/router.js | GET | `/api/predictions/config` |
| api/src/predictions/router.js | GET | `/api/predictions/standings` |
| api/src/routes/analytics.js | GET | `/api/analytics` |
| api/src/routes/compare.js | GET | `/api/compare` |
| api/src/routes/coolestDude.js | GET | `/api/coolest-dude/tags` |
| api/src/routes/coolestDude.js | POST | `/api/coolest-dude/tags` |
| api/src/routes/defenseIq.js | GET | `/api/defense-iq/options` |
| api/src/routes/defenseIq.js | GET | `/api/defense-iq` |
| api/src/routes/flagDeaths.js | GET | `/api/map/:map/flag-deaths` |
| api/src/routes/flagDeaths.js | GET | `/api/map/:map/kills` |
| api/src/routes/home.js | GET | `/api/home` |
| api/src/routes/index.js | GET | `/api/leaderboard` |
| api/src/routes/kicked.js | GET | `/api/kicked` |
| api/src/routes/maps.js | GET | `/api/map/:map/players` |
| api/src/routes/maps.js | GET | `/api/map/:map/matches` |
| api/src/routes/maps.js | GET | `/api/mapaverages` |
| api/src/routes/matches.js | GET | `/api/match/:matchId/round/:round/replay-clock` |
| api/src/routes/matches.js | GET | `/api/matches` |
| api/src/routes/matches.js | GET | `/api/match/:matchId` |
| api/src/routes/matches.js | GET | `/api/match/:matchId/preview` |
| api/src/routes/muted.js | GET | `/api/muted` |
| api/src/routes/pickupFlagCarry.js | GET | `/api/player/:playerId/flag-carry` |
| api/src/routes/pickupFlagCarry.js | GET | `/api/player/:playerId/flag-carry-matches` |
| api/src/routes/pickupFlagCarry.js | GET | `/api/player/:playerId/flag-carries` |
| api/src/routes/pickupLive.js | POST | `/api/pickup-live/ingest` |
| api/src/routes/pickupLive.js | GET | `/api/pickup-live/viewer/:serverId/:matchId/:round` |
| api/src/routes/pickupLive.js | GET | `/api/pickup-live/viewer/:serverId/:matchId/:round/snapshot` |
| api/src/routes/pickupLive.js | GET | `/api/pickup-live/viewer/:serverId/:matchId/:round/events` |
| api/src/routes/pickupReplays.js | POST | `/api/pickup-replays` |
| api/src/routes/pickupReplays.js | GET | `/api/pickup-replays/viewer/:matchId/:round/availability` |
| api/src/routes/pickupReplays.js | GET | `/api/pickup-replays/viewer/:matchId/:round/tactical` |
| api/src/routes/pickupReplays.js | GET | `/api/pickup-replays/viewer/:matchId/:round` |
| api/src/routes/pickupReplays.js | GET | `/api/pickup-replays/viewer/:matchId/:round/files/:fileName` |
| api/src/routes/playerIdentities.js | GET | `/api/player-identities` |
| api/src/routes/playerIdentities.js | GET | `/api/player-identities/ip/:steamid/:token` |
| api/src/routes/playerIdentities.js | GET | `/api/player-identities/:steamid` |
| api/src/routes/players.js | GET | `/api/players/search` |
| api/src/routes/players.js | GET | `/api/steam/profile/:discordId` |
| api/src/routes/players.js | GET | `/api/player/:id/granular` |
| api/src/routes/players.js | GET | `/api/player/:id/granular/events` |
| api/src/routes/players.js | GET | `/api/player/:discordId/v3` |
| api/src/routes/players.js | GET | `/api/player/:id/recent` |
| api/src/routes/players.js | GET | `/api/player/:id/permap` |
| api/src/routes/players.js | GET | `/api/topplayers` |
| api/src/routes/queue.js | GET | `/api/queue` |
| api/src/routes/shadowElo.js | GET | `/api/elo-pool` |
| api/src/routes/shadowElo.js | GET | `/api/shadow-elo` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/summary` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/leaderboard` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/external-only` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/missing-internal` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/maps/:map/classes/:classId` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/maps/:map` |
| api/src/routes/speedrunComparisons.js | GET | `/api/speedruns/comparisons/players/:discordId` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/health` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/summary` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/replay/run/:runId` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/replay/:map/:classId/:steamid` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/server-maps` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/maps` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/maps/:map/progression` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/maps/:map` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/players` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/players/:playerId` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/recent` |
| api/src/routes/speedruns.js | GET | `/api/speedruns/records` |
| api/src/routes/spelling.js | GET | `/api/spelling/active` |
| api/src/routes/spelling.js | POST | `/api/spelling/scores` |
| api/src/routes/spelling.js | GET | `/api/spelling/admin/scores` |
| api/src/routes/spelling.js | DELETE | `/api/spelling/admin/scores` |
| api/src/routes/spelling.js | PUT | `/api/spelling/admin/list` |
| api/src/routes/stats.js | GET | `/api/stats/defense-ratings` |
| api/src/routes/stats.js | GET | `/api/stats/capture-ratings` |
| api/src/routes/stats.js | GET | `/api/stats/mostGamesAndTies` |
| api/src/routes/stats.js | GET | `/api/stats/mvps` |
| api/src/routes/stats.js | GET | `/api/stats/matchOutcomes` |
| api/src/routes/stats.js | GET | `/api/stats/summary` |
| api/src/routes/stats.js | GET | `/api/stats/players` |
| api/src/routes/stats.js | GET | `/api/stats/streaks` |
| api/src/routes/status.js | GET | `/api/status` |
| api/src/routes/system.js | GET | `/api/health` |
| api/src/routes/system.js | GET | `/api/supporters` |
| api/src/routes/vegasOdds.js | GET | `/api/vegasodds/:player` |
