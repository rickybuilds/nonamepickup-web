# NoName website audit · 12/18/2026

[Classic](https://nonamepickup.servehalflife.com/) · [V3 private-release candidate](https://nonamepickup.servehalflife.com/v3/) · [Existing release runbook](RELEASE.md)

**Recommendation — keep V3 in preview until the event counts agree, existing links have a destination, and the public release path has been rehearsed.** Keep the current architecture. The strongest parts of V3 are the immediate queue and roster, match report navigation, searchable archive and player drilldowns. The biggest regression is having to open a full report to answer questions that Classic answered inside a list.

## Scope and evidence

Read-only review of both live sites on 12/18/2026, with the V3 checkout at fa3ca5b and local Classic reference at 93ce47f. These are source references, not assertions about server revisions. All 20 shared public HTML documents returned 200 at both paths. The extra V3 page, Wrapped, returned 401 without credentials as intended. Of the 31 top-level Classic HTML files, 11 have no same-name V3 build. Separate folders and services are listed below.

**Live** means rendered page observations, **source** means code review and **HTTP** means a document or response was inspected. A successful HTML response does not verify its underlying feeds or interactions. The review included a narrow browser layout; the browser reported a 520 px CSS viewport after a 390 px override. Physical devices, active match transitions, end-to-end playback, writes, admin tools, load behavior and production cutover were not exercised. Counts are snapshots. No production changes or automated tests were made.

## Decisions before launch

### 1. Correct event data across the website — confirmed blocker

Open [Moreno → Events](https://nonamepickup.servehalflife.com/v3/player.html?id=1291623909950754817&view=Events), enter **5J3Z9T** and apply. The filtered tab displays 216 enemy kills and 24 team kills. The [read-only match report](https://nonamepickup.servehalflife.com/api/match/5J3Z9T/preview) gives the same player **108 and 12**. The [event list](https://nonamepickup.servehalflife.com/api/player/1291623909950754817/granular/events?limit=20&offset=0&matchId=5J3Z9T) repeats the 0:08, 0:14 and 0:34 kills. The [summary](https://nonamepickup.servehalflife.com/api/player/1291623909950754817/granular?includeSample=1&limit=20&matchId=5J3Z9T) classifies all 240 as uncertain despite the displayed HWGuy label. Wrapped already reconciles copies separately. The discrepancy is visible to players.

- Give summary, pagination, class totals, rivals, victims, map layers and record calculations one reconciled read source. Trace each consumer first. Only the profile discrepancy was reproduced directly. Keep original logs intact. Process changed matches off the request path and invalidate dependent reports together.
- Use the same source-aware checks as [Wrapped](../../scripts/wrapped_events.py). Retain legitimate same-second kills. Verify infection placeholders, entire repeated streams, missing victim IDs and the TFCStats exact-class confidence mapping in [players.js](../../api/src/routes/players.js). Do not infer a class solely from the weapon.
- Accept when 5J3Z9T gives Moreno 108/12, its whole scoreboard gives 543 enemy kills, the two event views agree through the final page, and the verified cranked burst is four. Also compare [S25SFP](https://nonamepickup.servehalflife.com/v3/matches.html?q=S25SFP) for infection pairs and YNU85H for legitimate same-second events. Reconcile all eligible years, including the pre-2026 history used by career totals.
- Expose coverage. The earlier live 2026 audit had eight pickups missing player totals and 2,069 without identified team-kill logs. Keep scored games in W/L/T. Show “no event log” separately from “zero kills”. Show counted games beside leaderboards. Avoid publishing named friendly-fire rankings as if every game had coverage.

### 2. Rehearse root, API, privacy and archive behavior — release gates

- The current publisher targets /v3/ only. V3 depends on paths outside it, including /assets/tfc/overviews/manifest.json, shared playback resources, map comparison and /api/. Keep them available on the root build. Preserve every existing query string and hash. Do not blanket-redirect /v3/ or /live/ to home.
- [feeds.ts](../../apps/web/src/feeds.ts) uses the read-only match endpoint in preview. At the live root it can switch to the ordinary match endpoint. Confirm simply viewing a report will not inadvertently change MVP history. The community wall is intentionally read-only in review. Rehearse posting on an isolated root build.
- Verify hidden Elo across search, profiles, standings, comparisons, report payloads, map deltas, historical caches, share previews and cards after a preference change. Moreno displayed “Elo private” in profile and comparison. This is not a full privacy sign-off. Keep identity network information masked and omit it from search/social metadata.
- The [review API](../../scripts/wrapped_api.py) and [public archive API](../../api/src/routes/wrapped.js) have different contracts. Public mode reads approved years.json, complete.json, per-player data and PNGs. Stage and validate the approved archive separately. Verify year, manifests, final import coverage, URL generation in the bot and cards, and that /v3/wrapped.html and the new canonical path both work after release. Do not just remove Basic Auth. Never expose /wrapped-data/audit or the private working store.
- Confirm the cutoff is 01/01/2027 12:00 AM Eastern, exclusive. A pickup created just before midnight may finish after it. Publish the final 2026 data after reconciliation and keep a versioned rollback. Hold the launch link if the selected year has no approved files. Keep the rest of V3 usable independently.

### 3. Restore fast repeat-player workflows

1. **Queue everywhere.** Classic surfaced the 6/8 queue while browsing. V3 has “Watch live”, a strong home queue and match-specific status, but lacks the same sitewide reminder. Add a compact 6/8 → 7/8 → Live chip to the header/mobile menu. Reuse the queue feed, deduplicate active players, announce changes only, and link to the correct session. When idle, offer a verified Discord join link and a short “How to play” page. No need to implement web queue writes.
2. **Match inspector.** Keep rows fast. On selection load one read-only report in an accessible drawer with score, roster, MVP, capture timeline, sources, replay availability and full report. Support keyboard navigation, Escape, focus return and preserving page/scroll state. Reuse this in archive, profile and map history. Avoid fetching every report up front.
3. **Share the exact play.** A player Events search for 5J3Z9T left only view=Events in the URL. Preserve filters, page and selected event. Link the event to the correct match, round and calibrated replay position when possible. Fall back to the log if footage or clock alignment is unavailable. Label weapon-13 with the existing Assault Cannon dictionary. A copied link should open the same filtered view.
4. **Match and player search together.** Header search currently addresses players. Add grouped results for exact match IDs, maps, players and commands such as “Watch live”. Send a home search with no recent result to the full archive with its term intact. Keep keyboard and touch behavior equivalent.

## Page-by-page coverage

Each file below is relative to both the site root and /v3/. The last column describes proposed work, not features already shipped.

| Page | Evidence and comparison | Improvement or acceptance criterion |
|---|---|---|
| index.html | Live. Both showed 6/8, 74 games and 63 players in seven days. Both had phantom_lg at 327, Moreno at 445 MVPs and KuKu Bird on 11 wins. V3 adds names in queue, recent matches and a map directory. Classic shows several news stories and six playful cards at a glance. V3 shows one story at a time. | Keep V3's hero. Add “All stories”, visible story position, the best community nicknames and a low-height returning-player layout. Change the daily record dates from 2026-08-12 and 2026-09-28 to MM/DD/YYYY. Label fixed UTC−6 records distinctly from Eastern Wrapped days. |
| matches.html | Live + source. Classic has totals, close games, ties, top map, independent winner and outcome filters, 25/50/100 rows and a timeline drawer. V3 has shareable search, map/result/order/page, fixed 20 rows and one combined result selector. Exact lookup worked but printed “1 matches”. | Restore combinations such as “Blue wins by fewer than 25”, optional density and compact archive context. Explain or consolidate the <25 and ≤25 filters. Include denominator and scope for close games and ties. Use singular labels. |
| match.html | V3 live + Classic source. CARY9X exposed player overview, comparison, round timeline, flag pace, weapons, damage, downloads and playback. Shared dashboard code remains in use. | Label team 1/2 with roster color and current side, especially when rounds swap. Link time-specific highlights, show source coverage, validate external URLs and check availability before promising replay. 4RM98Q has a malformed source URL, and SYU8MW links mixed dates. |
| leaderboard.html | Live + source. V3 adds sortable trend, games, win percentage and linked identity search. Highlights and form remain. Directory text describes a 2,000-player ceiling. | Display qualification and tie handling by the relevant column, preserve sort/search in links, rank only eligible public ratings, and offer a compact phone row with expandable detail. |
| player.html | Live + source. Elo chart, activity, maps, teammates, rivals and granular analysis moved into tabs. Classic had separate server, map, recent and ID filters plus a drawer. V3 history uses one substring search over up to 5,000 rows. Relationship lists show 20. | Restore composable filters and “show all” relationships with pagination. Separate substitutions from roster outcomes. Fix duplicate events first. Put a signature match, main defensive class, attacking style and best teammate near the top when coverage supports them. |
| compare.html | Live + source. [Moreno and KuKu Bird](https://nonamepickup.servehalflife.com/v3/compare.html?p1=1291623909950754817&p2=705975829410217996) matched the profile at 60–44–15 and 58% of decisions. Head-to-head was 62–63 with 16 ties, yet both rounded to 50%. Only 25 of 260 shared games shown. Classic has a verdict and Reset. | Restore the one-line verdict and Reset, use one decimal when close, label decided games and link to full shared history. “KuKu Bird leads by one win” is more useful than two 50% labels. |
| map.html | Live + source. V3 has a directory, matches, standings and rivalries. Carrier deaths and defensive/offensive layers are behind “Explore map event layers”. Opponents count meetings, duos count wins. | Add a small layer preview, supported-round count and copyable filter state. Show pair sample and win rate beside raw wins. Offer both color and unmistakable non-color team labels. Preserve map comparison. |
| analytics.html | Live + source. Players is now Records. Per game, weapons, maps and capture/defense ratings remain. The first report was marked stale at 3,609 games and 1,743,580 kills. It subsequently agreed with Classic at 3,619 games, 175 players, 7,186 rounds and 1,748,245 kills. | Restore generated-at and checked-at timestamps, keep previous data during refresh, and show coverage and formulas. Distinguish analytics stat players from the 187 homepage players. Keep old hashes including #players. |
| defense-iq.html | Live. Both offered Match review and Player + map with the same latest match and team outcome. | Keep both modes. Add round links, highlight the decisive defensive sequence, label unsupported maps and avoid comparing very small samples as full seasons. |
| mvp-breakdown.html | Live. V3 opened CARY9X and Erb's scoring components immediately. Classic started with a lookup. | Distinguish official vs historical award sources and unavailable formulas. Link score drivers to the match and show when rankings are tied. |
| live.html | Live idle state. Both showed identical six players. V3 adds recent recordings and an opt-in Twitch player. The Classic Browser spectator link currently redirects to the homepage. | Put queue and join instructions first while idle. During play prioritize score, clock, side, live caps, roster, Twitch and confirmed spectator handoff. Rehearse two simultaneous sessions, disconnect and match end. |
| round-playback.html | HTTP + source. V3 accepts match, matchId and id plus round. Uses availability and overview resources. It does not cover every older 3D viewer route. | Show missing footage, map or parser status distinctly. Preserve old bookmarks and calibrate any time-based deep links. Verify touch scrubbing, pause, fullscreen and return to the correct match. |
| speedruns.html | Live. Both showed current records, map leaderboard, top maps, recent runs, top runners, recent world records and class/map search. | Keep feature coverage. Add a personal-best vs world-record difference, recent record changes and challenge links. |
| speedrun-maps.html | HTTP + source. Separate map index retained. | Preserve search and paging on return. Show missing record classes and last activity per map. |
| speedrun-map.html | HTTP + live incoming links. Map query URLs retained. | Keep class selection in the URL. Link each result to runner, splits and replay where available. |
| speedrun-player.html | HTTP + live incoming links. Runner ID links and player crossover retained. | Show progression, PBs, attempted vs completed runs and the next closest record. Label unsupported history. |
| speedrun-replay.html | HTTP + source. Links retain map, classId and Steam ID. Separate replay payload. | Defer large viewer assets until requested. Check missing ghosts, touchscreen controls, seeking and slow downloads. |
| tracker.html | Live + source. Both listed 416 records, 272 unlinked, 85 with multiple aliases and 83 with multiple IPs. “Recently seen” also showed all 416. | Define the time window and check whether this is an ordering or a true filter. Show aliases first. Keep connection information minimized. Never imply that a shared network proves identity. |
| kicked.html | Live. Rankings and recent history retained, with search and more results. | Explain what counts as a missed vote, label the period and show misses per opportunity where the denominator exists. |
| coolest-dude.html | Live + source. V3 reads the wall and gates tags to the production root. | Keep preview read-only. Rehearse success, errors, duplicate submissions and moderation on staging. Preserve the community tone. |
| wrapped.html | V3-only. Protected page challenged unauthenticated requests. Links are gated by review state or public availability. | Verify private year switching, public card downloads, profile return paths, Discord previews and past-year stability. Share the corrections with ordinary stats pages. |


## What happens to the 11 Classic-only top-level pages?

These are build differences. A separate service can remain available without a V3 rewrite. Public HTML responded for the nine non-admin/moderation entries. I did not exercise privileged tools.

| Classic file | Recommended disposition |
| --- | --- |
| map-vision-compare.html | Preserve at root. The shared match dashboard still opens this route with comparison parameters through assets/js/match-analytics.js. Verify two selected maps survive the handoff. |
| pickup-live.html | Keep the live pickup viewer accessible from Watch Live when a feed exists. Check a live game before retiring anything. |
| pickup-replay.html | Keep existing pickup replay links and their parameters. Round playback and speedrun replays cover different jobs. |
| replay-v2.html | Inventory saved links alongside the other two viewers using pickup-replay-v2.js. Choose a canonical viewer after verifying old links, rounds, seeking and downloads. |
| ping.html | Bring back a visible latency link near the queue. Preserve Santiago and saved results. Help players choose a server before joining. |
| mvp-comparison.html | Retain a link from MVP breakdown. Comparing performances is a separate task from explaining one score. |
| admin-elo.html | Keep restricted and separate. Verify authorization with an approved operator before cutover. |
| muted.html | Confirm intended audience with moderators. Preserve the established access policy and direct link. |
| prediction-rules.html | Keep beside predictions if retained. |
| predictions.html | Intentionally outside V3 navigation per the release notes. Keep opt-in and separate from pickup records. |
| vegasodds.html | Same separation. Decide whether to maintain or retire with notice. |

Classic's **Browser spectator** link at [/live/](https://nonamepickup.servehalflife.com/live/) redirected to the homepage (302) during review. Restore an actual spectator experience or direct visitors to Watch Live and clearly label the Twitch fallback. Recheck during a live pickup.

Keep a routing inventory outside the top-level page count. [/ffl/](https://nonamepickup.servehalflife.com/ffl/) served its own app. Preserve spelling and spelling-invaders including parent tools, analysis dashboards and soldier voting/results, server-build documentation and restricted HLTV review. Check existing /api/, /hltv/, /refactor/ and /craps-activity/ mappings before changing any catch-all rule. These are dependencies or adjacent projects, outside the functional review.

## Improvements with the biggest reach

### Make shared links useful in Discord

Classic served og:title in 12 of the 20 shared documents. V3 served it in zero. The Classic set covered home, analytics, compare, leaderboard, live, map, matches, MVP breakdown and four speedrun pages. The V3 home response was a 539-byte shell with an empty root and no description. This is a markup check. Discord rendering still needs verification.

- Generate a distinct title, description, canonical URL and original NoName preview image for each public page at build time. Use a small server-rendered metadata response for public match scores, map records and player highlights where appropriate.
- Share a play with match, round and timestamp preselected. Show a fallback match report if the replay is unavailable. Give players a career card alongside yearly Wrapped cards.
- Verify the raw response seen by a logged-out crawler. Keep preview cards generic while private. Exclude hidden ELO and restricted data from text, images and shared caches. Check actual embeds in an approved Discord channel before launch.

### Improve first load and return visits

A compressed-capable HTTP request around 9:45 PM ET returned these transfers with no Content-Encoding and Cache-Control set to no-cache, no-store, must-revalidate. This sample measures individual files, not total page weight or typical load time.

| Versioned V3 asset | Transferred bytes |
| --- | ---: |
| main-DdY_pXXk.js | 300,903 |
| main-Ccgm_YtV.css | 39,304 |
| speedrun-replay-Cr6rh5lw.js | 633,004 |

Enable gzip or Brotli with Vary on Accept-Encoding. Cache public content-hashed assets for a year with immutable and retain previous hashes for open tabs and rollback. Revalidate HTML. Keep sensitive responses private and uncached. Verify compression on first load and browser reuse on repeat visits.

In apps/web/src/main.tsx the lazy route fallback is null. The reveal guard only helps after mounting. I found no app-level error boundary there. Render navigation and a lightweight loading state immediately, let panels fail independently and offer a retry for failed chunks. Track cold and warm transfer sizes, requests, LCP, INP, CLS and p95 API/database latency across home, player, match and replay before and after changes. Check on a phone with a slow connection.

### Keep the club feel and make the next action obvious

- Put **Join Discord** and a short “How to play your first pickup” beside the roster. Explain the 8-player threshold, where to queue and what happens next. At 6/8, a newcomer should know exactly how to fill seat seven.
- Keep V3's orange/navy, Barlow Condensed, IBM Plex Sans and TFC art. Bring back rotating community jokes and a compact queue indicator on deeper pages. Offer opt-in queue alerts and a visible motion preference alongside system reduced motion.
- Enlarge small controls observed around 37–38 px toward a practical 44 px touch target. Check keyboard focus, contrast, chart text alternatives, zoom, long aliases and 320–390 px screens. Recheck on physical devices.
- Standardize US dates, timezone labels, number separators, singular/plural copy and win-rate denominators. Explain coverage gaps alongside the affected metric.
- Later, try a local **My NoName** view with favorite players, recent games and personal records. Build community awards from verified events with minimum samples and ties shown. Keep ordinary stats usable without personalization.

## Suggested delivery order

| Priority | Work | Evidence to close |
| --- | --- | --- |
| P0 before cutover | Reconcile event counts, map every legacy destination, verify access controls and rehearse release and rollback. | Reproducible totals across consumers, working saved URLs, signed-out privacy review, witnessed live pickup and successful rollback rehearsal. |
| P1 launch polish | Restore archive and profile shortcuts, add Discord onboarding and embeds, fix caching, loading states, controls and date consistency. | A new player can join, find a game, inspect a player and share a useful link on mobile. Repeat visits reuse unchanged assets. |
| P2 after stability | Timestamp links, career cards, favorites, expanded awards and native ports where usage warrants them. | Measure successful shares, replay starts, repeat visits and support reports without collecting private player data. |

Update the release inventory before sign-off. RELEASE.md still describes 20 pages while scripts/publish-v3.sh includes 21 with Wrapped. Keep the Classic rollback available through the joint launch.
