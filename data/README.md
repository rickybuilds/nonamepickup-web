# Published MVP comparison data

`/mvp-comparison.html` loads `/data/mvp-comparison.csv` automatically when present.
Visitors can also open local CSV files directly; those files stay in their browser.
Generated comparison CSVs are ignored by Git.

After deploying the site and installing the scraper, publish a report from `api/`:

```bash
cd /var/www/tfcbot/api
node scripts/mvp-comparison --all --out ../data/mvp-comparison-next.csv
```

Review the scraper's exit status and any source errors before publishing. The
report retains errored rows so the dashboard can show coverage honestly. Then:

```bash
mv ../data/mvp-comparison-next.csv ../data/mvp-comparison.csv
```

For an existing export, copy it to `/var/www/tfcbot/data/mvp-comparison.csv`.
No API restart, schema change or CSV upload endpoint is required. New visitors
will load that report; existing visitors can use **Load published CSV** to reload.
Use normal web-readable permissions for the file. The dashboard requests the
published file without browser caching; it does not poll for later changes.
If the file is absent or cannot be parsed, the initial view offers local import
and the supplied example instead. A failed reload preserves any loaded dataset.

The published CSV is publicly downloadable just like the match pages. Publish
only the intended match award export. Local file selection does not publish files.

## Dashboard calculations

- Pair agreement is matching winner IDs / resolved pair comparisons. IDs are
  trimmed, uppercased and normalized to `STEAM_0:0:123`-style strings; names and
  imported yes/no flags never establish agreement. Each pair has its own
  denominator. An overlapping confirmed ID resolves a match as agreement even
  when another Hampalyzer star ID is missing; disagreement requires both
  sources' complete valid ID sets. Other comparisons remain unresolved and are
  excluded from that pair's denominator.
- Hampalyzer IDs are usable with status `ok`, TFCStats medal IDs with `ok` or
  `partial`, and NoName IDs with `available`. Missing status columns default to
  those successful statuses, but still require valid IDs. Failed sources cannot
  establish agreement or disagreement.
- All-three agreement uses matches where every pair can be resolved. Multiple
  Hampalyzer stars are deduplicated by ID; non-transitive overlaps receive their
  own consensus category.
- Podium placement compares the NN ID with TFCStats gold, silver and bronze.
  Confirmed hits are counted; off-podium requires all three known medal IDs.
- Map, awarded-player, inclusive UTC date, formula, outcome and text filters
  affect every section and both exports. Awarded-player input matches award
  names by substring or a valid Steam ID exactly across stars, all three medals
  and NoName awards; it does not search match participation. Clicking a map or
  player sets the corresponding filter. Minimum sample size applies only to map
  chart/table eligibility using the selected pair's comparable-match count; it
  does not restrict other sections or exports.
- Map and trend percentages are calculated from underlying match counts, never
  by averaging group percentages. Trends show at most the latest 52 periods.
- Player tables count awards, not MVP rates; the CSV contains no participation
  denominators. Aliases merge by Steam ID. Unresolved IDs are omitted.
- A new import replaces the current dataset. Multiple files in the same import
  combine in selection order. Duplicate match IDs are replaced by their last
  occurrence, including duplicates within a file. Records with missing match
  IDs, invalid dates or inconsistent field counts are counted and excluded.
  Invalid CSV syntax, incompatible headers or a file with no usable matches
  rejects the import and preserves the previous dataset.
- CSVs are parsed with quoted-field, escaped-quote, multiline, CRLF and BOM support.
  A 25 MB combined import limit bounds browser memory. No chart/parser dependency
  is loaded from a CDN. Local uploads are not sent to the server or saved in browser
  storage. The size limit also applies to the published report.
- **Export filtered CSV** downloads every selected match, independent of match
  table pagination or sort, with the combined input columns and recomputed pair
  flags (`yes`, `no`, `unknown`). Formula-like text cells receive a protective
  apostrophe for spreadsheet use.
- **Export analytics JSON** downloads the selected match count, active global
  filters, pair numerators/denominators, all-three counts, all selected maps,
  awarded-player counts and aliases, podium counts and import notes. Display
  controls such as map sample threshold, player row limit and the latest-52-period
  trend window do not truncate this export; trend series are not included.

The initial page tries the published report first. The optional built-in example
is the one actual ETPPTF row supplied during development, clearly labeled as a
one-match example, not representative aggregate data. It loads only when the
visitor selects **Explore the supplied one-match example**.
