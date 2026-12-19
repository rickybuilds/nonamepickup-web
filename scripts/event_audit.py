"""Read-only event reconciliation for the API and offline audit."""
import json
import os
import sqlite3
import sys
from collections import Counter
from pathlib import Path

from wrapped_events import flags, kills


def reconcile(db, mid):
    audit = Counter()
    stats = list(db.execute("SELECT * FROM match_player_stats WHERE match_id=?", (mid,)))
    raw = set()

    def read(sql, params):
        for row in db.execute(sql, params):
            raw.add(row["id"])
            yield row

    events = kills(read, mid, stats, audit)
    excluded = sorted(raw.difference(r["id"] for r in events))
    flag_rows = list(db.execute("SELECT * FROM match_flag_events WHERE match_id=? ORDER BY id", (mid,)))
    kept = flags(flag_rows, audit)
    if not stats:
        audit["missingStats"] = 1
    if stats:
        for field, column in [("is_enemy_kill", "kills"), ("is_team_kill", "team_kills")]:
            observed = Counter(r["attacker_key"] for r in events if r[field])
            target = Counter({r["player_key"]: r[column] or 0 for r in stats})
            if observed != +target:
                audit[column + "PlayerMismatch"] = 1
    return audit, excluded, [r["id"] for r in flag_rows[len(kept):]]


def main():
    if hasattr(os, "nice"):
        os.nice(10)
    db = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA cache_size=-8192")
    tables = ("match_kill_events", "match_flag_events")
    high = [db.execute(f"SELECT coalesce(max(id),0) FROM {t}").fetchone()[0] for t in tables]
    mids = None
    if len(sys.argv) == 4:
        mids = sorted({row[0] for t, last in zip(tables, sys.argv[2:])
                       for row in db.execute(f"SELECT DISTINCT match_id FROM {t} WHERE id>?", (int(last),))})
    if mids is None:
        mids = [r[0] for r in db.execute(
        "SELECT match_id FROM match_player_stats UNION SELECT match_id FROM match_kill_events "
        "UNION SELECT match_id FROM match_flag_events")]
    totals = Counter()
    gaps = {}
    changes = {}
    for mid in mids:
        with db:
            db.execute("BEGIN")
            audit, kills_removed, flags_removed = reconcile(db, mid)
        totals.update(audit)
        if audit["enemyMismatch"] or audit["missingStats"] or audit["killsPlayerMismatch"]:
            gaps[mid] = dict(audit)
        if kills_removed or flags_removed:
            changes[mid] = [kills_removed, flags_removed]
    print(json.dumps(dict(high=high, gaps=gaps, updated=mids if len(sys.argv)==4 else [], matches=len(mids), totals=totals, changes=changes)))


if __name__ == "__main__":
    main()
