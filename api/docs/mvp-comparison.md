# Compare Hampalyzer, TFCStats, and NN MVPs

This standalone scraper reads completed matches and their external links from
`ELO_DB`, fetches the original awards, and writes a CSV or JSONL report. It opens
SQLite read-only and never imports, recalculates, or replaces MVP records.

| Report field | Source |
| --- | --- |
| `hampalyzer_mvp` | `.mvp` star beside a player in the original Hampalyzer summary |
| `tfcstats_gold` | TFCStats trophy with `title="1st"` |
| `tfcstats_silver` | TFCStats trophy with `title="2nd"` |
| `tfcstats_bronze` | TFCStats trophy with `title="3rd"` |
| `noname_mvp` | Persisted NN game winner in `matches.nn_mvp_*`, as used by the website |

Hampalyzer repeats its game MVP star in the round tables. The scraper deduplicates
by player page URL; two appearances do not count as two game awards. Multiple
distinct starred players remain separate entries.

The local NoName parser's `is_mvp`/`match_round_mvps` result is a different award
from the NN game winner and is deliberately not substituted for it. The scraper
recovers original Hampalyzer stars even when local round MVP records have been
replaced by a NoName parser import.

## Install once

From the website's `api` directory on the server:

```bash
cd /var/www/tfcbot/api
npm install --prefix scripts/mvp-comparison
npx --prefix scripts/mvp-comparison playwright install --with-deps chromium
```

The browser dependency is isolated from the API server's normal dependencies.
The existing API installation supplies `better-sqlite3`, `cheerio`, and `dotenv`.
TFCStats renders its podium in JavaScript, so the tool uses headless Chromium to
read the actual trophy labels. It does not infer medals from table order, colors,
kills, or a locally invented scoring formula. No login is needed.

Run installation and the scraper as the same operating-system user so Chromium
is available in that user's browser cache.

## Run the supplied example

```bash
node scripts/mvp-comparison --match ETPPTF --out /tmp/mvp-example.csv
```

The external award labels were inspected on the live pages supplied for this
match on December 2, 2026:

| Source | Expected result |
| --- | --- |
| [Hampalyzer](https://app.hampalyzer.com/parsedlogs/fun-2026-Nov-30-21-42/) | cole |
| [TFCStats](https://www.tfcstats.com/pickup/fun-stuff-east-fry-baked-lg-nov-30-2026) | Gold: cole; silver: -FOOC- MightyMouse; bronze: Emilio!.ar |
| NN game MVP, from the supplied database export | MightyMouse |

The NN result reflects the database at export time; the scraper reports whatever
winner and formula are currently persisted when it runs.

## Export games

```bash
# Latest 100 completed matches (the default)
node scripts/mvp-comparison --out /tmp/mvps.csv

# All completed matches, newest first
node scripts/mvp-comparison --all --out /tmp/all-mvps.csv

# Explicit database path and full structured results
node scripts/mvp-comparison --db /root/tfcbot/elo.db --limit 500 --out /tmp/mvps.jsonl

# Fetch awards again, ignoring previously cached successful results
node scripts/mvp-comparison --match ETPPTF --refresh --out /tmp/mvp-refreshed.csv
```

The script uses the API's existing environment/configuration to resolve `ELO_DB`
unless `--db` overrides it. Output files must not already exist. Choose a fresh
filename for another run. The default delay is one second between matches;
`--delay-ms` can adjust it. `--timeout-ms` defaults to 30000 for each request,
navigation, or award wait. Large histories can take substantial time.

Successful external results are cached under `api/.cache/mvp-comparison`, keyed
by source and full URL. Rerunning reuses those results while reading NN winners
fresh from SQLite. `--cache-dir` selects another location. Failed and incomplete
sources are fetched again on the next run. Cached results retain their original
fetch timestamps.

CSV contains source names, optional Steam IDs, NN scores/formula, agreement
columns, source URLs, status, errors, and fetch timestamps. JSONL also preserves
the original award markers, player-page links, star appearances, and cache state.
Progress goes to stderr. Each completed match is written immediately.

Steam IDs are taken from Hampalyzer's game-page roster tracker links and TFCStats'
pickup API player identities. Hampalyzer's starred `p<account>.html` link is matched
to the account component of those explicit full IDs; ambiguous IDs remain unknown.
Player pages are a fallback when the game page has no matching identity link.
The corrected Hampalyzer identity parser automatically bypasses older Hampalyzer
cache entries, while existing TFCStats cache entries can still be reused.
The TFCStats API is used only for identity, never medal
ordering. Failed identity lookups leave names intact and include a note. Agreement
uses exact Steam IDs; it reports `unknown` when either identity is unconfirmed.

Missing links are labeled `missing_url`. A valid Hampalyzer summary without stars
is `no_award`. TFCStats without a gold marker after the timeout is `error`; missing
silver or bronze is `partial`. HTTP failures and markup changes are explicit
per-source errors, never silent fallbacks to local imported MVPs. All selected
matches remain in the report even when a source fails. Exit status is 1 when any
external source errors or returns an incomplete podium, otherwise 0.

The database selection and NN values are a snapshot taken at startup. The database
connection closes before any external requests begin. No production service or
schema changes are needed.
