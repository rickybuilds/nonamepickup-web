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
| 7 · Other modes | Speedruns, predictions and league integration | Retain rulesets, splits, permissions and independent deployment boundaries |
| 8 · Services | Consolidate shared backend logic | Document clients of each changed contract including Discord |
| 9 · Release | Explicitly authorized production cutover | Review redirects, backups, rollback, performance and parity first |

The repository audit and homepage preview are complete through phase 2. Phase 3 is next. Production-only checks remain release dependencies in [the audit](AUDIT.md). No existing page is retired. Resolve ownership of adjacent tools before including them in a migration.
