# Ghosty upstream adapter: no fork required

Optional firing comparisons and personal histories are now implemented separately behind default-off statistics flags. See [private player statistics rollout](HLTV-PLAYER-STATISTICS.md); provisioning assets and validating a real Linux run are required before automatic collection.

This connection uses the official [ghostile/goldsrc-hltv-tools](https://github.com/ghostile/goldsrc-hltv-tools) repository without modifying its files or pushing to it. Our transport, queue and access controls stay in `nonamepickup-web`; upstream algorithms stay in upstream. No submodule edit or fork is required.

## Connected capability

The private background worker calls the actual upstream `goldsrc_demo.Demo.parse`, `demo_viewer.export_demo`, `server_log.align_log` and `web/conc.js.withLog`. It verifies the registered demo checksum and both existing raw logs' combined source hash, then lets upstream test each log against the demo. Exactly one accepted log is required. Filename order, equal map names or file counts never establish the pairing. Insufficient kill anchors, inconsistent clocks, wrong sources and ambiguous pairing fail with a retained hold.

For an accepted match, results include the upstream commit, log round/hash, alignment anchors/residuals/uncertainty, pause intervals and logged concussion events with upstream estimated timer windows. Upstream's stock duration defaults and pause/death/cure/track rules are used unchanged. No replacement timer or anomaly algorithm is implemented here. These outputs are gameplay estimates, not cheating probabilities or verdicts. Zero concussion events is not a clean anti-cheat result.

The private console can optionally host Ghosty's browser viewer through a narrow authenticated, read-only adapter. It serves the selected verified demo's decoded stream and a bounded bundle containing its map, player models, recorded weapon/object models and available first-person weapon models. Set `HLTV_VIEWER_ENABLED=true` only after the existing upstream pin and private `HLTV_ASSETS_ROOT` are working. Viewer artifacts live beneath private HLTV storage, expire after `HLTV_VIEWER_CACHE_HOURS` (12 by default), are capped by `HLTV_VIEWER_CACHE_MAX_BYTES` (1 GiB by default), and preparation still obeys `HLTV_MIN_DISK_FREE_BYTES`. The hosted viewer serves the two approved explosion sprites from `tfc/sprites` or `valve/sprites` when the pinned release provides sprite conversion. Reopen playback after upgrading so the viewer can prepare the new asset bundle.

For browser game audio, copy the WAV files into `tfc/sound` and `valve/sound` under `HLTV_ASSETS_ROOT` (default `/srv/noname-hltv-assets`). Keep the original directory structure and give the website API service read access. The authenticated viewer checks the TFC folder first and falls back to Valve. It reads WAV files directly, so existing replays can use newly installed sounds the next time you open the viewer. Browser playback depends on WAV decoding support. The website repository does not include game assets.

To queue every available demo that has never had a Ghosty run, use the batch CLI from `api/`. It defaults to a read-only preview. Add `--apply` to create one queued run per candidate; add `--retry-failed` only when deliberately retrying the latest failed run for each demo. Active, completed, deleted, recovered and unavailable demos are skipped. Every applied run creates a review hold, including retries.

```sh
node scripts/queueHltvBatch.js --dry-run
node scripts/queueHltvBatch.js --apply
node scripts/queueHltvBatch.js --dry-run --retry-failed
node scripts/queueHltvBatch.js --apply --retry-failed
```

The original registry `analysis_status` remains `unsupported` for automated anomaly detection. The separate `hltv_upstream_runs` table and **Conc analysis** UI column report this real connected capability, avoiding a false complete/clean detector status.

## Install on the existing Linux web server

The user deployment runs bot/API/worker as root on one server. Required tools: Git, Node, Python 3.9+ and a running systemd manager with memory cgroup support and permission to create transient services. No pip packages are needed. Other service users need access to the same private sources and permission for the configured transient services; fail closed if that is not provisioned. Do not change the bot or game server for this connection.

Pull the website repository in `/var/www/tfcbot`. Append to **`/var/www/tfcbot/api/.env`**:

```dotenv
HLTV_UPSTREAM_ENABLED=false
HLTV_UPSTREAM_ROOT=/opt/noname-hltv-tools
HLTV_UPSTREAM_PYTHON=python3
HLTV_UPSTREAM_MEMORY_BYTES=805306368
HLTV_UPSTREAM_TIMEOUT_SECONDS=3600
HLTV_PARSER_LOG_ROOT=/var/lib/noname-parser
HLTV_VIEWER_ENABLED=false
HLTV_VIEWER_CACHE_HOURS=12
HLTV_VIEWER_CACHE_MAX_BYTES=1073741824
```

Install/check the real upstream source:

```sh
python3 --version
node /var/www/tfcbot/api/scripts/updateHltvUpstream.js --check
node /var/www/tfcbot/api/scripts/updateHltvUpstream.js --apply
```

`--check` reports the current pin and official remote HEAD. Add `--compatibility` to check the Python export layout, log matcher, concussion transport and headless viewer APIs in a temporary checkout without changing the installed releases or pin. `--apply` installs an untouched checkout under `/opt/noname-hltv-tools/releases/<commit>`, verifies its origin, revision and clean files, runs the API probes and upstream's three existing regression scripts, and checks a Linux transient service's actual memory cgroup limit. Compatibility failure leaves the active pin in place.

After installation succeeds, set `HLTV_UPSTREAM_ENABLED=true` and restart **only the website API**:

```sh
pm2 restart tfcapi --update-env
```

## First real match

Use the already-registered, automatically retained `78ZA59` demos and source logs. On the review page open each demo and choose **Run Ghosty conc analysis**, or queue the match locally:

```sh
node /var/www/tfcbot/api/scripts/analyzeHltvDemo.js --match 78ZA59
flock -n /var/lib/noname-hltv-worker/worker.lock node /var/www/tfcbot/api/scripts/hltv-worker.js
```

The installed systemd worker watches for finalized demo and parser-log publications, then drains queued runs serially. It checks again within five seconds when idle, including for manually queued runs and missed filesystem events. A one-shot CLI invocation still processes at most one queued run. Stop `noname-hltv-worker.service` before running a command that acquires the worker lock, then start the service again. Source demos and logs are read from their existing private locations. The CLI only queues existing registered available demos.

To verify a particular queued recording ahead of other matches, pass its returned run ID:

```sh
flock -n /var/lib/noname-hltv-worker/worker.lock node /var/www/tfcbot/api/scripts/hltv-worker.js --run RUN_UUID
```

This selects only that queued run and never falls through to another match. It does not enroll automatic jobs, ingest manifests or execute global cleanup. Existing processing locks, resource checks and evidence holds still apply. If the run has already completed/failed, or a different run is processing, it reports `processed:0` and `requested_run_not_queued_or_worker_busy`; explicitly queue a new run if reanalysis is needed. To compare with the standalone viewer, verify the same demo SHA-256, log round/hash, upstream revision, assets/settings, selected player/class/weapon and metric. A completed job for a different recording is not a verification of the selected demo.

Refresh the review detail to see the latest run. A successful report gives a **verified matched log** and estimated concussion windows. A failure exposes a safe error code, and rejected log-pair candidates show the upstream matching reasons when available. Consult `/var/log/noname-hltv-worker.log` for private operational detail. The result is versioned by demo hash, log hash and exact upstream commit. Source parser directories can be explicitly replaced by their own operator; these hashes preserve which source version was used but do not make that external store immutable.

Every user-requested upstream run adds an explicit hold. That hold persists after both success and failure until an authorized admin releases it after inspection. Queued/processing runs also independently block demo cleanup even if someone releases their hold early. These rules do not shorten manual evidence/report holds or set an anti-cheat clean verdict. A retry is another explicit request, with its own hold; resolve obsolete failed-run holds deliberately.

## Resource and recovery controls

On Linux each Python/Node analysis stage runs as the current worker UID through a transient systemd service with a whole-process memory cap (default 768 MiB), no swap, one-CPU quota, a bounded runtime, five-second stop timeout, task limit, no new privileges, private network/tmp and read-only system mounts except its generated scratch directory. `HLTV_UPSTREAM_MEMORY_BYTES` supplies the same budget to systemd `MemoryMax`, Python's address-space limit and Node's heap sizing. `HLTV_UPSTREAM_TIMEOUT_SECONDS` sets the per-stage deadline (default 3600, allowed 180–14400). The worker bounds stdout at 2 MiB and records the stage, limit, and elapsed milliseconds when either limit fires. Python adds address-space and CPU limits. The installer verifies memory enforcement before activation. Large demos may still exceed this cap and fail with a resource-limit error; increasing it requires corresponding host headroom.

The worker checks `/proc/meminfo` for at least the configured budget plus 256 MiB available before starting, as well as normal storage headroom. For the shared 1 vCPU / 2 GiB host, use `HLTV_UPSTREAM_MEMORY_BYTES=805306368` (768 MiB), leaving the existing 256 MiB reserve and more room for the OS, tfcbot, API and SQLite. This keeps the one-CPU quota and all existing isolation. Large demos may still exceed the cap; a failure is retained for deliberate review. Apply safely by pulling the code, setting that value in `/var/www/tfcbot/api/.env`, then restarting only the website API and HLTV worker between analyses:

```sh
cd /var/www/tfcbot
git pull --ff-only origin main
# Set HLTV_UPSTREAM_MEMORY_BYTES=805306368 in api/.env
pm2 restart tfcapi --update-env
systemctl restart noname-hltv-worker.service
```

Do not restart the worker during an active analysis. To retry one failed demo, use its demo ID from the review page and queue only that demo, then run the worker with the returned run ID:

```sh
node /var/www/tfcbot/api/scripts/analyzeHltvDemo.js --match MATCH_ID
flock -n /var/lib/noname-hltv-worker/worker.lock node /var/www/tfcbot/api/scripts/hltv-worker.js --run RUN_UUID
```

The match command queues available demos for that match, so use a match with exactly one failed demo to keep this retry to one recording. Copy its returned run ID into the locked worker command. Avoid the batch retry command. Adjust the budget only after measuring; too small a budget produces a held failed run. Do not disable resource isolation to force large inputs through a busy match server. Actual jobs require Linux/systemd; Windows compatibility checks cover imports and the algorithm/transport contract only.

Decoded meta/binary data is temporary under `/srv/noname-hltv/cache/ghosty-<run UUID>`. It is removed after the run. A killed worker leaves its raw-source hold intact; processing rows older than ten minutes become failed on recovery. Known scratch files for completed/failed jobs are reaped on subsequent enabled passes, so crash retries do not accumulate large decoded caches. Cleanup is scoped to those job UUID directories and fixed temporary filenames; it never recurses through raw demos or source logs. Unexpected files/symlinks are retained for investigation. Original demo cleanup still uses its existing checksum/hold/lease safeguards.

If upstream or sources are missing, disabled, changed, corrupt, unmatched, timed out or unsupported, the job fails and retains its hold. Failed work is not automatically called clean. There is no background fetch/update of upstream during a job.

## Updates and rollback

The adapter supports Ghosty revision `4228039ce17817e6e77a4b0603b43c872cd2a861` (export 18) and the previous pin `98c841d0592dae4eb7cb2d20482d1ffeedd5ea8d` (export 16). Export 18 carries a separate client-event buffer and uses Ghosty's updated demo clock, event precision and pipe snapshots. The hosted viewer uses Ghosty's Pipes and Timer controls. Wall-track and snap analysis still use the pinned viewer's `runAnalysis()` and the same normalized findings contract in demo-relative seconds.

Pull the adapter and inspect the candidate before switching:

```sh
cd /var/www/tfcbot
git pull --ff-only origin main
cd api
node scripts/updateHltvUpstream.js --check
node scripts/updateHltvUpstream.js --check --compatibility --revision 4228039ce17817e6e77a4b0603b43c872cd2a861
node scripts/updateHltvUpstream.js --apply
systemctl restart noname-hltv-worker.service
```

Apply official HEAD when `--check` reports the intended SHA. If HEAD has moved, add `--revision 4228039ce17817e6e77a4b0603b43c872cd2a861` to the apply command to activate the reviewed revision. Let any in-flight job finish before restarting the worker. If hosted playback is enabled, also run `pm2 restart tfcapi --update-env` to load the updated viewer routes, then reopen the viewer. On open, cached playback is prepared again when the cache's recorded revision differs from the pin.

The pin switches atomically after the checks pass. Running jobs retain their immutable release directory and new jobs use the new pin. To roll back this update, reapply the previous revision and restart the worker:

```sh
cd /var/www/tfcbot/api
node scripts/updateHltvUpstream.js --apply --revision 98c841d0592dae4eb7cb2d20482d1ffeedd5ea8d
systemctl restart noname-hltv-worker.service
```

The updater output and `active.json` record `previous`. Keep old releases while jobs and results depend on them. Reanalysis requires explicitly queueing another run. Dirty release directories fail verification. An interrupted updater may leave `update.lock` and `.staging-*`. Check that no updater is running before manually removing its lock.

### Validate one real demo

1. With statistics enabled and the private assets installed, open the finalized first `78ZA59` demo (`8bc2702c-94b9-492c-a29b-7c4a9355cb00`) in the review console and queue that recording through its Ghosty analysis button. Record the run ID and let the worker process it. To select that exact run manually, use the locked `--run RUN_UUID` procedure above.
2. Verify that the chosen run completed on `4228039ce17817e6e77a4b0603b43c872cd2a861` and records the verified demo hash, matched log round/hash and alignment. Verify that the scanner completed and the findings payload contains wall-track or snap entries in demo-relative seconds, or an explicit empty findings array when no candidates qualify.
3. If hosted playback is enabled, open the same demo, check that Timer can save and revisit its endpoints, and select a Demoman with recorded pipe events. Verify that resolved timings sort shortest first and their timestamp buttons seek to the corresponding launch or explosion. Compare with the same demo and upstream revision in Ghosty's standalone viewer if investigating any discrepancy.

## Licensing and validation limits

Upstream's MIT license and credits remain in every untouched checkout. Optional GPL server plugins are not installed by this adapter. No Valve/Steam content is bundled. Rights to hosted game assets must be resolved before publishing any viewer asset bundle.

The temporary compatibility check requires only Git, Node and Python. Activation on Linux verifies the transient-service memory limit. Use the one-demo procedure above to verify the pipeline with the server's private demo, parser log and game assets.

## Coexistence with on-demand LibreTranslate

Install this worker revision before enabling the PugBot translation supervisor. Both must use the same absolute HLTV_REGISTRY_DB and local /run/pug-translation directory. The worker needs read access to workload.lock and /usr/bin/flock. No Docker permissions are needed. Restart noname-hltv-worker.service only between analyses after changing worker code or group membership.

Every runPending path claims the run as processing before waiting up to 90 seconds on a shared lock. The supervisor holds an exclusive lock from just before its last queue check through container shutdown. Queued or processing rows suppress translation startup. An absent lock means no supervisor is installed. A timeout or access error requeues the run with its original position and hold. Repeated translation_drain_deferred warnings require checking journalctl -u pug-translation, socket directory permissions and the container. Do not remove a live lock file. Stop the supervisor and confirm the container is stopped before rolling this integration back.

The original MemAvailable check (HLTV_UPSTREAM_MEMORY_BYTES plus 256 MiB), storage checks, sandbox and worker limits are unchanged. Already failed runs require manual review and retry. See the companion tfcbot docs/translation.md for installation, validation and rollback.
