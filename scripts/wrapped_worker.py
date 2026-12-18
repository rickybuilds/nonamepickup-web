"""Run via a non-overlapping systemd timer. Never write to the bot DB."""

import os, subprocess, sys, time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

state = Path(os.environ.get("WRAPPED_STATE", "/var/lib/noname-wrapped"))
source = Path(os.environ.get("WRAPPED_SOURCE", "/root/tfcbot/elo.db"))
state.mkdir(parents=True, exist_ok=True)
now = int(time.time())
zone = os.environ.get("WRAPPED_ZONE", "America/New_York")
local = datetime.fromtimestamp(now, ZoneInfo(zone))
# Continue accepting delayed imports during January. Never change public archives.
for year in range(max(2026, local.year - int(local.month == 1)), local.year + 1):
    subprocess.run(
        [
            sys.executable,
            str(Path(__file__).with_name("wrapped.py")),
            str(source),
            str(state),
            str(year),
            "--until",
            f"{year+1}-01-01",
            "--zone",
            zone,
            "--as-of",
            str(now),
            "--live",
        ],
        check=True,
    )

heartbeat = state / "last-check.tmp"
heartbeat.write_text(local.isoformat())
heartbeat.replace(state / "last-check")
