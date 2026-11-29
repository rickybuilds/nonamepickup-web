#!/usr/bin/env bash
# Install root-owned as /usr/local/sbin/tfc-replay-maintenance-command.
set -euo pipefail
if [[ ! "${SSH_ORIGINAL_COMMAND:-}" =~ ^maintain\ ([A-Za-z0-9_-]{1,64})$ ]]; then
  echo 'Only maintain MATCH_ID is permitted' >&2
  exit 64
fi
match_id="${BASH_REMATCH[1]}"
cd /var/www/tfcbot
maintenance_status=0
# Reserve 73 for lock contention; other failures retain their actual exit status.
flock -n -E 73 /root/tfcbot/game-details-maintenance.lock \
  nice -n 15 node api/scripts/maintainGameDetails.js --match "$match_id" --limit 99 || maintenance_status=$?
if (( maintenance_status == 73 )); then
  echo "Maintenance busy for $match_id; another worker holds the lock" >&2
  exit 73
fi
# Use the same environment/database configuration as the worker.
# Dependencies are installed in api/node_modules, not the repository root.
cd /var/www/tfcbot/api
ready_status=0
node - "$match_id" <<'NODE' || ready_status=$?
require('dotenv').config({ path: require('path').resolve('.env'), quiet: true });
const config = require('./src/config');
const queue = require('./src/pickup/gameDetailsQueue').openGameDetailsQueue(config.GAME_DETAILS_QUEUE_DB, { readonly: true });
try {
  const table = config.PICKUP_GAME_DETAILS_INTAKE_ENABLED ? "game_detail_intake" : "game_detail_jobs";
  const rows = queue.db.prepare(`SELECT round_number,state FROM ${table} WHERE match_id=? AND round_number IN (1,2)`).all(process.argv[2]);
  if (config.PICKUP_GAME_DETAILS_INTAKE_ENABLED) {
    // Existing game-server receipts can predate staged intake. Accept those
    // rounds only when their current playback package and carry index agree.
    const Database = require('better-sqlite3');
    const details = new Database(config.GAME_DETAILS_DB, { readonly:true, fileMustExist:true });
    let elo;
    try {
      elo = new Database(config.ELO_DB, { readonly:true, fileMustExist:true });
      const stored = details.prepare(`SELECT r.source_sha256 FROM detail_rounds r JOIN detail_packages p ON p.round_id=r.id
        WHERE r.match_id=? AND r.round_number=? AND p.format='game-details-pilot-v1' AND p.encoding='json+gzip'
        ORDER BY r.id DESC LIMIT 1`);
      const indexed = elo.prepare("SELECT artifact_sha256 FROM pickup_flag_carry_rounds WHERE match_id=? AND round_number=?");
      for (const round of [1,2]) {
        if (rows.some(row => row.round_number === round)) continue;
        const source = stored.get(process.argv[2],round)?.source_sha256;
        if (source && indexed.get(process.argv[2],round)?.artifact_sha256 === source) rows.push({round_number:round,state:"ready"});
      }
    } finally { elo?.close(); details.close(); }
  }
  if (![1,2].every(round => rows.some(row => row.round_number === round && row.state === 'ready'))) {
    console.error(`Details pending for ${process.argv[2]}: ${JSON.stringify(rows)}`);
    process.exitCode = 75;
  } else {
    console.log(`Details ready for ${process.argv[2]} rounds 1 and 2`);
  }
} finally { queue.close(); }
NODE
# An unrelated round can fail the bulk worker even when this match is ready.
if (( ready_status == 0 )); then
  if (( maintenance_status != 0 )); then
    echo "Maintenance exited $maintenance_status, but requested match $match_id is ready" >&2
  fi
  exit 0
fi
if (( maintenance_status != 0 )); then
  echo "Maintenance failed for $match_id (exit $maintenance_status); readiness check exited $ready_status" >&2
  exit "$maintenance_status"
fi
exit "$ready_status"
