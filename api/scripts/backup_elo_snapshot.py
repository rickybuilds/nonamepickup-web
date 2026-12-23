"""One-off pre-recovery backup on the pickup VPS. Never overwrite a backup."""

import os
import shutil
import sqlite3
import tempfile
import time
from contextlib import closing
from pathlib import Path

SOURCE = Path("/root/tfcbot/elo.db")
DISK = Path("/mnt/tfc-webserver-hdd")
GIB = 1024**3


def main():
    os.umask(0o077)
    if not DISK.is_mount() or DISK.stat().st_dev == SOURCE.stat().st_dev:
        raise SystemExit("Expected a separate mounted backup disk")
    root = DISK / "wrapped-recovery-2026"
    root.mkdir(mode=0o700, exist_ok=True)
    if root.is_symlink() or root.stat().st_dev != DISK.stat().st_dev:
        raise SystemExit("Unexpected backup directory")
    folder = Path(tempfile.mkdtemp(prefix="snapshot-", dir=root))
    partial = folder / "elo.partial"
    start = time.monotonic()
    last = -10
    wal = Path(str(SOURCE) + "-wal")
    print("Working directory", folder, flush=True)

    def progress(status, remaining, total):
        nonlocal last
        elapsed = time.monotonic() - start
        if elapsed - last < 5 and remaining:
            return
        last = elapsed
        size = wal.stat().st_size if wal.exists() else 0
        print(f"Copy {100*(total-remaining)/max(total,1):.1f}%  "
              f"{elapsed:.0f}s  WAL {size/1024**2:.0f} MiB", flush=True)
        if size > GIB or shutil.disk_usage(SOURCE.parent).free < 3*GIB:
            raise SystemExit("Stopped to protect source disk space")
        if shutil.disk_usage(folder).free < 2*GIB:
            raise SystemExit("Low backup disk space")

    with closing(sqlite3.connect(SOURCE.as_uri() + "?mode=ro", uri=True)) as src:
        if src.execute("PRAGMA journal_mode").fetchone()[0] != "wal":
            raise SystemExit("Expected WAL mode")
        # Keep the same read transaction open across all backup steps.
        src.execute("BEGIN")
        src.execute("SELECT count(*) FROM sqlite_schema").fetchone()
        pages = src.execute("PRAGMA page_count").fetchone()[0]
        page_size = src.execute("PRAGMA page_size").fetchone()[0]
        if shutil.disk_usage(folder).free < pages * page_size + 3*GIB:
            raise SystemExit("Insufficient backup space")
        with closing(sqlite3.connect(partial)) as dst:
            src.backup(dst, pages=1024, progress=progress, sleep=0.25)

    print("Snapshot released. Checking backup integrity...", flush=True)
    with closing(sqlite3.connect(partial)) as check:
        if check.execute("PRAGMA journal_mode=DELETE").fetchone()[0] != "delete":
            raise SystemExit("Backup could not be made standalone")
        if check.execute("PRAGMA page_count").fetchone()[0] != pages:
            raise SystemExit("Page count mismatch")

        def heartbeat():
            nonlocal last
            elapsed = time.monotonic() - start
            if elapsed - last >= 10:
                print(f"Checking backup... {elapsed:.0f}s elapsed", flush=True)
                last = elapsed
            return 0

        check.set_progress_handler(heartbeat, 100000)
        result = check.execute("PRAGMA quick_check(10)").fetchall()
        if result != [("ok",)]:
            raise SystemExit(f"Integrity failure: {result}")
    final = partial.rename(folder / "elo.db")
    print(f"BACKUP VERIFIED {final} ({time.monotonic()-start:.0f}s)", flush=True)


if __name__ == "__main__":
    main()
