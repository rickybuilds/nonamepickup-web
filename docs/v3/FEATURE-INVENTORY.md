# Existing surfaces

The following 40 tracked HTML files include internal tools, static reports and separately built projects. Local script tags are resolved relative to each page. Empty entries can contain inline code. This list excludes dynamic imports and externally served routes.

## Migration notes

- Home currently includes the newswire, community spotlight, legends and most-played maps. Restore coverage after the queue and results preview. Preserve the existing More menu destinations including /live/.
- Player work starts in leaderboard.html, compare.html, player.js and identities.js. Inspect inline code before extracting shared filters. Keep rating controls distinct from historical performance.
- Match and map work shares capture timelines, map vision data and round playback. Keep match.html?id=, player.html?id= and map.html?map= compatible.
- Three pages load pickup-replay-v2.js. Coordinate live and recorded changes. Speedrun playback uses a different implementation.
- Treat private review, administrative ratings, moderation, spelling, FFL and analysis tools as separate entry points until their access and deployment requirements are mapped.

| File | Local scripts |
| --- | --- |
| admin-elo.html | assets/js/main.js, assets/js/shadow-elo.js, assets/js/elo-pool.js |
| analysis/dashboard/index.html | data.js, app.js |
| analysis/dashboard/soldier-effectiveness.html | soldier_effectiveness_data.js, soldier_effectiveness_app.js |
| analysis/soldier/voteresults.html |  |
| analytics.html | assets/js/main.js, assets/js/analytics.js, assets/js/ratings-controls.js, assets/js/defense-model.js, assets/js/defense-ratings.js, assets/js/capture-ratings.js |
| api/src/hltv/review.html | /assets/js/main.js |
| compare.html | assets/js/main.js |
| coolest-dude.html | assets/js/main.js, assets/js/coolest-dude.js |
| defense-iq.html | assets/js/main.js, assets/js/defense-iq.js |
| docs/server-build.html | /assets/js/main.js, /docs/server-build.js |
| ffl/index.html | /ffl/app.js |
| index.html | assets/js/main.js, assets/js/index.js |
| kicked.html | assets/js/main.js, assets/js/kicked.js |
| leaderboard.html | assets/js/main.js |
| live.html | assets/js/main.js, assets/js/live.js |
| map-vision-compare.html | assets/js/map-vision-data.js, assets/js/map-vision-compare.js |
| map.html | assets/js/main.js, assets/js/maps.js, assets/js/map-flag-deaths.js |
| match.html | assets/js/main.js, assets/js/capture-timeline.js, assets/js/map-vision-data.js, assets/js/round-playback.js, assets/js/match-analytics.js, assets/js/match.js |
| matches.html | assets/js/main.js, assets/js/capture-timeline.js, assets/js/matches.js |
| muted.html | /assets/js/muted.js |
| mvp-breakdown.html | assets/js/main.js, assets/js/mvp-breakdown.js |
| mvp-comparison.html | assets/js/main.js, assets/js/mvp-comparison.js |
| pickup-live.html | assets/js/main.js, assets/js/pickup-replay-v2.js |
| pickup-replay.html | assets/js/main.js, assets/js/pickup-replay-v2.js |
| player.html | assets/js/main.js, assets/js/player.js |
| prediction-rules.html | assets/js/main.js, assets/js/predictions.js |
| predictions.html | assets/js/main.js, assets/js/predictions.js |
| replay-v2.html | assets/js/main.js, assets/js/pickup-replay-v2.js |
| round-playback.html | assets/js/map-vision-data.js, assets/js/round-playback.js |
| speedrun-map.html | assets/js/main.js, assets/js/speedruns.js |
| speedrun-maps.html | assets/js/main.js, assets/js/speedruns.js |
| speedrun-player.html | assets/js/main.js, assets/js/speedruns.js |
| speedrun-replay.html | assets/js/main.js, assets/js/speedrun-replay.js |
| speedruns.html | assets/js/main.js, assets/js/speedruns.js |
| spelling-invaders/index.html | /src/main.ts |
| spelling-invaders/parent/index.html | /src/main.ts |
| spelling/index.html | /spelling/assets/main-DhhoLUJS.js |
| spelling/parent/index.html | /spelling/assets/main-DhhoLUJS.js |
| tracker.html | assets/js/main.js, assets/js/identities.js |
| vegasodds.html |  |
