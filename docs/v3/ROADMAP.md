# Migration order

| Phase | Outcome | Exit condition |
| --- | --- | --- |
| 0 · Inventory | Trace each entry point to its owners | Confirm dynamic routes, upstream writers, auth boundaries and calculation sources |
| 1 · Foundation | Independent web app and design system | Build from the lockfile, load public data, keep production isolated |
| 2 · Home | Queue, live activity, results and community coverage | Account for every old homepage section and navigation destination |
| 3 · Players | Search, rankings, profiles and comparisons | Preserve aliases, linked Steam accounts, rating pools and time windows |
| 4 · Matches | Archive, detailed reports and maps | Retain deep links, score semantics, timelines and upstream reports |
| 5 · Analysis | Ratings, MVP and analytics | Reconcile representative calculations against existing outputs |
| 6 · Spectating | Live and recorded pickups | Preserve clock alignment, map geometry and replay delivery |
| 7 · Speedruns | Records, maps, runner profiles and replay | Retain rulesets, splits, millisecond timing and ghost comparisons |
| 7.5 · Community | Defense IQ, Missed Votes, Community Honors and Identity History | Review all four pages on desktop and mobile with shared player search |
| 8 · Services | Consolidate shared backend logic | Document clients of each changed contract including Discord |
| 8.5 · Final hardening | Privacy, read-only previews, compatibility, player controls and loading | [Review runtime evidence and rehearse rollback](RELEASE.md) |
| 9 · Release | Explicitly authorized production cutover | Review redirects, backups, rollback, performance and parity first |

The preview includes phases 0–7.5. Phases 8 and 8.5 are on the v3 branch and await API deployment. FFL stays independent at /ffl/. The existing Predictions page stays available by URL. V3 omits it from navigation. Keep legacy pages available until release review. Production-only checks are listed in [the audit](AUDIT.md).
