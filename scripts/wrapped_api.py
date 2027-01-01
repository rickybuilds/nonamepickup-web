"""Private WSGI endpoint. Only accessible via the authenticated Nginx location."""

import hashlib, io, json, os, re, sqlite3
from contextlib import closing
from pathlib import Path
from wrapped_cards import render_card

state = Path(os.environ.get("WRAPPED_STATE", "/var/lib/noname-wrapped"))
source = Path(os.environ.get("WRAPPED_SOURCE", "/root/tfcbot/elo.db"))
font = os.environ.get(
    "WRAPPED_FONT", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
)


card_revision = hashlib.sha256(
    Path(__file__).with_name("wrapped_cards.py").read_bytes()
).hexdigest()[:12]


def read(path):
    return closing(
        sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)
    )


def fetch(path):
    match = re.fullmatch(r"/(years|[0-9]{4})/(community|[0-9]{1,20})\.(json|png)", path)
    with read(state / "live.db") as db:
        if path in ("/status", "/audit"):
            periods = []
            for row in db.execute("select period from builds order by year desc"):
                period = json.loads(row[0])
                if path == "/status" and "eventAudit" in period:
                    audit = period["eventAudit"]
                    issues = audit.pop("matches")
                    audit["correctedKillMatches"] = [
                        mid
                        for mid, counts in issues.items()
                        if counts.get("killRemoved")
                    ]
                periods.append(period)
            return {
                "ok": True,
                "lastCheck": (state / "last-check").read_text(),
                "periods": periods,
            }
        if not match:
            return None
        year, pid, kind = match.groups()
        if year == "years":
            if kind != "json":
                return None
            years = [
                str(r[0])
                for r in db.execute(
                    "select year from recaps where pid=? order by year desc", (pid,)
                )
            ]
            return {"ok": True, "preview": True, "years": years}
        row = db.execute(
            "select version,data from recaps where year=? and pid=?", (year, pid)
        ).fetchone()
    if not row:
        return None
    version, data = row
    version += "-" + card_revision
    profile = json.loads(data)
    if pid != "community":
        with read(source) as db:
            if db.execute(
                "select 1 from user_prefs where player_id=? and hide_elo=1", (pid,)
            ).fetchone():
                profile.update(elo=[], monthlyElo={})
                profile.pop("peakElo", None)
                for key in ("gain", "drop", "upset"):
                    profile["records"].pop(key, None)
                for key in ("mapselo", "withTeamelo"):
                    profile["social"].pop(key, None)
                version += "-hidden"
    if kind == "json":
        return {"ok": True, "version": version, "data": profile}
    # One atomic cache slot per card, even across many rebuilds.
    file = state / f"{year}-{pid}.card"
    prefix = (version + "\n").encode()
    if file.exists():
        raw = file.read_bytes()
        if raw.startswith(prefix):
            return raw[len(prefix) :]
    buf = io.BytesIO()
    render_card(profile, year, pid, font).save(buf, "PNG")
    tmp = file.with_suffix(".tmp")
    tmp.write_bytes(prefix + buf.getvalue())
    tmp.replace(file)
    return buf.getvalue()


def application(environ, start_response):
    method = environ["REQUEST_METHOD"]
    try:
        result = fetch(environ["PATH_INFO"]) if method in ("GET", "HEAD") else None
        status = "200 OK" if result is not None else "404 Not Found"
    except (OSError, sqlite3.Error):
        status, result = "503 Service Unavailable", None
    mime = "image/png" if isinstance(result, bytes) else "application/json"
    body = (
        result
        if isinstance(result, bytes)
        else json.dumps(result or {"ok": False}).encode()
    )
    start_response(
        status,
        [
            ("Content-Type", mime),
            ("Content-Length", str(len(body))),
            ("Cache-Control", "private, no-store"),
        ],
    )
    return [] if method == "HEAD" else [body]
