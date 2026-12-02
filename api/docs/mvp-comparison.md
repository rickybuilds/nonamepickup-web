# Fast MVP comparison collection

Normal runs use HTTP requests rather than Chromium. Four matches are processed
in parallel, with at most four simultaneous HTTP requests and a 150 ms minimum
gap between request starts. SQLite is opened read-only and closed before fetching.

## The Hampalyzer JSON we already have

Our local NoName parser retains its complete structured Hampalyzer result in:

- `match_parser_results.result_json`, including the upstream `hampalyzer` summary
  and `rounds[].teams.*.players[].is_mvp` awards.
- `NONAME_PARSER_DATA_DIR/<matchId>/result.json`, normally beneath
  `/var/lib/noname-parser`.
- Its authenticated private `GET /api/matches/:id` route, normally at
  `127.0.0.1:3210`. Do not expose that private service to run this collector.

The existing importer already projects those JSON awards into `match_round_mvps`.
`--hampalyzer-source local` reads that small table plus `match_stat_imports` to
confirm provenance. No HTML scraping or full JSON/events export is necessary.
Missing/unsuccessful/unrecognized imports are explicitly unavailable; there is
no automatic public-page fallback.

The CSV's `hampalyzer_origin` distinguishes `local_hampalyzer_core` from
`preserved_hampalyzer_import` and `public_hampalyzer`. Local-core results may differ
from the external website if parser versions/statistics differ; they are not a
claim that the current public Hampalyzer page was checked. Each local row says so
in its note. To get the original public star, use `--hampalyzer-source web` (default).

The checked original Hampalyzer upstream stores JSON internally in PostgreSQL,
but its `/parsedlogs/:log_name/` handler renders HTML. A public per-match JSON GET
route was not found in that revision. Our private JSON API is a separate service.

## Export a small database for the PC

The earlier matches-only database contains NN results and links, but not the
local Hampalyzer award projection. On the server, choose a fresh output filename:

```bash
sqlite3 -readonly /root/tfcbot/elo.db \
  ".dump matches" \
  ".dump match_round_mvps" \
  ".dump match_stat_imports" \
  | sqlite3 /tmp/mvp-pc-input-v2.db
```

Download `/tmp/mvp-pc-input-v2.db` into the PC's website `api` directory. This avoids
copying the multi-gigabyte event/statistics/JSON tables.

From `C:\Projects\nonamepickup-web\api`, using a Node version compatible with the
installed native SQLite module (Node 24 on the checked PC):

```powershell
# Both local awards; only TFCStats needs network requests
node scripts/mvp-comparison --db .\mvp-pc-input-v2.db --all --hampalyzer-source local --out .\all-mvps-api.csv

# TFCStats API + NN first, using the existing matches-only snapshot
node scripts/mvp-comparison --db .\mvp-pc-input.db --all --sources tfcstats --out .\tfcstats-api.csv

# Local Hampalyzer + NN only, without network requests
node scripts/mvp-comparison --db .\mvp-pc-input-v2.db --all --sources hampalyzer --hampalyzer-source local --out .\local-mvps.csv

# Original public Hampalyzer stars + TFCStats API + NN
node scripts/mvp-comparison --db .\mvp-pc-input.db --all --out .\all-mvps-web.csv
```

If `$node24` already points to the compatible executable, replace `node` with
`& $node24`. Restart a running older collector to load the changed code. Use a new
output filename; successful prior external results remain cached.

## TFCStats API and ambiguous medals

One request goes to `https://www.tfcstats.com/api/pickup/<slug>` for each uncached
match. The collector joins player IDs with full Steam IDs and ranks the existing
API round `points` totals. It does not invent a performance formula or use kills.
With equal complete round coverage, sum and average order are identical.

The order was cross-checked against published trophy labels on two live games:

| Match | Gold | Silver | Bronze |
| --- | --- | --- | --- |
| ETPPTF, fry_baked_lg | cole | -FOOC- MightyMouse | Emilio!.ar |
| NFF2NK, castra_b6 | rufi0 | EDEdDNEdDYFaN | ricky |

This is sample evidence, not verification of every edge case. Unequal round
coverage, missing/duplicate point rows and ambiguous identities are explicit
errors. Equal totals leave tied and lower medals unresolved (`partial`), keeping
unambiguous higher medals. No arbitrary tie breaker is used. Fewer than three
players gives a partial podium. `tfcstats_method` records the method used.

Exceptional matches can be reviewed using explicit browser mode:

```powershell
npm.cmd install --prefix scripts/mvp-comparison
npx.cmd --prefix scripts/mvp-comparison playwright install chromium
node scripts/mvp-comparison --db .\mvp-pc-input.db --match MATCHID --sources tfcstats --tfcstats-mode browser --out .\review-match.csv
```

Only browser mode needs Playwright/Chromium. On Linux browser installation may
need `--with-deps`. Browser mode reads actual trophy titles and uses the API only
for player identity. Normal runs need only the existing API dependencies.

## Options, caching and output

- `--concurrency 1..8`: default 4; bounds match batches and shared HTTP concurrency.
- `--delay-ms N`: default 150, between HTTP starts rather than games. `0` removes
  pacing but retains the concurrency cap. Local/cached results incur no pause.
- `--sources all|tfcstats|hampalyzer`: default all. Excluded sources are
  `not_requested`; NN is always included. A later all-sources run reuses successful
  TFCStats caches. Do not combine separate single-source reports to fill fields
  in the dashboard: its last occurrence replaces the whole match row.
- `--limit N`: latest N completed games, default 100. `--all`: every completed
  game. `--match ID`: one game. Output remains newest first.
- `--timeout-ms N`: default 30000 per HTTP request/navigation/award wait. HTTP
  429/503 responses retry up to twice using Retry-After or exponential backoff;
  requested waits over 60 seconds are reported for a later retry instead.
- `--db PATH` overrides configured ELO_DB; the default is `/root/tfcbot/elo.db`.
- `--out PATH` is required and must not exist. `.jsonl` writes structured records;
  other extensions write CSV. The dashboard accepts the original award columns
  plus the new origin/method metadata.
- Successful external results are cached in `api/.cache/mvp-comparison`, keyed by
  source, mode/version and URL. Valid earlier trophy-label caches can be reused
  in API mode. `--refresh` bypasses caches; `--cache-dir` chooses another directory.
  Local awards are read fresh. Repeated URLs within a run share one pending result.
- Errors and missing sources stay explicit. Match progress goes to stderr. Identity
  agreement requires confirmed Steam IDs. No schema, rating or MVP data is changed.
- Exit status is 1 for external errors/partial results, otherwise 0. Inspect coverage
  before publishing as `data/mvp-comparison.csv`.
