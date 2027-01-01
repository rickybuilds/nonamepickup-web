# Wrapped and V3 release review

Target January 1, 2027 in America/New_York, after the last December imports and explicit approval. No scheduled deployment. Follow RELEASE.md for V3 staging, ownership checks and rollback. The earlier standalone feature branch is not a prerequisite for this web branch. Merge the V3 integration into V3 only. Keep the existing /v3/ entry paths reachable when V3 becomes the default site.

## Private review

Use a private consistent SQLite backup with the website canonical_match_mvps view. Install Python 3.10+, Pillow and IANA zone data (tzdata on Windows). Supply a bold TrueType font. Use Node 24 or newer with SQLite support. The following commands run from the website checkout. Choose an output directory outside any published tree.

    python scripts/wrapped.py ../database/elo.db ../database/wrapped-v3 2026 --until 2026-11-28
    python scripts/wrapped_cards.py ../database/wrapped-v3 C:/Windows/Fonts/impact.ttf 2026
    cd apps/web
    npm ci
    node preview-wrapped.mjs ../../../database/wrapped-v3 ../../../database/elo.db

Open http://127.0.0.1:8727/v3/ locally. The dev server listens on loopback only. Do not expose it through a tunnel or proxy. The normal V3 preview reads existing public feeds. Wrapped uses local files and read-only preferences from the snapshot. Share links are disabled in preview. Cards can be downloaded for review. No preview credential or raw archive is bundled.

## Final refresh

1. After midnight Eastern, reconcile outstanding December pickups and wait for rating and statistics imports to finish. Record the final completed match IDs and totals. Obtain a fresh SQLite online backup including committed WAL changes. Never copy a live database file alone. Confirm creation time and final match coverage independently. The time gate cannot prove that a backup is current.
2. Prefer a workstation. If the VPS is necessary, use one low-priority job away from imports, HLTV analysis and replay processing. Allow disk space for the backup and new staged output. The generator uses a read-only transaction, a 16 MiB SQLite page cache, one thread and per-match event reads. Roster histories use additional memory.
3. Start with a new private staging directory. Copy only prior approved numbered year folders into it. Never point the builder at a live archive. From the candidate web checkout, supply the backup and an installed font path.

    nice -n 15 python3 scripts/prepare_wrapped.py /private/backup/elo.db /private/stage-2026 2026 /private/fonts/BarlowCondensed-Bold.ttf

4. The builder checks calendar close, backup integrity, unresolved pickups, profile aggregates, dates and matching cards. It preserves previous years, writes years.json and marks complete years in complete.json. Inspect lastMatch, coverage and first tracking dates in community.json against production totals. Verify the prior years and current player links, hidden ELO, small samples and Discord cards in isolation. Validate the last game manually even if the calendar window is complete.
5. Keep the private archive outside the web root. Never publish wrapped-data, raw JSON, databases or a static alias to the archive. The API alone reads these files. No cron task, database migration or new writer is required.

## Approval and activation

- Build both V3 artifacts following RELEASE.md with VITE_WRAPPED=true. Default builds hide Wrapped. Verify the /v3/ build serves wrapped.html, its assets and player links. Preserve this path for Discord and downloaded cards if the primary V3 build is served at /. The alias must preserve query parameters.
- Only after approval, set WRAPPED_DIR to the absolute private archive path and WRAPPED_RELEASE=approved in the API environment. The server requires both year manifests and rejects the current year and future years until January 1 Eastern. It reads current hide_elo preferences when serving profiles. Exclude /api/wrapped/ from CDN and reverse proxy caching.
- Enable the bot candidate with WRAPPED_RELEASE=approved, the normal Discord credentials and WRAPPED_GUILD_ID. Use its normal deployment workflow and run node scripts/register-wrapped.js once in the bot checkout after the API and V3 URLs work. The guild registration upserts only /wrapped. The command defaults to ephemeral replies. Confirm an individual, community and absent season before announcing the combined launch.
- Roll back by disabling WRAPPED_RELEASE for both services, restoring the prior frontend build and switching back to the previous private archive. Apply the service rollback steps in RELEASE.md if needed.

## Counting and privacy

Use completed pickups by local creation time. Community totals cover every completed pickup. Personal records, activity and map results require a rating change and a roster entry. Teammate records require both players to be rated. Order streaks by rating timestamp and match ID, skipping ties. Peak Elo uses post-match ratings within the year and the current rating if there are no later rating changes. Win rates use wins divided by wins plus losses. Ties count toward pickup minimums and game totals. Omit rates with no decided games, including improvements when either half has no decisions. Rate awards require ten games by default. Linked Steam totals include non-roster appearances. Shared Steam IDs are excluded unless a verified alias is the only linked Discord account on a pickup roster during the reporting period. This covers the account change for Buck without duplicating combat or MVP totals. The website-style aggregate query checks kills, deaths, caps, damage and conc jumps. Class hours reflect logged seconds. Rivalries require two known roster IDs. The canonical MVP view avoids duplicate historical round winners. Flag and replay details have partial coverage. A replay link does not guarantee retention.

Casino balances and prediction histories are excluded from the public experience. They reveal individual wagering behavior and are unrelated to pickup performance. The combined side-game export, including 1v1, remains a private analysis option. The public API strips it, and the final builder rejects side-game archives. Cards contain no ELO or side-game results. Public URLs can be forwarded even if Discord replies are private.
