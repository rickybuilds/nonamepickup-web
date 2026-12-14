# Storage and ownership

api/src/server.js opens ELO_DB via better-sqlite3. db/index.js enables WAL and foreign keys, initializes schema and cleans analytics. Starting this service can write data. The V3 frontend does not start it.

| Data | Source to trace | Preservation rule |
| --- | --- | --- |
| matches | routes/matches.js and serializers/match.js | Keep match_id, created_at, team membership and nullable scores |
| ratings and user_prefs | db/statements.js | Join on player_id, preserve current profile preferences |
| rating_changes | db/matchPlayers.js and db/statements.js | Preserve per-player, per-match history and fallback roster lookup |
| Queue and live state | routes/queue.js | Bot-owned files are transient. Read failure differs from zero players |
| Game details | db/pickupMariadb.js and pickup/ | Trace pool configuration, staging queue and upload lifecycle before changes |
| Replay and map events | db/schema.js and pickup/ | Preserve round references, coordinates and timeline offsets |

## Schema evidence

The base SQLite snapshot is [elo-schema.sql](../database/elo-schema.sql). It contains 88 index declarations. Runtime db/schema.js also creates indexes on match status/time, map/status/time, rating history by player and match, player/round statistics and NN MVP keys. It rebuilds the canonical view on startup. The table below lists literal unquoted table declarations found in api/src JavaScript, including separate stores. It is not a migration script.

[The audit](AUDIT.md) covers schema dependencies and external writers. Production index state, deployed overrides and retention history cannot be inferred from a source snapshot. No database contents were copied.

| Table | Source |
| --- | --- |
| web_analytics | api/src/db/schema.js |
| steam_profiles | api/src/db/schema.js |
| pickup_kill_rounds | api/src/db/schema.js |
| pickup_kill_locations | api/src/db/schema.js |
| pickup_flag_death_rounds | api/src/db/schema.js |
| pickup_flag_deaths | api/src/db/schema.js |
| pickup_flag_carry_rounds | api/src/db/schema.js |
| pickup_flag_carry_players | api/src/db/schema.js |
| pickup_flag_carries | api/src/db/schema.js |
| match_kill_events | api/src/db/schema.js |
| coolest_dude_tags | api/src/db/schema.js |
| speedrun_external_records | api/src/externalBaseline/repository.js |
| detail_rounds | api/src/pickup/gameDetailsPilot.js |
| detail_packages | api/src/pickup/gameDetailsPilot.js |
| detail_players | api/src/pickup/gameDetailsPilot.js |
| detail_lives | api/src/pickup/gameDetailsPilot.js |
| detail_events | api/src/pickup/gameDetailsPilot.js |
| game_detail_jobs | api/src/pickup/gameDetailsQueue.js |
| game_detail_intake | api/src/pickup/gameDetailsQueue.js |
