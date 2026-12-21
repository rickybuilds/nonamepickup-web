# Classic and V3 review before cutover

Compared the public root and /v3/ from the same browser at 1366×850 and 375×812 CSS pixels. These are route and rendered-content spot checks. They do not certify every control, chart, nested scroll area or physical device. The live pages were read before these changes. No release or notification actions were performed.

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
