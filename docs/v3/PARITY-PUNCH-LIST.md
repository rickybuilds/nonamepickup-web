# Classic and V3 review before cutover

Compared the public root and /v3/ from the same browser at 1366×850 and 375×812 CSS pixels. These are route and rendered-content spot checks. They do not certify every control, chart, nested scroll area or physical device. The live pages were read before these changes. No release or notification actions were performed.

## Authenticated follow-up · December 21, 2026

- Live review from the signed-in browser at 10:26 PM Eastern showed 20 community slides at 1366 and 375 pixels. 2,770 unique completed pickups from 48U9VG to HF2U5V matched the public archive, including 1,197 red wins, 1,185 blue wins and 388 ties. All 18 community match preview IDs resolved. Both 30-slide personal recaps matched their roster records and first/last games. Repeat after the final annual cutoff and check missing imports on the server.
- Removed music from the recording viewer and embedded Map Vision. Wrapped keeps its playlist and preference. Verified playback controls without audio at desktop and mobile widths. Background tabs pause by design. The local preview also reset during extended browser runs, so continuous end-to-end playback remains open. Isolated frame clock checks reached 958021 and 957964 ms at all four speeds. JSON, CSV and WebM exports produced local files.
- Simulated two simultaneous same-map sessions, feed loss, reconnection and ambiguity. Server links now retain a unique archive server key when the live snapshot drops. A physical network interruption and multiple real servers remain unverified.
- Exercised the separate season delivery module with a memory-only SQLite database, fake Discord members and no network. Repeated consent, overlapping workers, opt-out, closed inbox, uncertain send and reinitialization yielded at most one simulated attempt per recipient. This does not verify the deployed bot configuration.
- Local SQLite backup and restore checks passed for elo.db and registry.db. **Exclude the November 28 local game-details.db from recovery.** Its restored copy failed quick_check on detail_events. Page 3074357 references page 3308994 beyond the logical page count of 3293675. Verify a fresh consistent backup from the actual host before cutover. Live database health remains unknown.

## Four-pass follow-up · December 21, 2026

Baseline 135dcb0 on feature/v3-wrapped. Public Classic and /v3/ were compared before publishing any changes. Browser checks used desktop widths (1280 or 1366) and 375 × 812 CSS pixels. This is a sampled comparison of the 20 shared routes, with the mobile pass repeated after confirming the width of each tab. It does not cover every device or input combination.

1. **Gameplay.** Opened all eight report tabs on 9XGA9K, checked archive next/previous navigation and compared both recording lengths and end seeks. Exercised playback, the music toggle and fullscreen. Compared mortality_lg Medic speedrun, camera and finish time. Both sites hid checkpoint rows on phones. V3 now moves the same table below the viewer and restores it on desktop. Checked the local finish at 0:30.912 and resize behavior. Observed CTQXPB on cranked through the round change at 100–0 and recovered from an ended match bookmark. Full-length playback, external stream reliability, simultaneous servers, network loss, exported files and physical touch controls remain open.
2. **Statistics.** Opened all seven analytics views. Both sites initially reported 3,609 matches. The refreshed API returned 3,610, 177 stat players, 7,178 rounds and 1,750,668 kills. On 9XGA9K all eight Defense IQ distributions summed to 100 and the longest class time matched each dominant class. MVP base plus published components reproduced the winner's 187.26 and came within 0.01 of all eight raw scores. This checks published figures, not the underlying model training or every chart.
3. **Quality.** Checked Ricky/Ghosty in both orders and paginated shared games. Verified private Elo for Moreno and 5J3Z9T filters (108 enemy, 12 team kills) on both layouts. Reviewed rufi0, rankings, community and speedrun pages. V3 phantom_lg showed 328 completed (140 blue, 141 red, 47 ties), while Classic displayed 327 of 328. Check original logs for 3YUSFM (60–90) and XKKAWQ (90–80), both recorded as ties, and RWG9LK (red win, missing scores). Local V3 now flags conflicts and missing scores on reports. Verified all three and a normal control at both widths. No records changed.
4. **Private rehearsal.** Rebuilt 2,533 games through November 27 from a local snapshot. All 148 personal records reconciled. All 1,011 distinct linked match IDs resolved to completed rows in the snapshot. Traversed 20 community, 30 Ricky, 30 Ghosty and 22 one-game account slides at both widths. Completed community → personal → leaderboard for Ricky on mobile and Ghosty on desktop. The private bot module ran in memory with mocked Discord and socket replies, covering both testers, wrong room, outsider, pause, resume, finish and simulated rollback. No real delivery or deduplication was exercised.

Both review builds produced 21 pages. In a scratch directory all 20 shared HTML files restored byte-for-byte after replacement. All ten public Classic-only URLs responded to HEAD, and the shared social preview image returned 200. Anonymous requests for Wrapped HTML, community JSON and Ricky JSON returned 401. API 224/224 including optional upstream inputs, spelling 9/9. Keep the release gates below open pending fresh authenticated archive checks, full isolated restore and operator review.

## Public pages

All 20 shared entry points opened at both widths without page-level horizontal overflow. Each row gives the sample used and work still open.

| Shared pages | Observed | Remaining checks |
| --- | --- | --- |
| index | 1/8 queue, 8/29, 64/67, 306/86, 3,605/188 matches and players in the four windows | Watch a queue fill and clear |
| matches, match | Latest mortality_lg report 9XGA9K, V3 score 20–70 | Exercise archive pagination, all report tabs, downloads and back navigation |
| leaderboard, player | Both boards showed 114 ranked, wheaties 4432, CheeseFromTFC 4211, fatal 3970. Both rufi0 profiles showed 3482, peak 3743, −8 and 553–562–181. Both boards dropped one win. V3 profile rank 9 matches the eligible standings. Classic profile overall rank 11 uses a different population. | Repeat with the corrected API. Check inactive, new and private accounts across search and compare |
| player Events | Moreno private Elo label, 5J3Z9T filter in URL, 108 enemy and 12 team kills. Local corrected UI displayed Assault Cannon | Check class and weapon drilldowns on older logs |
| map | phantom_lg 328 loaded, 127 players, Moreno 137. V3 outcome counts summed to 327 | Confirm 46 ties becomes 47 with the corrected API on this sample |
| compare | Initial player selection | Verify two populated rivals and reverse selection |
| analytics | Both showed 3,600 matches, 177 players, 7,158 rounds and 1,746,060 kills during refresh | Recheck snapshot freshness against 3,605 archive games and verify chart series |
| defense-iq, mvp-breakdown | Class view and 9XGA9K coca entry | Independently recompute scores |
| live, round-playback | Idle state and mortality_lg playback entry | Complete both rounds, seeking, mute, fullscreen, live transitions |
| speedruns, speedrun-maps, speedrun-map, speedrun-player, speedrun-replay | Directory, mortality_lg, GhostHunter, Medic replay controls | Verify full replay, camera and export |
| tracker, coolest-dude, kicked | History and community views loaded | Check filters and historical pagination |

## Data fixes in this branch

The read-only local snapshot contained lowercase winners on SJQ6JX (phantom_lg tie) and N94Q99 (castra_b6 blue). Normalizing reads brought mismatched game and record totals from 15 of 157 players to 1 of 157. B2FYGH has a rating change for 737481545216163891 with neither roster listing the player. Confirm the original roster before correcting any source data. Show the missing result separately. Static publishing alone cannot update the shared API.

## Routes to preserve

There are 30 tracked top-level Classic HTML files and one extra live latency page. Nine Classic-only pages and ping.html opened at both widths. Keep admin-elo.html restricted and verify with an operator separately.

- Preserve ping.html outside the tracked build. No latency results were published.
- Preserve map-vision-compare.html, mvp-comparison.html and muted.html with their current access controls.
- Keep pickup-live.html, pickup-replay.html and replay-v2.html. Bare links need a matchId. Verify saved parameterized links before retiring any viewer.
- Keep predictions.html, prediction-rules.html and vegasodds.html separate.

## Release gates still open

- [ ] Verify the authenticated live archive, newest match, missing stats and final annual cutoff. The browser encountered authentication. The local snapshot ends November 28. Traversed 20 community slides and 30 each for Ricky and Ghosty at both widths. Inspected slide links for missing IDs and raw markup only. Open each destination separately before launch.
- [ ] Rehearse fresh community → personal → profiles, award eligibility, audio and sharing on actual phones and desktop. Include sparse accounts.
- [ ] Run optional HLTV comparisons with the upstream checkout, Python and private assets. Local API suite had 220 passes and four skips. Nine spelling tests and the review build passed.
- [ ] Verify old bookmarks, Discord previews, root paths, API versions, permissions, caching, backups and rollback in isolated staging per [release guide](RELEASE.md).
- [ ] Rehearse bot previews and duplicate suppression with delivery disabled. Keep public switching and notifications separate from verification.
