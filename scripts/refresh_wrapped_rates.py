"""Refresh only the published 2026 win-rate rankings, preserving the original recaps."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

private = Path("/srv/noname-2026/private")
archive = private / "archive/2026"
keys = ("mapsrate", "mapsworst", "improved", "withTeamrate")
if not (private / "active").is_file() or not (archive / "community.json").is_file():
    raise SystemExit("Expected the published 2026 archive")

with tempfile.TemporaryDirectory(dir=private) as work:
    stage = Path(work)
    subprocess.run(
        [sys.executable, Path(__file__).with_name("wrapped.py"), "/root/tfcbot/elo.db",
         stage, "2026", "--until", "2027-01-01"],
        check=True,
    )
    fresh = stage / "2026"
    if {p.name for p in archive.glob("*.json")} != {p.name for p in fresh.glob("*.json")}:
        raise SystemExit("Archive roster changed, review before updating")
    changes = []
    for path in archive.glob("*.json"):
        old = json.loads(path.read_bytes())
        new = json.loads((fresh / path.name).read_bytes())
        if any(old["stats"].get(k, 0) != new["stats"].get(k, 0)
               for k in ("games", "wins", "losses", "ties")):
            raise SystemExit(f"Match record changed for {path.name}, review before updating")
        if path.stem == "community":
            continue
        social = old["social"].copy()
        for key in keys:
            social.pop(key, None)
            if key in new["social"]:
                social[key] = new["social"][key]
        if social != old["social"]:
            old["social"] = social
            candidate = stage / path.name
            candidate.write_text(json.dumps(old, ensure_ascii=False, sort_keys=True), encoding="utf8")
            original = path.stat()
            os.chown(candidate, original.st_uid, original.st_gid)
            shutil.copymode(path, candidate)
            changes.append(path)

    if changes:
        backup = Path(tempfile.mkdtemp(prefix="before-win-rates-", dir=private))
        for path in changes:
            shutil.copy2(path, backup / path.name)
        print("Original files saved in", backup, flush=True)
        for path in changes:
            (stage / path.name).replace(path)
    print("Updated recaps:", len(changes))
