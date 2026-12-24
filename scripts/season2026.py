"""Offline staging, readiness, and reversible 2026 activation. Never run from Discord input."""
import hashlib
import json
import os
import re
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import sqlite3
import subprocess
import sys
import time
import fcntl
from urllib.request import urlopen

root = Path(__file__).resolve().parents[1]
public_root = Path("/var/www/noname-public")
current = public_root / "current"
web = current / "with-wrapped"
base = Path("/srv/noname-2026")
state = base / "private"
live = Path("/root/tfcbot/elo.db")
conf = Path("/etc/nginx/snippets/noname-wrapped-review.conf")
old = state / "review.conf"
new = state / "public.conf"
receipt = state / "ready.json"
arm = state / "approve"
origin = "https://nonamepickup.servehalflife.com"
eastern = ZoneInfo("America/New_York")
end = int(datetime(2027, 1, 1, tzinfo=eastern).timestamp())
start = int(datetime(2026, 1, 1, tzinfo=eastern).timestamp())


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def run(*args, cwd=root, **kwargs):
    subprocess.run(args, cwd=cwd, check=True, **kwargs)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=root, text=True).strip()


def db(path):
    return sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)


def snapshot():
    source = db(live)
    target = sqlite3.connect(state / "backup.db")
    with target:
        source.backup(target, pages=512)
    target.close()
    source.close()


def reconcile():
    period = json.loads((state / "archive/2026/community.json").read_text())
    with db(live) as source:
        source.execute("begin")
        rows = source.execute(
            "select match_id,status from matches where match_type='pickup' and created_at>=? and created_at<? "
            "and status not in ('cancelled','playtest') order by created_at,match_id", (start,end)
        ).fetchall()
        require(rows and all(r[1] == "completed" for r in rows), "Unsettled pickups")
        require(len(rows) == period["stats"]["games"] and rows[-1][0] == period["last"][1], "Stale archive")
        with db(state / "backup.db") as previous:
            query = "select * from matches where match_type='pickup' and created_at>=? and created_at<? order by created_at,match_id"
            require(source.execute(query,(start,end)).fetchall() == previous.execute(query,(start,end)).fetchall(), "Match data changed")
            # Imports can replace player rows without touching the match itself.
            for table, keys in (("match_player_stats", "s.player_key"),
                                ("match_player_round_stats", "s.player_key,s.round_num")):
                query = f"""select s.* from {table} s join matches m using(match_id)
                    where m.match_type='pickup' and m.status='completed'
                    and m.created_at>=? and m.created_at<? order by m.match_id,{keys}"""
                latest = source.execute(query, (start, end))
                saved = previous.execute(query, (start, end))
                while True:
                    batch = latest.fetchmany(256)
                    require(batch == saved.fetchmany(256), "Player imports changed. Prepare again.")
                    if not batch:
                        break
        missing = source.execute(
            "select match_id from matches m where match_type='pickup' and status='completed' and created_at>=? and created_at<? "
            "and not exists(select 1 from match_player_stats s where s.match_id=m.match_id) order by match_id", (start,end)
        ).fetchall()
        require(not source.execute(
            "select 1 from matches m where match_type='pickup' and status='completed' and created_at>=? and created_at<? "
            "and not exists(select 1 from match_player_stats s where s.match_id=m.match_id)", (end-86400,end)
        ).fetchone(), "Missing final-day player imports")
    return dict(games=len(rows), last=rows[-1][0], missing=[r[0] for r in missing])


def digest():
    h = hashlib.sha256()
    assets = [public_root / "nn2026" / name for name in (web / "assets.list").read_text().splitlines()]
    for folder in [web.resolve(), *assets, state/"archive", new, old, state/"backup.db"]:
        for path in sorted(folder.rglob("*")) if folder.is_dir() else [folder]:
            if path.is_file():
                h.update(str(path).encode())
                with path.open("rb") as data:
                    while block := data.read(1024*1024):
                        h.update(block)
    return h.hexdigest()


def rules(site):
    deployed = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd="/var/www/tfcbot", text=True
    ).strip()
    require(deployed == git("rev-parse", "HEAD"), "Publish this main revision before staging Wrapped")
    manifest = (site / "assets.list").read_text().splitlines()
    require(all(Path(name).name == name and (public_root / "nn2026" / name).is_file()
                for name in manifest), "Missing release assets")
    require(sum(name.endswith(".mp3") for name in manifest) == 2, "Missing music")
    pages = sorted(p.name for p in site.glob("*.html"))
    public = {name + ".html" for name in """
        admin-elo analytics compare coolest-dude defense-iq index kicked leaderboard live
        map-vision-compare map match matches mvp-breakdown mvp-comparison pickup-live
        pickup-replay ping player prediction-rules predictions replay-v2 round-playback
        speedrun-map speedrun-maps speedrun-player speedrun-replay speedruns tracker
        vegasodds wrapped
    """.split()}
    require(public == set(pages), f"Unexpected or missing public pages: {sorted(public ^ set(pages))}")
    for page in pages:
        html = (site / page).read_text(encoding="utf8")
        require(not re.search(r'["\x27]/?assets/[a-f0-9]{12}-', html),
                f"{page} references generated assets outside /nn2026/")
        assets = re.findall(r'["\x27]/?nn2026/([\w.-]+)', html)
        require(assets, f"No release assets in {page}")
        for asset in assets:
            require((public_root / "nn2026" / asset).is_file(), f"Missing {asset} for {page}")
    # Keep the main publisher's routing and symlink. Only change the selected
    # HTML variant, story links and archive access in the managed block.
    prefix, marker, block = conf.read_text().partition("\n# BEGIN NONAME PUBLIC ROOT\n")
    require(marker and block.endswith("# END NONAME PUBLIC ROOT\n"), "Publish main first")
    changes = {
        "apps/web|wrapped-data|api/wrapped": "apps/web|wrapped-data|v3/wrapped-data",
        "rewrite ^/wrapped[.]html$ https://nonamepickup.servehalflife.com/v3/wrapped.html redirect;":
            "rewrite ^/v3/wrapped[.]html$ https://nonamepickup.servehalflife.com/wrapped.html redirect;\n"
            "rewrite ^/wrapped[.]html$ /_nn_public/wrapped.html last;",
        f"alias {current}/;": f"alias {web}/;",
    }
    for before, after in changes.items():
        require(block.count(before) == 1, "Unexpected main routing: " + before)
        block = block.replace(before, after)
    return prefix + marker + """location ^~ /nn2026/ {
    root /var/www/noname-public;
    autoindex off;
}
location ^~ /api/wrapped/ {
    if ($https != on) { return 403; }
    proxy_set_header Authorization "";
    proxy_set_header Cookie "";
    proxy_cache off;
    proxy_pass http://unix:/run/noname-season/api.sock:/;
}
""" + block


def check_nginx(candidate):
    # Test in a private systemd mount namespace. Nginx never reads a replacement
    # from the production filesystem until the activation operation.
    run("systemd-run","--quiet","--wait","--pipe","--collect",
        "--property=BindReadOnlyPaths="+str(candidate)+":"+str(conf),
        "/usr/sbin/nginx","-t")


def preserve_candidate():
    # Keep incomplete builds and cancelled previews private. Never move live data.
    require(not (state/"active").exists() and "/run/noname-season/api.sock" not in conf.read_text(),
            "Cannot replace a published archive")
    previous = state / ("superseded-" + str(time.time_ns()))
    for item in (receipt, arm, old, new, state/"archive", *state.glob("backup.db*")):
        if item.exists():
            previous.mkdir(mode=0o700, exist_ok=True)
            item.rename(previous / item.name)


def stage(rehearsal):
    require("noname-wrapped.htpasswd" in conf.read_text() and not conf.is_symlink(), "Expected the private review include")
    require(not git("status","--porcelain","--untracked-files=no"), "Use a clean release checkout")
    require(current.is_symlink() and current.resolve().parent == public_root and web.is_dir(),
            "Deploy main with both frontend variants first")
    require(not (state/"active").exists(), "Already live")
    if not rehearsal:
        require(time.time() >= end, "The year has not closed")
    candidate = rules(web)
    if rehearsal:
        (state/"proposed.conf").write_text(candidate)
        check_nginx(state/"proposed.conf")
        print("Rehearsal only. No routing, archive, or service changes.")
        return
    preserve_candidate()
    snapshot()
    run("python3","scripts/prepare_wrapped.py",state/"backup.db",state/"archive","2026",
        os.getenv("WRAPPED_FONT","/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
    old.write_bytes(conf.read_bytes())
    new.write_text(candidate)
    check_services()
    report = dict(reconcile(), revision=git("rev-parse","HEAD"), digest=digest(),
                  players=len(list((state/"archive/2026").glob("[0-9]*.json"))))
    require(report["players"] > 0, "No personal recaps")
    pending = state / "ready.tmp"
    pending.write_text(json.dumps(report))
    pending.replace(receipt)

def replace(path):
    tmp = conf.with_suffix(".next")
    tmp.write_bytes(path.read_bytes())
    os.replace(tmp,conf)
    run("nginx","-t")
    run("systemctl","reload","nginx")
    time.sleep(2)  # Allow new workers to accept the verification requests.


def verify():
    for path in ["/", "/wrapped.html", "/matches.html", "/round-playback.html"]:
        with urlopen(origin+path+"?seasoncheck="+str(time.time_ns()),timeout=10) as response:
            require(b"/nn2026/" in response.read(), "Public site health check failed")
    with urlopen(origin+"/api/wrapped/2026/community.json",timeout=10) as response:
        require(json.load(response)["data"]["stats"]["games"] == json.loads(receipt.read_text())["games"], "Public archive mismatch")
    with urlopen(origin+"/api/wrapped/years.json?id=community",timeout=10) as response:
        require("2026" in json.load(response)["years"], "Archive manifest unavailable")
    with urlopen(origin+"/v3/wrapped.html?year=2026&id=community",timeout=10) as response:
        require(response.url == origin+"/wrapped.html?year=2026&id=community", "Old story links must redirect")
    with urlopen(origin+"/api/wrapped/2026/community.png",timeout=10) as response:
        require(response.read(8) == b"\x89PNG\r\n\x1a\n", "Bad public card")
    with urlopen(origin+"/api/matches?archive=1&limit=1",timeout=10) as response:
        require(json.load(response)["ok"], "Match API unavailable")


def check_services():
    with urlopen(origin+"/api/matches?archive=1&limit=1",timeout=10) as response:
        require(json.load(response).get("previewMatch") is True, "Missing match preview API")
    check_nginx(new)


def check():
    report = json.loads(receipt.read_text())
    require(time.time() >= end and git("rev-parse","HEAD") == report["revision"], "Wrong candidate")
    require(not git("status","--porcelain","--untracked-files=no"), "Checkout changed")
    require(conf.read_bytes() == old.read_bytes(), "Review routing has changed")
    require(new.read_text() == rules(web), "Restage after routing changes")
    require(report["digest"] == digest(), "Artifacts changed")
    require(all(report[k] == v for k,v in reconcile().items()), "Restage after imports")
    check_services()
    print(report)
    return report


def activate():
    require(time.time() >= end and not (state/"active").exists(), "Launch unavailable")
    require(arm.is_file() and not arm.is_symlink() and arm.stat().st_uid == 0
            and arm.stat().st_mode & 0o777 == 0o600 and 0 <= time.time() - arm.stat().st_mtime <= 90,
            "Fresh owner confirmation required")
    approved = arm.read_text().strip()
    arm.unlink()
    report = check()
    require(approved == report["digest"] and time.time() >= end, "Confirmation no longer valid")
    try:
        run("systemctl","restart","noname-season-api")
        run("curl","-fsS","--unix-socket","/run/noname-season/api.sock","http://localhost/2026/community.json",stdout=subprocess.DEVNULL)
        replace(new)
        verify()
        run("systemctl","enable","noname-season-api")
        (state/"active").write_text(report["digest"])
    except BaseException:
        if conf.read_bytes() == new.read_bytes():
            replace(old)
        run("systemctl","disable","--now","noname-season-api")
        raise


def rollback():
    require(conf.read_bytes() in (old.read_bytes(),new.read_bytes()), "Unexpected Nginx configuration")
    replace(old)
    (state/"active").unlink(missing_ok=True)
    arm.unlink(missing_ok=True)
    run("systemctl","disable","--now","noname-season-api")


if __name__ == "__main__":
    command = sys.argv[1:]
    require(command in [[c] for c in ("rehearse","stage","check","activate","rollback")], "Choose rehearse, stage, check, activate or rollback")
    base.mkdir(mode=0o755, exist_ok=True)
    state.mkdir(mode=0o700, exist_ok=True)
    # update.sh locks before fetching main. Direct publishes and restores
    # also hold the website lock.
    with Path("/run/noname-update.lock").open("w") as update, Path("/run/noname-website.lock").open("w") as lock:
        fcntl.flock(update,fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(lock,fcntl.LOCK_EX | fcntl.LOCK_NB)
        if command[0] in ("rehearse","stage"):
            stage(command[0] == "rehearse")
        else:
            {"check":check,"activate":activate,"rollback":rollback}[command[0]]()
