# NoName Wrapped

## Private preview

Use Python 3.10+, Pillow, a bold TrueType font and IANA time zone data (tzdata on Windows). From the web repository root run these commands against a consistent private SQLite backup containing the website canonical_match_mvps view.

    python scripts/wrapped.py ../database/elo.db wrapped-data 2026 --until 2026-11-28 --zone America/New_York --side-games
    python scripts/wrapped_cards.py wrapped-data C:/Windows/Fonts/impact.ttf
    python scripts/wrapped_preview.py

Open http://127.0.0.1:8726/wrapped.html or append ?year=2026&id=DISCORD_ID. Match and replay links open the existing website.

## Annual refresh after approval

1. Wait for eligible matches and imports to finish. Obtain a verified SQLite online backup including committed WAL changes. Keep the backup outside the site. Verify disk space and PRAGMA quick_check on the copy.
2. Prefer an offline workstation. On a small Linux host use one low priority process off peak, away from imports and replay work. SQLite uses a read-only transaction, one thread and a 16 MiB page cache. The script streams events per match and retains player summaries and rating histories. No application startup job is needed.
3. Build into a fresh private staging folder. Start defaults to January 1. The --until local date is exclusive. Set --start and --zone explicitly for custom windows. Only enable --side-games after reviewing publication of virtual casino results, predictions and 1v1 records. Anyone who has the URL can see the included details, regardless of private Discord replies.

    nice -n 15 python3 scripts/wrapped.py /private/elo.db /private/stage 2026 --until 2027-01-01 --zone America/New_York --minimum 10

4. Copy earlier numbered year folders into staging. Run the card renderer against staging using the installed font. It refreshes all images and years.json. Restore original prior-year images before release to keep them frozen. Check lastMatch, coverage and first tracking dates against the backup. Repeat and compare hashes. Verify public and hidden ELO profiles, missing stats, cards and several activity levels.
5. After approval publish only years.json and numbered folders of JSON and PNG under wrapped-data alongside the website changes. Use a versioned release with an atomic switch, retain the previous version for rollback and refresh cached manifests and cards. Exclude local preview files, logs and databases. No schema changes or production processing jobs are required.
6. Once the site and image URLs work, release the bot through its normal process. Configure WRAPPED_GUILD_ID and the usual Discord credentials. Run node scripts/register-wrapped.js once in the bot environment. It upserts only the guild command. WRAPPED_ORIGIN overrides the site origin. Verify private replies before offering public shares.

## Counting rules

- Completed pickups by creation time. Rosters determine results, relationships and win rates. Ties stay in the denominator. Rate awards require the configured sample. Percentiles count strictly lower totals among qualifying players. Combat rankings exclude accounts without stats.
- Aggregates use website Steam links including non-roster appearances. Shared links are excluded. A second profile-style query checks kills, caps, deaths, damage and conc jumps and counts distinct linked matches. Scoreboard points are never converted to captures.
- Canonical match MVP awards avoid duplicated historical round winners. No double-round awards are inferred. NoName MVP, flag tracking and side games have separate coverage.
- Streaks reset on logged deaths and round boundaries. Rivalries require two roster IDs. Early cap is round time, not carry duration. Replay links are best effort. Distance uses player-round totals.
- Prediction returns use single-stake settled markets with transactions in the period. Casino numbers are stake and payout movements. Duels use completion time. Side games never influence pickup rankings.
