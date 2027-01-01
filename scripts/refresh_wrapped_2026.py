"""Rebuild the published 2026 recaps and cards, retaining the prior directory."""

import ctypes
import fcntl
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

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

for file in fresh.glob("*.json"):
    old = json.loads((archive / file.name).read_bytes())
    new = json.loads(file.read_bytes())
    stats = new["stats"]
    if file.stem == "community":
        if stats["games"] != old["stats"]["games"] or new["last"] != old["last"]:
            raise SystemExit("Completed pickup coverage changed")
        continue
    if stats["games"] != sum(stats.get(k, 0) for k in ("wins", "losses", "ties")):
        raise SystemExit(f"Inconsistent results for {file.stem}")
    if new["elo"] and len(new["elo"]) != stats["games"]:
        raise SystemExit(f"Inconsistent rating history for {file.stem}")
    if old["elo"] and len(old["elo"]) != stats["games"]:
        raise SystemExit(f"Rated pickup coverage changed for {file.stem}")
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
