# Password-protect Wrapped on the existing V3 website

Use the existing V3 checkout and /v3/ publisher. There is one frontend. Only /v3/wrapped.html and /v3/wrapped-data/ require authentication. Visiting the protected page and signing in reveals the launch banner, archive and player links in the same browser tab. The session hint controls discoverability only. Nginx checks every file. No password goes in Git, JS, a query string or Vite settings.

## Prerequisites before an approved update

- The existing publisher requires the V3 read-only match API. The candidate branch feature/v3-match-preview-api contains api/src/routes/matches.js and api/src/lib/matchArchive.js on the main baseline. Review and release this API change separately through the normal API deployment process. Leave the web root on main. The preview route skips MVP persistence and the archive exposes previewMatch=true. No bot restart or schema migration is required by these two files. Verify both the list flag and a known completed match at /api/match/ID/preview. No fallback to the older GET.
- Prepare the private data archive offline. From a full review branch checkout run the following with Node 24 or newer and an existing generated archive as described in WRAPPED.md.

    node scripts/package-wrapped-review.mjs /private/archive /private/elo.db /private/bundle
    cp scripts/stage-wrapped-review.sh deploy/nginx/wrapped-review.conf /private/bundle/
    tar -C /private/bundle -czf /private/wrapped-only.tgz .

The data reflects the snapshot's privacy preferences. Regenerate if they change. Keep the archive outside all public roots. A reviewer can read all included recaps. No database or website build belongs in this package.

## One-time setup on the webserver after approval

1. Transfer wrapped-only.tgz via SSH into /root. Inspect nginx -T for the active HTTPS host, worker group, competing rules and security headers. Back up the active config outside included directories. Install apache2-utils if htpasswd is missing on Debian or Ubuntu. Extract into a fresh private directory.

    mkdir -m 700 /root/wrapped-only
    tar -xzf /root/wrapped-only.tgz -C /root/wrapped-only
    cd /root/wrapped-only
    bash stage-wrapped-review.sh www-data

2. Substitute the actual worker group if different. Set a unique password for ricky at the prompt. The script stages only the data and authentication files and refuses to overwrite an existing installation. Add this line inside the correct TLS server block, preserving any required security headers. Bypass CDN caching on both protected paths.

    include /etc/nginx/snippets/noname-wrapped-review.conf;

3. Validate with nginx -t before systemctl reload nginx. Check that unauthenticated requests to wrapped.html and the private JSON and PNG URLs receive a Basic 401. Verify that /v3/ and normal profiles remain public. Never enable the preview flag before installing protection.
4. Use the current V3 source checkout, not the public build directory. If the branch has already been merged into v3, stay on v3 and skip the fetch and switch. Otherwise, with a clean working tree, fetch the candidate branch explicitly for single-branch clones.

    cd "$HOME/noname-v3"
    git fetch origin feature/v3-wrapped:refs/remotes/origin/feature/v3-wrapped
    git switch -c feature/v3-wrapped origin/feature/v3-wrapped
    VITE_WRAPPED=review bash scripts/publish-v3.sh --update

5. Later updates need only the last command from this checkout. It checks the API and authentication challenges before replacing files. Navigate to https://nonamepickup.servehalflife.com/v3/wrapped.html and sign in. Return to Home or a player profile in that tab. Use a private window and close it to end the review.
6. For rollback restore the prior approved public V3 artifacts. Remove the preview include, validate and reload Nginx, and retire the private data and credentials. Follow WRAPPED.md for the separately approved public launch using the API and final annual data.

## Refresh the installed password-protected 2026 preview

From /root/noname-v3 on feature/v3-wrapped, use git pull --ff-only origin feature/v3-wrapped. Rebuild the UI with VITE_WRAPPED=review bash scripts/publish-v3.sh after frontend changes. An isolated Node runtime from the installer may be needed in PATH for the build. Data-only refreshes do not need Node 24, npm, an API restart or an Nginx reload.

On Ubuntu with Python 3.10+, install python3-pil and fonts-dejavu-core. Run as the owner of the PM2 services (root on this host).

    python3 scripts/refresh_wrapped.py --install-review

The helper locates elo.db from the open files of tfcapi and tfcbot. If needed, supply --database with the verified absolute path to the active database. It snapshots SQLite read-only into a private temporary directory. Allow the database size plus 2 GiB free under /srv. It runs at reduced priority, generates the same player and community JSON and PNGs, checks the totals and hidden ratings, and exchanges the complete data tree with /srv/noname-wrapped-review in one Linux renameat2 operation. The timestamp records the reporting boundary, while the last match date comes from completed games. Prior review trees stay in private /srv/wrapped-* folders for rollback. Keep those outside the document root. Running without --install-review does a staged build only.

After January 1, 2027 at midnight Eastern, once late matches and imports finish, run:

    python3 scripts/refresh_wrapped.py --install-review --final

The upper bound is strictly before 2027-01-01 00:00:00 America/New_York (05:00 UTC). A December 31 pickup created at 23:59:59 Eastern counts once completed, even if it ended on January 1. A January 1 pickup is excluded. The refresh stops for unresolved games or December 31 pickups missing player stats. Inspect any outstanding imports and rerun after they finish. Review the last match, totals and coverage. The refresh never switches to public mode. Use WRAPPED.md for the separate public archive release.

## Class and personality slides

Class time, class percentages, map and month preferences, and class-specific kills use the defending team recorded for each round. The importer can reverse sides, so neither the class name nor the round number alone determines the role. Unknown sides do not count. Defensive kills require an exact attacker class. Total game hours and overall combat stats still include both sides.

Offensive personalities use only verified attacking rounds. Each player's strongest qualifying rate relative to players with at least ten attacking rounds selects a title. Captures, opening touches and enemy damage are per attacking round. Delivery Driver requires at least 20 touches. Kamikaze requires five caps and upper-quartile enemy deaths per capture. Speed Demon and Infiltrator require upper-quartile usage and at least 15% Scout or 5% Spy time on offense. Ties use the metric order in wrapped_offense.py. Low-volume results say Early read. Profiles without linked attacking rounds use verified attacking kills or deaths if available, otherwise Mystery Runner. These limited records stay out of the community distribution.

After a code update, regenerate the JSON and cards with scripts/refresh_wrapped.py --install-review and rebuild V3 with VITE_WRAPPED=review. Old JSON has no defensive fields. The new UI skips the affected slides until the refresh completes.

## Automatic private updates

From the existing /root/noname-v3 review checkout run `bash scripts/install-wrapped-live.sh` once as root after pulling feature/v3-wrapped. This installs Gunicorn if needed, seeds /var/lib/noname-wrapped/live.db, verifies socket access as www-data, upgrades the existing authenticated Nginx snippet and republishes the review UI. No PM2 changes. Keep the static review files for rollback. Do not run refresh_wrapped.py for live updates.

The timer runs one minute after the previous run completes. The worker reads /root/tfcbot/elo.db in a single read-only transaction. It checks completed matches, import and parser markers, event high-water marks, identity links, MVPs, ratings and preferences. Only affected match summaries need event processing. Annual rankings and stories are recomputed together and published after validation. An in-place manual SQL correction without a changed marker can require a rebuild. To invalidate the private cache after such repairs, while the worker is idle, run `python3 -c "import sqlite3; c=sqlite3.connect('/var/lib/noname-wrapped/live.db'); c.executescript('DELETE FROM builds; DELETE FROM contributions;')"` and start noname-wrapped.service. This leaves the last published recaps intact.

Check /v3/wrapped-data/status behind the existing password. lastCheck is the start of the most recent successful poll. through is the last build cutoff. lastMatch is the latest pickup date. See `journalctl -u noname-wrapped -u noname-wrapped-api -n 50` for failures. The worker includes pickups created before January 1 at midnight New York time and continues checking the previous year throughout January for late results. Public archive approval and publication remain separate.

To revert the first installation, restore review.conf from the printed backup to /etc/nginx/snippets/noname-wrapped-review.conf, run `nginx -t && systemctl reload nginx`, then `systemctl disable --now noname-wrapped.timer noname-wrapped-api.service`. The review UI accepts the original static response format.

## Wrapped review findings — 12/18/2026

The live preview showed 2,744 completed pickups, 2,736 with player totals and event logs, and 2,742 with rating changes. The roll call linked directly to F4S3V8 on viridian after automatic refresh. The website reported a 140–80 Blue win.

The older local database covers 2,540 pickups through 11/28/2026. Its 148 player stories and community story produced 3,826 slides and 149 rendered cards. The generator cross-checks linked match totals against the database before publication. Local rendering covered one-game players, missing links, regulars and high-volume players. The mobile browser review used a 390 × 844 viewport. A physical phone and the final live build still need launch review.

### Data gaps

The private status route now includes lastMatchId and missingPlayerStats. Compare its list against the current bot database before attempting any repairs. Seven local matches had ratings and no player totals. Three imports recorded success with zero players (4RM98Q, 5QUDDW, H4Y2VQ). Four had no import row (82EZT7, 8NZEAL, KKYJK6, MJAGKG). No historical data was changed. The current eight live gaps may differ.

### Awards and records

- Rate awards use at least 50 games or the configured minimum if higher, with at least two eligible players. Night shift and narrow-loss shares use rostered games. Kill, sentry, friendly fire and conc jump averages use distinct matches with linked player rows. Compare unrounded values and share exact ties. Raw totals are the fallback when the sample is too small.
- Night starts run from midnight up to 5 AM in the reporting zone. A narrow loss is a positive margin of up to 10 scoreboard points. Maps can score differently.
- Streak breakers link to the win immediately following at least three consecutive losses. Ties break the run. No in-match comeback is inferred from the final score.
- The community duo counts games as teammates. Rivalry totals combine identified enemy kills in both directions. Private ELO and optional side games stay out of awards.
- Reapply the review installer after pulling this change to restart the card renderer and publish the new UI. The generator version change triggers one initial cache rebuild. The timer handles subsequent match imports.

### Event reconciliation and community highlights

After pulling the review branch, run `bash scripts/install-wrapped-live.sh` in /root/noname-v3. Allow the initial rebuild to finish. The worker recomputes every match in scope once after the generator revision changes. All source queries use the read-only connection. The previous published recap remains readable until validation and publication succeed.

The authenticated /v3/wrapped-data/status endpoint lists yearly counters and corrected kill match IDs. /v3/wrapped-data/audit adds per-match details for corrections, disagreements and retained repeated keys. The timer carries these counts forward with cached match summaries. Source tables stay unchanged.

- Repeated complete streams are collapsed in import order. Kill copies with scoreboard coverage must reconcile to the recorded enemy count. Partial duplicates and paired infection placeholders require independent per-attacker totals. Same-second events alone are insufficient evidence. RepeatedKeysKept includes legitimate repeated actions, especially bonus flag touches.
- Compare enemyEvents with enemyScoreboard and look for enemyMismatch and teamMismatch (absent counters mean zero). missingTeamLogs counts games with reported team kills and no team-kill events. Team kill totals use the scoreboard. Named friendly-fire stories only use available identified pairs. Rounds missing victim identities cannot set a logged kill run.
- The ten-second window includes both endpoints within a single round. Tied players get links to each first qualifying play. Weapon and class information comes from recorded events and the V3 weapon labels. A class requires consistent exact attribution. Displayed timestamps are round-relative.
- The 11/28/2026 snapshot covered 2,540 pickups. Wrapped excluded 637 rows from the doubled kill stream in 5J3Z9T and 672 infection placeholders. The resulting 1,238,259 enemy kills matched scoreboard totals. It also excluded 17,821 repeated flag events across 139 matches. Recheck current counters on the VPS because production contains additional matches.
