# NoName Wrapped 2026 • operator guide

## Release candidate · December 2026

The main site is already public. Run `sudo bash /root/noname-v3/update.sh` before
rehearsal. Each frontend deployment installs the regular pages and a second
build with Wrapped enabled under the same release symlink. Before launch,
the second build is internal, the review still requires Basic authentication,
and the public archive API returns 404.

After launch, continue using the same updater. It preserves the active routing
and publishes both variants together. A routing mismatch stops deployment.
Use `!release2026 rollback` to return to private review on the latest website.
Do not run the old private review installers against a public release.

Before approval, record the following evidence with the deployment operator.

- [ ] Restore fresh host backups in isolation and check database integrity.
  Exclude the damaged November 28 local game-details.db from recovery.
- [ ] Compare 3YUSFM, XKKAWQ, RWG9LK and B2FYGH with original score and roster
  logs. Document any unresolved discrepancies before freezing the archive.
- [ ] Rehearse Nginx routing and rollback on an isolated host. Check predictions,
  replay and Admin Elo scripts and fonts under /nn2026/ and retain Classic /assets/.
- [ ] Verify real phone playback, shared links, card downloads and the private
  Discord flow with delivery disabled. Confirm the deployed bot revision and permissions.
- [ ] After the Eastern cutoff, reconcile final imports, privacy, counts and cards
  against the host before authorizing any public switch or delivery.

## Private weekend rehearsal

The current updates-channel teaser stays in place. All review URLs use the existing HTTP Basic protection. The first three links below work after installing the new **review** build. Each reviewer should use their own existing login.

- [Rehearsal desk](https://nonamepickup.servehalflife.com/v3/wrapped.html?rehearse=1)
- [Ricky](https://nonamepickup.servehalflife.com/v3/wrapped.html?year=2026&id=255834576742645761&journey=1&invite=1)
- [Ghosty](https://nonamepickup.servehalflife.com/v3/wrapped.html?year=2026&id=1096314509565640724&journey=1&invite=1)

Keep the private preview API online with its existing cache. Disable the legacy refresh timer on hosts that have it. Only the owner's manual `!release2026` command should start final preparation after the cutoff. Verify that only the two intended reviewers are on the password file. Do not share the password file or hashes.

```bash
cd /root/noname-v3
git branch --show-current
cut -d: -f1 /etc/nginx/noname-wrapped.htpasswd
if systemctl cat noname-wrapped.timer >/dev/null 2>&1; then
  sudo systemctl disable --now noname-wrapped.timer
fi
systemctl is-active noname-wrapped-api
export PATH="/root/noname-build-node24/node_modules/node/bin:$PATH"
VITE_WRAPPED=review bash scripts/publish-v3.sh --update
```

This updates the existing V3 preview. Only the protected recap and its data require the password. Other V3 pages remain reachable. The countdown, widget and profile links in review mode appear after authentication in the same tab. Keep /v3/wrapped.html and /v3/wrapped-data/ out of CDN caches. Confirm 401 without credentials. The countdown ends at midnight Eastern when the season closes. It never triggers publication.

Try starting the community story, following the final handoff, saving the personal card, visiting the leaderboard and returning to the invitation. Reset from the desk to try skipping and resuming after refresh. Check a phone, muted audio, fullscreen and a shared direct link. Progress stays in the current browser. A shared link opens its target immediately. This ordering is a convenience, not an access restriction. Public profiles will be linkable after launch. The review desk allows previewing any available player just like the existing authenticated archive.

Ko-fi loads the official NoNamePickups embed on demand. The review button requires an additional click to display the **real** form. Do not submit it during rehearsal. Check the billing frequency. Ko-fi may default to monthly. The external link also leads to the real account.

### Preview both messages without Discord

From a separate private checkout of the **bot** feature branch with dependencies installed, on the same host as the review socket, run the following. This does not start a second bot.

```bash
node commands/season2026.js --preview
```

An optional absolute archive directory after --preview uses local JSON instead. Check the IDs, names, win/loss/tie records, match totals, links, missing imports and announcement copy. The CLI never logs into Discord.

### Private Discord rehearsal

Use the main branch of tfcbot. Never run two copies of the production bot. The seasonal module needs access to the live review socket at /run/noname-wrapped/api.sock for live stats. Keep the private review channel invisible to @everyone. Allow only Ricky, Ghosty and the bot. Review replies are visible to everyone who can see that channel.

```dotenv
SEASON26_MODE=review
WRAPPED_GUILD_ID=YOUR_GUILD_ID
WRAPPED_REVIEW_CHANNEL=PRIVATE_TEXT_CHANNEL_ID
```

No configuration means the prefix features are disabled. Keep WRAPPED_RELEASE unset on the existing bot and main API. With the private configuration above, the only allowed reviewer IDs are Ricky and Ghosty, as linked above.

| Command | Result |
| --- | --- |
| !release2026 preview | Real private stats, personalized message, announcement preview and simulated buttons |
| !release2026 demo | Simulated confirm, cancel, pause, resume, failure and rollback without the feed |
| !release2026 invite | Preview Notify me and Opt out without saving consent |
| !wrapped or !wrapped community | Reviewer links in the private channel |
| !donate | Real Ko-fi link in the private channel |
| !release2026 status | Owner-only campaign counts |

Only the reviewer who requested the demo can operate its buttons. Simulation is an interface walkthrough. It never invokes systemd, writes a live announcement, or sends a DM.

### Offline server check

Review the actual Nginx TLS server block first. The candidate replaces only /etc/nginx/snippets/noname-wrapped-review.conf and assumes this is the existing include in the intended host. It leaves the classic web tree, API, bot and database in place. Ensure no other exact page locations, rewrites or ^~ /v3/ and /api/wrapped/ blocks conflict. Preserve active security headers and other services. Check with the deployment account on Ubuntu with systemd, Node 24, nginx, Python 3.10+, Pillow, DejaVu fonts, SQLite and sufficient space under /srv. The final archive process needs a full checkout including api/src/routes/wrapped.js, generator dependencies, apps/web and the scripts directory.

```bash
cd /root/noname-v3
export PATH="/root/noname-build-node24/node_modules/node/bin:$PATH"
python3 scripts/season2026.py rehearse
```

This inspects the deployed Wrapped variant under /var/www/noname-public/current/with-wrapped and checks the generated configuration through a transient systemd mount namespace. It does not replace an include or reload Nginx. If validation fails, investigate the conflict before release. Review /srv/noname-2026/private/proposed.conf. Use an isolated clone of the host to practice actual promotion and restoration. The private flow does not exercise real production writes.

## One-time setup before January 1

1. Deploy main using the updater above. Verify the private site and the bot's review channel. Keep the private review socket and cached data for rollback with the timer disabled. The public archive runs on its own Unix socket. Allow space for cards, JSON and temporary SQLite WAL growth during the read transaction. Scheduled backups remain separate. Retries retain previous candidates under /srv/noname-2026/private/superseded-*.
2. Install the systemd units below without starting them. The existing root-run bot must be able to start the fixed stage, activate and rollback units and create a mode 600 approval in the root-only private directory. Do not grant broad sudo access. Verify Python 3.10+, timezone data, Pillow, DejaVu Sans Bold and the Node 24 path in the API unit.

```bash
cd /root/noname-v3
install -m 644 scripts/noname-season-api.service scripts/noname-season@.service /etc/systemd/system/
systemctl daemon-reload
```

3. Set these values in /root/tfcbot/.env before launch day. Use the actual Discord IDs. The signup file alone only enables collection. The live setting permits preparation starting at midnight Eastern. It never publishes automatically. Existing Notify and Opt out buttons continue to work. Back up /var/lib/noname-season26/delivery.db with SQLite's online backup API.

```dotenv
SEASON26_MODE=live
WRAPPED_GUILD_ID=YOUR_GUILD_ID
WRAPPED_REVIEW_CHANNEL=PRIVATE_TEXT_CHANNEL_ID
WRAPPED_UPDATES_CHANNEL=PUBLIC_ANNOUNCEMENT_CHANNEL_ID
```

4. On main in /root/tfcbot run `npm run deploy`. Verify PM2 picked up the settings and the bot can view and send messages in the updates channel. Check `!release2026 status` in the private channel. An early bare command reports the lock. Use `!release2026 preview` for a simulation.

## January 1, 2027 at 12:00 AM EST (05:00 UTC) or later

1. Once the last 2026 pickups and imports have settled, Ricky runs `!release2026` in the private control channel. This reads elo.db in a read-only WAL transaction, generates recaps and cards, and checks the deployed build, database, API and Nginx candidate. It records a digest of the season matches and player and round stats, then compares it with live imports after generation and again at confirmation. It creates no recovery copy. The password stays in place. Do not update the website during preparation or confirmation.
2. Review the revision, games, last pickup, player count, missing historical stats, subscriptions and announcement channel. Confirm within 90 seconds to approve exactly that candidate. Cancellation or expiry leaves it private. A changed candidate or new player imports require running the command again. If preparation fails, check `journalctl -u noname-season@stage.service` and resolve missing imports before retrying.
3. Activation starts the final archive service, atomically replaces the reviewed Nginx include and checks the public homepage, stories, archive, card, legacy redirect, match list and playback pages. Failed activation attempts restore the review include. A successful switch publishes the announcement and begins delivery at most once per consenting account. Use !release2026 status, pause or resume. A paused worker can finish one in-flight request. Interrupted, uncertain or closed DMs are never blindly resent. Use !wrapped for self-service. After a restart the queue needs manual resume. The optional guild /wrapped command still requires separate registration per WRAPPED.md.
4. For recovery, pause delivery and confirm !release2026 rollback. If the bot is down, stop delivery and have the operator run `systemctl start noname-season@rollback.service`. Check the Nginx and unit journals, current homepage without Wrapped, private authentication, legacy routes and API. Return the bot to review mode. Rollback cannot recall messages, purge third-party caches or restore an overwritten database. The switch never overwrites the original database or classic site. Preserve the delivery ledger. If an announcement is pending, check the intended channel before reconciling its ID in the ledger. Never start a second campaign to work around uncertain sends.
