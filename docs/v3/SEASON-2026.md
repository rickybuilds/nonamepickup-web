# NoName Wrapped 2026 • operator guide

## Release candidate · December 2026

Keep the site in review until the live release checklist below is complete. Pin the
website revision containing this update or a reviewed successor. The website
baseline was `f8d2c3e`. The bot's release module and terminal preview were
checked at `rickybuilds/tfcbot` branch `feature/v3-wrapped`, revision `9319268`.
The separate `feature/wrapped-private-rehearsal` branch lacks the release module.

Local builds passed in default, review and root release modes. Staging checks the
31 public HTML files and their generated assets. All 37 direct-page font and
script references resolved in each build. The offline bot preview used records
through November 27. Anonymous checks found the protected story and community
JSON returning 401, the public recap API returning 404 and the match API
advertising preview support. Repeat these checks on the pinned deployment.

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

On the Vultr host, check the current branch is feature/v3-wrapped, the existing timer and API are healthy, and the two intended reviewers are the only accounts on the password file. Do not share the password file or hashes.

```bash
cd /root/noname-v3
git branch --show-current
cut -d: -f1 /etc/nginx/noname-wrapped.htpasswd
systemctl is-active noname-wrapped.timer noname-wrapped-api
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

The bot changes are in the separate tfcbot feature branch. Leave production alone until its code update is approved. For a preview before that update, use an isolated development bot and private guild with its own credentials and data, or use the terminal preview. Never run two copies of the production bot. The seasonal module needs access to the live review socket at /run/noname-wrapped/api.sock for live stats. Keep the private review channel invisible to @everyone. Allow only Ricky, Ghosty and the bot. Review replies are visible to everyone who can see that channel.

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

This builds a root candidate under /srv/noname-2026/rehearsal and checks the generated configuration through a transient systemd mount namespace. It does not replace an include or reload Nginx. If validation fails, investigate the conflict before release. Review /srv/noname-2026/private/proposed.conf. Use an isolated clone of the host to practice actual promotion and restoration. The private flow does not exercise real production writes.

## Later only • live release checklist

Stop here for private rehearsal. None of the following happens automatically.

1. Review both feature branches against main and approve their integrations separately. Pin the reviewed website commit in /root/noname-v3. Keep the existing bot production workflow on main in /root/tfcbot with `npm run deploy` after bot integration and configuration approval. Verify the configured environment actually reached PM2. Do not run a feature branch checkout over the production process. The Discord command never merges branches, installs packages or executes arbitrary user input.
2. Only when invitations are authorized, set SEASON26_MODE=collect on the bot to accept explicit subscriptions. Players use !wrapped notify or the button in the !wrapped response and can cancel with !wrapped off. The review channel always simulates consent. No opt-in is inferred from participation, reactions to the existing teaser or membership. Do not send promotional DMs. Back up /var/lib/noname-season26/delivery.db with SQLite's backup API.
3. Keep the current review timer and socket for rollback. Review RELEASE.md and verify the main API, privacy settings, worker ownership, permissions, CDN bypasses and recovery plan. The final read-only archive has its own Unix socket, separate from the private worker and normal API. The bot on this host needs access to the private status files and permission for the three fixed systemd operations. Do not grant broad sudo access. Install the reviewed unit files without activating them.

```bash
cd /root/noname-v3
install -m 644 scripts/noname-season-api.service scripts/noname-season@.service /etc/systemd/system/
systemctl daemon-reload
```

4. After January 1, 2027 at 00:00 America/New_York, wait for late scores and imports. Use a clean pinned checkout. Allow space for the complete DB backup, site, JSON and cards. Under the same Node 24 PATH, run `python3 scripts/season2026.py stage` then `python3 scripts/season2026.py check`. Verify ready.json against the source, including latest match, unresolved games, historical missing stats, hidden ratings, PNGs and signup counts. Inspect import coverage manually. A late in-place log repair may not change the match row. Restage after any correction. Preserve a failed or stale candidate outside the web root before staging again. Never replace an active candidate.
5. Configure the intended public WRAPPED_UPDATES_CHANNEL and SEASON26_MODE=live only after approval. Verify the channel IDs and permissions. On the host manually write the reviewed ready.json digest alone into /srv/noname-2026/private/approve as root, mode 600. This is the single-use authorization. The owner can then invoke !release2026 in the private control channel. Confirm within 90 seconds only if the presented revision, counts and destination are correct. Cancellation leaves the server approval in place until removed. Launch and rollback are restricted to Ricky. A changed candidate requires fresh approval.
6. Activation starts the final archive service, atomically replaces the reviewed Nginx include and checks the public homepage, stories, archive, card, legacy redirect, match list and playback pages. Failed activation attempts restore the review include. A successful switch publishes the announcement and begins delivery at most once per consenting account. Use !release2026 status, pause or resume. A paused worker can finish one in-flight request. Interrupted, uncertain or closed DMs are never blindly resent. Use !wrapped for self-service. After a restart the queue needs manual resume. The optional guild /wrapped command still requires separate registration per WRAPPED.md.
7. For recovery, pause delivery and confirm !release2026 rollback. If the bot is down, stop delivery and have the operator run `systemctl start noname-season@rollback.service`. Check the Nginx and unit journals, original homepage, private authentication, legacy routes and API. Return the bot to review mode. Rollback cannot recall messages, purge third-party caches or restore an overwritten database. The switch never overwrites the original database or classic site. Preserve the delivery ledger. If an announcement is pending, check the intended channel before reconciling its ID in the ledger. Never start a second campaign to work around uncertain sends.
