"""Refresh the protected 2026 review from a read-only SQLite online backup.

The default writes a private candidate only. --install-review swaps only the
existing Nginx review data directory. It cannot enable public Wrapped.
"""

import argparse
import ctypes
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import ImageFont

ZONE = ZoneInfo("America/New_York")
START = int(datetime(2026, 1, 1, tzinfo=ZONE).timestamp())
END = int(datetime(2027, 1, 1, tzinfo=ZONE).timestamp())
SCRIPTS = Path(__file__).resolve().parent
TARGET = Path("/srv/noname-wrapped-review")


def live_database():
    # Read only the names of files the API and bot already have open.
    found = set()
    for service in ("tfcapi", "tfcbot"):
        pid = subprocess.check_output(["pm2", "pid", service], text=True).strip()
        if not pid.isdecimal() or pid == "0":
            raise SystemExit(
                f"Cannot identify {service}. Supply --database explicitly."
            )
        for fd in Path("/proc", pid, "fd").iterdir():
            try:
                path = fd.resolve(strict=True)
            except (OSError, RuntimeError):
                continue
            if path.name == "elo.db":
                found.add(path)
    if len(found) != 1:
        raise SystemExit("Cannot confirm one elo.db. Supply --database explicitly.")
    return found.pop()


def backup(source, dest):
    if not source.is_file():
        raise SystemExit("Missing database")
    with closing(
        sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)
    ) as db:
        db.execute("pragma query_only=on")
        db.execute("pragma cache_size=-16384")
        size = (
            db.execute("pragma page_count").fetchone()[0]
            * db.execute("pragma page_size").fetchone()[0]
        )
        if shutil.disk_usage(dest.parent).free < size + 2 * 1024**3:
            raise SystemExit("Insufficient disk space for backup plus 2 GiB reserve")
        deadline = time.monotonic() + 900

        def check(status, remaining, total):
            if time.monotonic() > deadline:
                raise SystemExit("Backup timed out. Retry off peak.")

        print("Taking a private SQLite backup of", source, flush=True)
        # Pin a WAL snapshot so active imports cannot continually restart
        # the copy. Release the read transaction before any aggregation.
        if db.execute("pragma journal_mode").fetchone()[0].lower() == "wal":
            db.execute("begin")
            db.execute("select match_id from matches limit 1").fetchone()
        captured = int(time.time())
        with closing(sqlite3.connect(dest)) as copy:
            db.backup(copy, pages=512, progress=check, sleep=0.25)
        return captured


def inspect_snapshot(snapshot, timestamp):
    with closing(
        sqlite3.connect(snapshot.resolve().as_uri() + "?mode=ro", uri=True)
    ) as db:
        window = (START, min(END, timestamp + 1))
        count, latest = db.execute(
            """SELECT count(*),max(created_at) FROM matches
            WHERE match_type='pickup' AND status='completed' AND created_at>=? AND created_at<?""",
            window,
        ).fetchone()
        if not count:
            raise SystemExit("No eligible completed pickups")
        print(
            "Latest eligible pickup",
            datetime.fromtimestamp(latest, ZONE).isoformat(),
            flush=True,
        )
        if timestamp >= END:
            pending = db.execute(
                """SELECT match_id FROM matches WHERE match_type='pickup'
                AND created_at>=? AND created_at<? AND (status IS NULL OR status NOT IN
                ('completed','cancelled','playtest'))""",
                window,
            ).fetchall()
            missing = db.execute(
                """SELECT m.match_id FROM matches m WHERE m.match_type='pickup'
                AND m.status='completed' AND m.created_at>=? AND m.created_at<?
                AND NOT EXISTS(SELECT 1 FROM match_player_stats s WHERE s.match_id=m.match_id)""",
                (END - 86400, END),
            ).fetchall()
            if pending or missing:
                raise SystemExit(
                    f"Check unsettled pickups {pending} or missing Dec 31 stats {missing} before closing."
                )
            if latest < END - 86400:
                raise SystemExit(
                    "No Dec 31 games found. Verify snapshot freshness before closing."
                )
        return count


def render(snapshot, archive, output, font, timestamp):
    count = inspect_snapshot(snapshot, timestamp)
    subprocess.run(
        [
            sys.executable,
            SCRIPTS / "wrapped.py",
            snapshot,
            archive,
            "2026",
            "--until",
            "2027-01-01",
            "--as-of",
            str(timestamp),
            "--zone",
            ZONE.key,
        ],
        check=True,
    )
    subprocess.run(
        [sys.executable, SCRIPTS / "wrapped_cards.py", archive, font, "2026"],
        check=True,
    )
    (output / "years").mkdir(parents=True)
    (output / "2026").mkdir()
    with closing(
        sqlite3.connect(snapshot.resolve().as_uri() + "?mode=ro", uri=True)
    ) as db:
        hidden = {
            str(row[0])
            for row in db.execute("SELECT player_id FROM user_prefs WHERE hide_elo=1")
        }
    for file in (archive / "2026").glob("*.json"):
        p = json.loads(file.read_text(encoding="utf8"))
        if p.get("extras") or p.get("backed") or p.get("casino"):
            raise SystemExit("Unexpected side games")
        if file.stem in hidden:
            if (
                p["elo"]
                or p["monthlyElo"]
                or any(k in p["social"] for k in ("mapselo", "withTeamelo"))
            ):
                raise SystemExit("Unexpected private rating")
            for name in ("gain", "drop", "upset"):
                p["records"].pop(name, None)
        (output / "2026" / file.name).write_text(
            json.dumps(dict(ok=True, data=p)), encoding="utf8"
        )
        (output / "years" / file.name).write_text(
            json.dumps(dict(ok=True, preview=True, years=["2026"]))
        )
        image = file.with_suffix(".png")
        shutil.copyfile(image, output / "2026" / image.name)
    community = json.loads((output / "2026/community.json").read_text())["data"]
    period = community["period"]
    if period["games"] != count or community["stats"]["games"] != count:
        raise SystemExit("Pickup count mismatch")
    print(
        f"{count} completed pickups through {period['through']}. Last match {period['lastMatch']}."
    )
    return period


def install(stage, period):
    previous = json.loads((TARGET / "2026/community.json").read_text())["data"][
        "period"
    ]
    if (
        previous["games"] > period["games"]
        or previous.get("through", "") > period["through"]
    ):
        raise SystemExit("Refusing to replace a newer or larger archive")
    gid = TARGET.stat().st_gid
    for f in [stage, *stage.rglob("*")]:
        os.chown(f, 0, gid)
        f.chmod(0o750 if f.is_dir() else 0o640)
    # Linux RENAME_EXCHANGE leaves the previous tree in the private work folder.
    swap = ctypes.CDLL(None, use_errno=True).renameat2
    if swap(-100, os.fsencode(stage), -100, os.fsencode(TARGET), 2):
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))
    print("Updated protected data only. Previous review:", stage)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path)
    parser.add_argument(
        "--font",
        type=Path,
        default=Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    )
    parser.add_argument("--install-review", action="store_true")
    parser.add_argument(
        "--final",
        action="store_true",
        help="Require closed 2026 and finalized Dec 31 games",
    )
    args = parser.parse_args()
    os.umask(0o077)
    if (
        args.install_review
        and args.database is not None
        and not args.database.is_absolute()
    ):
        parser.error("Specify an absolute database path")
    if args.final and time.time() < END:
        parser.error("2026 has not ended in New York")
    if args.install_review:
        import fcntl

        if (
            os.geteuid() != 0
            or TARGET.is_symlink()
            or not (TARGET / "2026/community.json").is_file()
        ):
            parser.error("Expected the installed private review directory and root")
        if {p.name for p in TARGET.iterdir()} != {"2026", "years"}:
            parser.error("Unexpected review layout. Other years must be preserved.")
        lock = open("/run/lock/noname-wrapped-refresh.lock", "a")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        os.nice(15)
    ImageFont.truetype(str(args.font), 24)
    source = args.database or live_database()
    work = Path(
        tempfile.mkdtemp(
            prefix="wrapped-", dir=TARGET.parent if args.install_review else None
        )
    )
    stage = work / "recaps"
    with tempfile.TemporaryDirectory(dir=work) as private:
        snapshot = Path(private) / "snapshot.db"
        timestamp = backup(source, snapshot)
        period = render(
            snapshot, Path(private) / "archive", stage, args.font, timestamp
        )
    if args.install_review:
        install(stage, period)
    else:
        print("Staged only:", stage)


if __name__ == "__main__":
    main()
