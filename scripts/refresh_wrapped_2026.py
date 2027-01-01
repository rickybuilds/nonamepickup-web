"""Rebuild the published 2026 recaps and cards, retaining the prior directory."""

import ctypes
import fcntl
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

private = Path("/srv/noname-2026/private")
archive = private / "archive/2026"
if not (private / "active").is_file() or not (archive / "community.json").is_file():
    raise SystemExit("Expected the published 2026 archive")
if archive.is_symlink() or os.geteuid() != 0:
    raise SystemExit("Run as root against the regular archive directory")

lock = open("/run/lock/noname-wrapped-refresh.lock", "a")
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
os.umask(0o077)
work = Path(tempfile.mkdtemp(prefix="wrapped-rebuild-", dir=private))
print("Staging directory:", work, flush=True)
subprocess.run(
    [
        sys.executable, Path(__file__).with_name("prepare_wrapped.py"),
        "/root/tfcbot/elo.db", work / "archive", "2026",
        os.environ.get("WRAPPED_FONT", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        "--live-source",
    ],
    check=True,
)
fresh = work / "archive/2026"
old_files = {f.name for f in archive.iterdir()}
if old_files != {f.name for f in fresh.iterdir()}:
    raise SystemExit("Archive file list changed. Review staged files before publishing.")

# Compare Buck with the website's linked Steam totals for this year only.
# His previous archive omitted these fields, so it cannot serve as the baseline.
buck = "1535973355750948905"
steam = "STEAM_0:1:212615736"
zone = ZoneInfo("America/New_York")
window = [int(datetime(y, 1, 1, tzinfo=zone).timestamp()) for y in (2026, 2027)]
with sqlite3.connect("file:/root/tfcbot/elo.db?mode=ro", uri=True) as db:
    db.execute("begin")
    totals = db.execute(
        """select count(distinct s.match_id), sum(s.kills), sum(s.deaths),
                  sum(s.flag_captures), sum(s.enemy_damage), sum(s.conc_jumps)
           from match_player_stats s join matches m using(match_id)
           where m.status='completed' and m.match_type='pickup'
           and m.created_at>=? and m.created_at<?
           and (s.steam_id=? or (coalesce(s.steam_id,'')='' and s.player_key=?))""",
        [*window, steam, steam],
    ).fetchone()
    mvps = db.execute(
        """select count(distinct v.match_id)
           from canonical_match_mvps v join matches m using(match_id)
           where m.status='completed' and m.match_type='pickup'
           and m.created_at>=? and m.created_at<?
           and (v.mvp_player_key=? or v.steam_id=?)""",
        [*window, steam, steam],
    ).fetchone()[0]
expected = dict(zip(
    ("linkedMatches", "kills", "deaths", "flag_captures", "enemy_damage", "conc_jumps"),
    totals,
))
expected["MVP"] = mvps
if not totals[0] or not mvps or not (fresh / f"{buck}.json").is_file():
    raise SystemExit("Missing Buck's 2026 match data or recap")

for file in fresh.glob("*.json"):
    old = json.loads((archive / file.name).read_bytes())
    new = json.loads(file.read_bytes())
    stats = new["stats"]
    if file.stem == "community":
        if stats["games"] != old["stats"]["games"] or new["last"] != old["last"]:
            raise SystemExit("Completed pickup coverage changed")
        if any(stats.get(k, 0) != old["stats"].get(k, 0)
               for k in ("kills", "deaths", "flag_captures", "enemy_damage", "conc_jumps", "MVP")):
            raise SystemExit("Community totals changed")
        continue
    if stats["games"] != sum(stats.get(k, 0) for k in ("wins", "losses", "ties")):
        raise SystemExit(f"Inconsistent results for {file.stem}")
    if new["elo"] and len(new["elo"]) != stats["games"]:
        raise SystemExit(f"Inconsistent rating history for {file.stem}")
    if old["elo"] and len(old["elo"]) != stats["games"]:
        raise SystemExit(f"Rated pickup coverage changed for {file.stem}")
    if file.stem == buck:
        if any(stats.get(k, 0) != old["stats"].get(k, 0)
               for k in ("games", "wins", "losses", "ties")):
            raise SystemExit("Buck's rated record changed")
        for key, value in expected.items():
            if stats.get(key, 0) != (value or 0):
                raise SystemExit(f"Buck {key}: expected {value}, got {stats.get(key, 0)}")
        print("Verified Buck's 2026 totals:", expected, flush=True)
        continue
    for k in ("kills", "deaths", "flag_captures", "enemy_damage", "conc_jumps", "MVP"):
        if stats.get(k, 0) != old["stats"].get(k, 0):
            raise SystemExit(f"Unexpected change to {k} for {file.stem}")

for file in [fresh, *fresh.iterdir()]:
    original = (archive if file == fresh else archive / file.name).stat()
    os.chown(file, original.st_uid, original.st_gid)
    os.chmod(file, original.st_mode & 0o777)

# Linux renameat2(RENAME_EXCHANGE) keeps the public path available throughout.
exchange = ctypes.CDLL(None, use_errno=True).renameat2
if exchange(-100, os.fsencode(fresh), -100, os.fsencode(archive), 2):
    error = ctypes.get_errno()
    raise OSError(error, os.strerror(error))
print("Published 2026 recaps and cards. Prior directory saved in", fresh)
