# Phase 8.5 · Release review and recovery plan

**15 December 2026 · Hold Phase 9.** This review covers the v3 hardening changes following 682e5f6. Production, main, the database and the published preview remain unchanged. Record the reviewed commit with `git rev-parse HEAD` before staging. Release requires separate approval.

## Evidence

| Area | Local review | Still required before cutover |
| --- | --- | --- |
| Builds | Node 24, TypeScript and both Vite builds succeeded. Each produced 20 HTML pages matching the publisher, with 134 referenced build assets present. | Check actual server asset aliases, CDN behavior and direct page loads. Keep /map-vision-compare.html and its dependencies available. |
| Compatibility | Match links accept id and match. Server keys survive live navigation. Ambiguous snapshots stay separate and an unavailable selection has a recovery action. | Replay simultaneous same-map pickups, an ended selection, missing imports, both MVP eras, and links with round and hash parameters. |
| Ratings | Source review covered private rank, peak, admin adjustments, history, map changes, risers, analytics and shadow replay. Report cache version 2 invalidates older stored bodies. | Compare public and private identities on isolated data, including a preference change with warm caches. Check raw responses and ordering. Confirm consumers handle nulls. |
| Player data | Restored weapon, objective, victim, rival and official-class filters. Added linked-account search and standings rank without full leaderboard history. | Compare summary and paged event counts, links, ten-game eligibility, ties, multi-Steam and no-Steam profiles. Confirm Discord usage with the bot owner. |
| Loading | Archive filters run before roster hydration. Badge and timer requests overlap. Recording availability is deferred near the viewport. JS syntax and publisher shell syntax passed. | Measure cold and warm query latency, event-loop delay, request counts and layout shifts on mobile and desktop against the current release. |
| Preview | Tag submissions require a root release on the HTTPS production host. The local proxy accepts reads only. Preview match reads skip MVP persistence. | Confirm the isolated service receives no tag writes or match-triggered MVP updates. Verify proxy rules for the preview route. |

No automated tests, database execution, browser session or server rehearsal was performed for this review. The speedrun replay chunk is 633,004 bytes minified. Vite also warns about dependency module directives. The five-second initial display safeguard remains. Delayed feeds can still show recovery states. Search scans roster JSON, archive pages can move as results arrive, and historical views still have labeled limits. No latency improvement has been measured.

## Stage outside the web root

1. Record the current web and API revisions separately, active Nginx configuration and directories, process manager, service user, API entry point, working directory, environment source, ports, cache paths, cron jobs, ingestion mode and worker ownership. Inspect the running process configuration. A git checkout alone does not identify the running service. Keep credentials outside the release tree and logs.
2. Pin a full checkout of the reviewed commit in a new private release directory. Keep the previous web directory, API dependencies and configuration intact. Build under the deployment account with Node 24. Run the following from the candidate checkout.

```sh
git rev-parse HEAD
git status --short
(cd api && npm ci --omit=dev)
(cd apps/web && npm ci --include=dev && npm run build -- --mode release --base=/ --outDir=dist)
```

3. Back up SQLite with the online backup facility under the database owner, including committed WAL data. Take consistent backups of the applicable MariaDB stores and preserve configuration, queue state and replay artifacts. Record recovery points. Verify restores into private storage. Startup initializes schema, performs cleanup and can start writers. Never aim a rehearsal at live stores.
4. Use isolated copies for baseline and candidate with separate cache directories, local endpoints, sandbox worker paths and no production credentials or outbound bot delivery. For the frontend preview run `NONAME_PREVIEW_API=http://127.0.0.1:PORT npm run dev` in apps/web with PORT replaced by the isolated service port. Public art and video may still use external hosts. Without the override, local public feeds use the production origin. A preview is not a separate database.
5. Complete the review table. Also verify analytics and defense selection, 503 retries and cache refresh, live queue failures, replay clocks, map geometry, speedrun splits, a supporter gem and no Predictions navigation. Compare to the current release using identical inputs. Rehearse the switch and rollback below and record revision, operator, elapsed time and findings. Stop on unexplained differences.

## Authorized production window only

- Refresh backups and record the exact previous web target, API launch definition and proxy configuration. Confirm an operator can reverse each switch. Prevent competing ingestion and maintenance workers. No manual schema change is prescribed here.
- Prepare a versioned static directory containing the contents of apps/web/dist. Serve just the 20 pages and generated files through the site’s static routing. Preserve the legacy asset tree, map comparison page, retained direct URLs, /v3/, /ffl/, /live/, API proxy, SSE streaming, WebSocket upgrades and map worker. Keep stale HTML clients working by retaining previous hashed assets. Never expose repository or API source.
- Switch the API first using the verified service definition and existing environment. Check /api/health, queues, cold report recovery, a known private profile and /api/matches?archive=1&limit=1. Require previewMatch=true and verify the read-only match path. Ensure only the intended workers run. Pause on any discrepancy.
- Switch the static target as one operation using the rehearsed directory pointer or Nginx include. Validate Nginx configuration before reload. Refresh cached HTML and affected API responses. Verify root, all deep links, public/private responses, match details and recordings. Watch errors, latency, database locks, ingest backlog and live updates compared with baseline. The preview publisher only serves /v3/ and is never the root installer.

## Rollback

1. On private data exposure, stop serving affected responses and invalidate shared caches immediately. For broken deep links, missing assets, sustained errors, ingest failures or a material regression, pause rollout and record the failure time.
2. Restore the previous static target and proxy rules, validate the configuration and reload if needed. Revert or disable any preview relying on a newer API. Keep both sets of hashed assets available.
3. If the API also needs reversal, stop the candidate writers, restore the recorded API definition, working directory, dependency tree and environment, then start the prior service once. Keep privacy-sensitive endpoints blocked if the earlier version would reintroduce disclosure.
4. Preserve new match records. A normal code rollback does not restore a database. If data recovery is required, coordinate a writer freeze, preserve current stores, reconcile changes since backup and obtain explicit recovery approval before replacing data.
5. Recheck health, ratings privacy, queue, match ingestion, reports, replay availability, /ffl/ and the old homepage. Record restored versions, lost or delayed work and remediation before another release decision.
