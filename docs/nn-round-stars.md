# NN round stars v1

NN estimates a player's contribution in one round on a 0–10 scale. The match
page uses local stats directly. Profile history reads up to ten matches per
request. Analytics uses the same formula in the map worker. Later matches
cannot change an earlier score.
Correcting the underlying stats or changing the formula can change it.
Historical rank, percentile, match MVP and Elo use separate calculations.

## Reference and calibration

[TFCStats match reports](https://tfcstats.com/pickup/etfc-london-voltage-lg-dec-15-2026)
show individual round stars. The corresponding
[public pickup response](https://tfcstats.com/api/pickup/etfc-london-voltage-lg-dec-15-2026)
has a points value for each player and round. The
[regional ladder](https://tfcstats.com/pickups/ladder?region=na) measures
longer-term performance on a different scale.

The weights in api/src/lib/roundStars.js are estimates from public reports.
No TFCStats call is needed in production. For the initial sample, take the
first 36 rows with tfcstats_status equal to ok in api/all-mvps-api.csv and
retain responses with 16 stat rows. This yielded 35 matches. Separate linear
fits used 28 matches, with seven for comparing candidate models. Adding
shares of team totals gave inconsistent improvements. The selected models
use absolute counts, so teammates can all score well.

| Input | Offense | Defense |
| --- | ---: | ---: |
| Base | 0.70 | 0.57 |
| Kill | 0.034 | 0.063 |
| Enemy damage per 1,000 | 0.30 | 0.38 |
| Team damage per 1,000 | −0.32 | −0.13 |
| Sentry kill | 0.145 | 0 |
| Flag touch | 0.142 | 0 |
| Initial touch | 0.32 | 0 |
| Capture | 0.03 | 0 |
| Flag possession per second | 0.0017 | 0 |
| Flag carrier kill | 0 | 0.059 |

Defense uses 0.020 per HWGuy kill and 0.079 per Engineer kill. The most-played
class sets the weight. Clamp the sum to 0–10 and display one decimal.
These coefficients describe associations in the sample. For example, a
capture can also earn touch and possession credit.

## Limits

A separate sample skipped 72 eligible CSV rows and took the next 12,
retaining 10 complete reports. Using TFCStats inputs and comparing rounded
estimates to public points, mean absolute error was 0.23 on offense and
0.25 on defense. 144 of 160 estimates fell within half a point. The
largest gap was 1.65 points. This comparison used the API's main class ID
with a generic fallback for unknown classes. Local class time, event parsing
and carrier attribution can differ. These estimates describe standard 4v4
rounds and may understate shorter rounds. No score measures unlogged support
such as calling positions or drawing defenders away.

When changing the formula, bump the disk cache version in roundCache.js
and the match preview version in v3Reads.js.
