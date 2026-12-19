# Pickup statistics reconciliation

Private development snapshot through 11/27/2026 ET. These figures cannot establish December production parity. The review branch contains API changes as well as the browser build. Publishing static pages alone leaves the old API in service.

## What now agrees

The API reads event exclusions derived by the same Python functions as Wrapped. The import tables are untouched. The full scan examined 3,392 distinct IDs present in a player stats, kill or flag table, including non-pickup data and orphans. It excluded 1,312 of 1,681,375 kill rows and 26,278 of 368,977 flag rows. Some rows are placeholders. These counts do not represent distinct games.

| Scope | Evidence |
| --- | --- |
| 5J3Z9T | One of two complete sequences retained. 543 enemy and 94 friendly kills, 137 flag rows retained. Local player API returned 108 enemy and 12 team kills, 25 enemy carrier kills and 120 log entries for Moreno. |
| S25SFP | Six paired infection placeholders excluded. 550 enemy and 78 friendly kills. |
| YNU85H | All 454 rows retained, including a repeated signature backed by the scoreboard. |
| All completed pickups | Local analytics worker returned 3,385 games, 6,730 rounds and 1,643,612 enemy kills. Independent scoreboard sum matched. The 14 completed 1v1s are outside this population. |
| Weapon breakdown | Of 27,181 pickup player rows, 27,036 have weapon rows. Differences fell from 531 to zero among those covered. Eight positive kill totals lack weapon detail. The remaining 137 have no positive kill total. |

515 discrepancies were placeholder bins alongside infection. Two legacy games (5J3Z9T and 6WQG4P) included team kills in 16 player totals. The shared SQL checks every bin and both scoreboard totals before substituting the validated enemy count. That legacy correction table is temporary and rebuilt when opening the connection. Restart after a legacy source repair.

### 2026 Wrapped through 11/27, Eastern

2,533 completed pickups, 2,526 with scoreboards. 1,299 kill rows and 17,821 flag rows excluded. Independent database totals and regenerated community figures agree for the following.

| Metric | Value |
| --- | ---: |
| Enemy kills, also reconciled by event log | 1,234,902 |
| Team kills, scoreboard | 178,467 |
| Deaths | 1,413,290 |
| Captures | 34,451 |
| Enemy damage | 238,025,826 |
| Sentry kills | 82,161 |
| Suicides | 126,345 |
| Kills while concussed | 225,137 |

Older Hampalyzer and TFCStats match fields contained zeros for the last three measures. Wrapped now uses recorded round totals for those placeholders. Never infer the identity of a team-kill victim from the scoreboard. Only 30,854 team-kill events were available. 2,069 games had positive team-kill totals without team-kill logs. Do not treat event-based rankings as complete.

### Open exceptions

- Across all completed pickups, 19 lack player totals, 20 lack round metadata and two lack rating rows. These sets overlap. F35P4N has 516 scoreboard kills without a kill log. A separate non-roster fun ID is outside the completed pickup population.
- Of 27,173 player totals with round data, 81 differ on kills, 64 on team kills, 88 on enemy deaths, 66 on friendly deaths, 86 on enemy damage, 80 on team damage and 48 on concussion jumps. Start source review with ZF72TB, RWWYBC and 2ZBT5S. No differences in captures, touches, initial touches or flag time where comparable. Older damage-taken splits are frequently absent from aggregate fields.
- Eight class durations exceed round duration by more than a second. Seven rating deltas in EB3EQ3 differ from after minus before. No duplicate rating player/match keys. Review source files and adjustment rules before changing any history.
- Keep game counts, rated games, linked player appearances, class-confirmed events and event log samples distinct. No claims about the accuracy of derived MVP formulas, Defense IQ, replay coordinates, speedrun timing, side games, private account operations or unobserved live feeds.

## Read-only repeat procedure

Run from the complete checkout against a private snapshot. Keep output outside the web root. Use a fresh private directory for each run.

```bash
umask 077
out=$(mktemp -d)
python3 scripts/stat_coverage.py "$SNAPSHOT" --pickups
python3 scripts/stat_coverage.py "$SNAPSHOT" --pickups --corrected
python3 scripts/event_audit.py "$SNAPSHOT" > "$out/events.json"
python3 scripts/wrapped.py "$SNAPSHOT" "$out/recaps" 2026 --until 2026-11-28 --zone America/New_York
```

For a final year use the exclusive local end 2027-01-01 after delayed imports finish. The generator validates linked profile totals and community kills before publishing into the output directory.

## Release checks still required

1. Stage the whole branch, including api/src/db/weaponTotals.sql and scripts. Verify the PM2 API working directory separately from the V3 frontend checkout. Do not point the active API at a development database.
2. Generate EVENT_AUDIT_FILE with event_audit.py against the matching database snapshot. Supply its absolute private path to the API for an immediately corrected first request. Regenerate before restart or database replacement. Without that file raw events are visible during the first background scan. Python 3 is required. Check API logs for successful completion before admitting traffic.
3. One low-priority Python process per API instance scans new IDs on a one-minute poll and rescans daily for edits. Reads one match per transaction. Until refresh completes new imports may be uncorrected. Failures retain the last in-memory index. Monitor CPU, memory and lag. Regenerate the full index after restores or in-place repairs. Refresh analytics and wait for old cached reports to expire. No raw rows, stored MVP awards or ratings are rewritten by the index.
4. Confirm parity on the same cutoff for both clients and the private Wrapped worker. Verify hidden profiles, historical direct URLs, real mobile devices and a live match. Configure VITE_NONAME_DISCORD_URL with a verified community invitation before building. Review server compression, hashed asset cache headers and actual Discord embeds separately.
5. Keep release approval, password protection and rollback independent of this audit. No production rollout is included.
