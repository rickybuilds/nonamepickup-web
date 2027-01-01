"""Prepare an offline V3 candidate. This program never publishes or starts services."""

import argparse
import json
import sqlite3
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("database", type=Path)
parser.add_argument("--live-source", action="store_true")
parser.add_argument(
    "stage",
    type=Path,
    help="Private staging directory containing any prior year folders",
)
parser.add_argument("year", type=int)
parser.add_argument("font", type=Path)
args = parser.parse_args()
root = args.stage.resolve()
year = str(args.year)
zone = "America/New_York"
cutoff = datetime(args.year + 1, 1, 1, tzinfo=ZoneInfo(zone))
if datetime.now(ZoneInfo(zone)) < cutoff:
    parser.error("The reporting year has not ended in New York")
if not args.font.is_file() or not args.database.is_file():
    parser.error("Supply an existing database and font")
if root.is_relative_to(Path(__file__).resolve().parents[1]):
    parser.error("Keep staging outside the checkout")
with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
    db.execute("pragma query_only=on")
    db.execute("pragma cache_size=-16384")
    if args.live_source and db.execute("pragma journal_mode").fetchone()[0] != "wal":
        raise SystemExit("Live Wrapped requires WAL mode to allow concurrent writes")
    if not args.live_source and db.execute("pragma quick_check").fetchall() != [("ok",)]:
        raise SystemExit("SQLite backup failed quick_check")
    pending = db.execute(
        """select count(*) from matches where match_type='pickup'
        and created_at>=? and created_at<? and status not in ('completed','cancelled','playtest')""",
        (
            int(datetime(args.year, 1, 1, tzinfo=ZoneInfo(zone)).timestamp()),
            int(cutoff.timestamp()),
        ),
    ).fetchone()[0]
    if pending:
        raise SystemExit(f"Review {pending} unsettled pickups before closing the year")
root.mkdir(parents=True, exist_ok=True)
ready = root / "complete.json"
ready.unlink(missing_ok=True)
scripts = Path(__file__).resolve().parent
subprocess.run(
    [
        sys.executable,
        scripts / "wrapped.py",
        args.database,
        root,
        year,
        "--zone",
        zone,
        "--until",
        str(cutoff.date()),
        *(["--import-digest", root.parent / "imports.sha256"] if args.live_source else []),
    ],
    check=True,
)
subprocess.run(
    [sys.executable, scripts / "wrapped_cards.py", root, args.font, year,
     *(["--fast"] if args.live_source else [])], check=True
)
years = json.loads((root / "years.json").read_text())
for y in years:
    for file in (root / y).glob("*.json"):
        profile = json.loads(file.read_text(encoding="utf8"))
        t = profile["period"]
        if (
            t["start"] != y + "-01-01"
            or t["until"] != str(int(y) + 1) + "-01-01"
            or t["zone"] != zone
            or t["year"] != int(y)
            or profile.get("extras")
            or profile.get("casino")
            or profile.get("backed")
            or not file.with_suffix(".png").is_file()
        ):
            raise SystemExit(
                f"Review incomplete or non-public artifact {file.name} in {y}"
            )
ready.write_text(json.dumps(years))
print(
    "Private candidate ready for import verification."
)
