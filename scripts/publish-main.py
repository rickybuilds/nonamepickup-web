#!/usr/bin/env python3
"""Publish the main build while preserving the Basic-authenticated /v3/ review."""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

web = Path("/var/www/tfcbot")
source = Path("/root/noname-v3")
gate = Path("/etc/nginx/snippets/noname-wrapped-review.conf")
base = Path("/var/www/noname-public")
host = "nonamepickup.servehalflife.com"
marker = "\n# BEGIN NONAME PUBLIC ROOT\n"
site = "https://" + host


def run(*args, cwd=web, capture=False, **kwargs):
    result = subprocess.run(args, cwd=cwd, check=True, text=True,
                            stdout=subprocess.PIPE if capture else None, **kwargs)
    return result.stdout.strip() if capture else None


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def git(*args, cwd=web):
    return run("git", *args, cwd=cwd, capture=True)


def reload_config(content):
    with tempfile.NamedTemporaryFile(dir=gate.parent, mode="w", delete=False) as out:
        out.write(content)
    shutil.copymode(gate, out.name)
    os.replace(out.name, gate)
    run("nginx", "-t")
    run("systemctl", "reload", "nginx")
    time.sleep(2)


def check_review():
    for path in ("wrapped.html", "wrapped-data/years/community.json",
                 "wrapped-data/2026/community.json", "wrapped-data/2026/community.png"):
        headers = run("curl", "-sS", "--max-time", "15", "-D", "-", "-o", "/dev/null",
                      site + "/v3/" + path, capture=True)
        require(re.search(r"^HTTP/\S+ 401\b", headers, re.M) and
                re.search(r"^www-authenticate:\s*Basic ", headers, re.I | re.M),
                "Missing Basic authentication for " + path)


def restart():
    run("pm2", "restart", "tfcapi")
    for _ in range(40):
        if subprocess.run(["curl", "-fs", "--max-time", "2", "-o", "/dev/null",
                           "http://127.0.0.1:4000/api/health"]).returncode == 0:
            return
        time.sleep(1)
    raise RuntimeError("API health check failed")


def rollback(folder):
    old, new = (folder / "revisions").read_text().split()
    require(git("rev-parse", "HEAD") in (old, new), "Newer deployment found")
    require(gate.read_text() in [(folder / f).read_text() for f in ("before", "after", "guard") if (folder / f).exists()],
            "Nginx settings changed since staging")
    if old != git("rev-parse", "HEAD"):
        git("switch", "--detach", old)
    reload_config((folder / "before").read_text())
    restart()
    print("Restored", old, "and previous routing. Checkout may be detached.")


def publish():
    require(Path.cwd().resolve() == source and not gate.is_symlink(), "Check source and Nginx paths")
    original = gate.read_text()
    require("location = /v3/wrapped.html" in original and "location ^~ /v3/wrapped-data/" in original,
            "Expected Wrapped review snippet missing")
    require(str(gate) in run("nginx", "-T", capture=True), "Review config is not active")
    check_review()
    old = git("rev-parse", "HEAD")
    rev = git("rev-parse", "HEAD", cwd=source)
    require(git("branch", "--show-current") == "main", "Production must be on main")
    git("diff", "--quiet", "HEAD", "--", cwd=source)
    git("fetch", "--no-tags", "origin", "refs/heads/main:refs/remotes/origin/main")
    require(git("rev-parse", "origin/main") == rev, "Update build checkout to origin/main")
    git("merge-base", "--is-ancestor", old, rev)
    require(not (web / "wrapped.html").exists() and not (web / "wrapped-data").exists(),
            "Unexpected root Wrapped files")
    app = source / "apps/web"
    run("npm", "ci", "--include=dev", cwd=app)
    run("npm", "run", "build", "--", "--mode", "release", "--base=/",
        "--assetsDir=nn-assets", "--outDir=dist", cwd=app,
        env={**os.environ, "VITE_WRAPPED": "false"})
    dist = app / "dist"
    pages = sorted(p.stem for p in dist.glob("*.html"))
    require(len(pages) == 30 and "index" in pages and "wrapped" not in pages and
            all(re.fullmatch(r"[a-z0-9-]+", p) for p in pages), "Unexpected public pages")
    require(not base.is_symlink(), "Invalid release directory")
    base.mkdir(mode=0o755, exist_ok=True)
    assets = base / "nn-assets"
    assets.mkdir(mode=0o755, exist_ok=True)
    release = base / (rev[:12] + "-" + str(time.time_ns()))
    release.mkdir(mode=0o755)
    for path in (dist / "nn-assets").iterdir():
        require(path.is_file() and not path.is_symlink(), "Unexpected asset")
        target = assets / path.name
        if target.exists():
            require(path.read_bytes() == target.read_bytes(), "Asset collision")
        else:
            run("install", "-m", "644", path, target)
    for page in pages:
        run("install", "-m", "644", dist / (page + ".html"), release)
    # Server-level rewrites retain query strings. Only allowlisted HTML goes
    # through this internal location. Existing API, websocket and asset rules remain.
    end = "# END NONAME PUBLIC ROOT\n"
    require(marker not in original or original.endswith(end), "Unexpected custom routing after managed block")
    prefix = original.split(marker)[0]
    config = prefix + marker + f"""
if ($uri ~* ^/(apps/web|wrapped-data|api/wrapped)(/|$)) {{ return 404; }}
rewrite ^/wrapped[.]html$ https://nonamepickup.servehalflife.com/v3/wrapped.html redirect;
rewrite ^/$ /_nn_public/index.html last;
rewrite ^/({'|'.join(pages)})[.]html$ /_nn_public/$1.html last;
location ^~ /_nn_public/ {{
    internal;
    alias {release}/;
    expires -1;
}}
location ^~ /nn-assets/ {{
    root {base};
    autoindex off;
}}
""" + end
    archive = Path("/root/archive/noname")
    archive.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="noname-rollback-", dir=archive))
    (folder / "before").write_text(original)
    (folder / "after").write_text(config)
    (folder / "revisions").write_text(old + " " + rev)
    shutil.copyfile(__file__, folder / "restore.py")
    print(f"Rollback: python3 {folder}/restore.py --rollback", flush=True)
    try:
        # Block source paths and public Wrapped data before updating the live checkout.
        if marker not in original:
            guard = original + '\nif ($uri ~* ^/(apps/web|wrapped-data|api/wrapped)(/|$)) { return 404; }\n'
            (folder / "guard").write_text(guard)
            reload_config(guard)
        git("merge", "--ff-only", rev)
        for script in ("prepareV3.js", "preparePages.js"):
            run("node", "scripts/" + script, cwd=web / "api")
        restart()
        require(run("curl", "-sS", "--max-time", "8", "-o", "/dev/null", "-w", "%{http_code}",
                    "http://127.0.0.1:4000/api/wrapped/years.json", capture=True) == "404",
                "Wrapped API must remain unpublished")
        reload_config(config)
        check_review()
        for path, expected in [("/wrapped.html", "302"), ("/wrapped-data/2026/community.json", "404"),
                               ("/api/wrapped/years.json", "404")]:
            require(run("curl", "-sS", "--max-time", "12", "-o", "/dev/null", "-w", "%{http_code}",
                        site + path, capture=True) == expected, "Unexpected access for " + path)
        for path in ["/", "/player.html?id=1", "/matches.html", "/map.html"]:
            html = run("curl", "-fsS", "--max-time", "15", site + path, capture=True)
            asset = re.search(r'src="(/nn-assets/[^"]+\.js)"', html)
            require(asset and (base / asset[1][1:]).is_file(), "Missing V3 build on " + path)
            run("curl", "-fsS", "--max-time", "15", "-o", "/dev/null", site + asset[1])
    except BaseException:
        rollback(folder)
        raise
    print("V3 is live at", site, "with password-protected Wrapped.")


if __name__ == "__main__":
    require(os.geteuid() == 0, "Run as the server owner")
    git("diff", "--quiet", "HEAD", "--")
    if sys.argv[1:] == ["--rollback"]:
        rollback(Path(__file__).resolve().parent)
    elif not sys.argv[1:]:
        publish()
    else:
        sys.exit("Unexpected arguments")
