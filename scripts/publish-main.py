#!/usr/bin/env python3
"""Publish the main build while preserving the current Wrapped release state."""
import fcntl
import hashlib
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


current = base / "current"


def activate(release):
    require(release.parent == base and release.is_dir() and not release.is_symlink(),
            "Invalid release target")
    link = base / (".next-" + str(time.time_ns()))
    link.symlink_to(release)
    os.replace(link, current)


def rollback(folder):
    old, new = (folder / "revisions").read_text().split()
    require(git("rev-parse", "HEAD") in (old, new), "Newer deployment found")
    require(gate.read_text() in [(folder / f).read_text() for f in ("before", "after", "guard") if (folder / f).exists()],
            "Nginx settings changed since staging")
    if old != git("rev-parse", "HEAD"):
        git("switch", "--detach", old)
    previous = folder / "previous"
    if previous.exists():
        activate(Path(previous.read_text()))
    before = (folder / "before").read_text()
    if gate.read_text() != before:
        reload_config(before)
    if (folder / "api-deps").exists():
        run("npm", "ci", "--include=dev", cwd=web / "api")
    if not (folder / "skip-restart").exists():
        restart()
    print("Restored", old, "and previous routing. Checkout may be detached.")


def build_variant(app, env, release, wrapped):
    directory = "nn2026" if wrapped else "nn-assets"
    target_dir = release / "with-wrapped" if wrapped else release
    target_dir.mkdir(mode=0o755, exist_ok=True)
    # Vite clears dist on each build. Install each variant before the next build.
    run("npm", "run", "build", "--", "--mode", "release", "--base=/",
        "--assetsDir=" + directory, "--outDir=dist", cwd=app,
        env={**env, "VITE_WRAPPED": "true" if wrapped else "false"})
    dist = app / "dist"
    assets = base / directory
    assets.mkdir(mode=0o755, exist_ok=True)
    files = sorted((dist / directory).iterdir())
    if wrapped:
        require(sum(p.suffix == ".mp3" for p in files) == 2, "Missing Wrapped music")
        (target_dir / "assets.list").write_text("".join(p.name + "\n" for p in files))
    for path in files:
        require(path.is_file() and not path.is_symlink(), "Unexpected asset")
        target = assets / path.name
        if target.exists():
            require(path.read_bytes() == target.read_bytes(), "Asset collision")
        else:
            run("install", "-m", "644", path, target)
    for html in dist.glob("*.html"):
        run("install", "-m", "644", html, target_dir)


def publish():
    require(Path.cwd().resolve() == source and not gate.is_symlink(), "Check source and Nginx paths")
    original = gate.read_text()
    require("location = /v3/wrapped.html" in original and "location ^~ /v3/wrapped-data/" in original,
            "Expected Wrapped review snippet missing")
    require(str(gate) in run("nginx", "-T", capture=True), "Review config is not active")
    state = Path("/srv/noname-2026/private")
    active = (state / "active").exists()
    if active:
        require(original == (state / "public.conf").read_text() and
                f"alias {current}/with-wrapped/;" in original, "Unexpected public Wrapped routing")
    else:
        require("/run/noname-season/api.sock" not in original, "Incomplete Wrapped transition")
    old = git("rev-parse", "HEAD")
    rev = git("rev-parse", "HEAD", cwd=source)
    branch = git("branch", "--show-current")
    require(branch in ("main", ""), "Production must be on main or detached after rollback")
    git("diff", "--quiet", "HEAD", "--", cwd=source)
    # After rollback, production may not have the build checkout's new commit yet.
    git("fetch", "--no-tags", "origin", "refs/heads/main:refs/remotes/origin/main")
    require(git("rev-parse", "origin/main") == rev, "Update build checkout to origin/main")
    if not branch:
        git("merge-base", "--is-ancestor", old, "main")
        git("merge-base", "--is-ancestor", "main", rev)
    git("merge-base", "--is-ancestor", old, rev)
    require(not (web / "wrapped.html").exists() and not (web / "wrapped-data").exists(),
            "Unexpected root Wrapped files")
    require(not base.is_symlink(), "Invalid release directory")
    base.mkdir(mode=0o755, exist_ok=True)
    changed = git("diff", "--name-only", "--no-renames", old, rev).splitlines()
    routed = active or f"alias {current}/;" in original
    if routed:
        require(current.is_symlink() and current.resolve().parent == base and current.is_dir(),
                "Invalid live release")
    paired = routed and (current / "with-wrapped/wrapped.html").is_file()
    if paired and old == rev:
        print("Already deployed", rev[:12])
        return
    if not active:
        check_review()
    frontend = not paired or any(
        path.startswith(("apps/web/", "assets/")) or path.endswith(".html")
        for path in changed)
    api_deps = any(path in ("api/package.json", "api/package-lock.json", "api/.npmrc")
                   for path in changed)
    backend = any(path.startswith("api/") for path in changed)
    print(f"Deploying {rev[:12]}: frontend build={frontend}, API restart={backend}", flush=True)
    if frontend:
        app = source / "apps/web"
        build_env = os.environ.copy()
        node_bin = Path("/root/noname-build-node24/node_modules/node/bin")
        if (node_bin / "node").is_file():
            build_env["PATH"] = str(node_bin) + os.pathsep + os.environ["PATH"]
        stamp = app / "node_modules/.noname-install"
        digest = hashlib.sha256()
        for name in ("package.json", "package-lock.json", ".npmrc"):
            if (app / name).exists():
                digest.update((app / name).read_bytes())
        digest.update(run("node", "-p", "process.versions.modules", env=build_env, capture=True).encode())
        if not stamp.exists() or stamp.read_text() != digest.hexdigest() or not (app / "node_modules/.bin/vite").exists():
            run("npm", "ci", "--include=dev", cwd=app, env=build_env)
            stamp.write_text(digest.hexdigest())
        dist = base / (rev[:12] + "-" + str(time.time_ns()))
        build_variant(app, build_env, dist, False)
        build_variant(app, build_env, dist, True)
    else:
        dist = current
    pages = sorted(p.stem for p in dist.glob("*.html"))
    require(len(pages) == 30 and "index" in pages and "wrapped" not in pages and
            all(re.fullmatch(r"[a-z0-9-]+", p) for p in pages), "Unexpected public pages")
    require({p.stem for p in (dist / "with-wrapped").glob("*.html")} == set(pages) | {"wrapped"},
            "Wrapped variant does not match main")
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
    alias {current}/;
    expires -1;
}}
location ^~ /nn-assets/ {{
    root {base};
    autoindex off;
}}
""" + end
    if active:
        # Activation owns the include until rollback. Both variants follow current.
        require(config == (state / "review.conf").read_text(),
                "Routing changed since launch. Migrate both Wrapped configurations together.")
        config = original
    archive = Path("/root/archive/noname")
    archive.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="noname-rollback-", dir=archive))
    (folder / "before").write_text(original)
    (folder / "after").write_text(config)
    (folder / "revisions").write_text(old + " " + rev)
    if routed and frontend:
        (folder / "previous").write_text(str(current.resolve()))
    if not backend:
        (folder / "skip-restart").touch()
    if api_deps:
        (folder / "api-deps").touch()
    shutil.copyfile(__file__, folder / "restore.py")
    print(f"Rollback: python3 {folder}/restore.py --rollback", flush=True)
    try:
        # Block source paths and public Wrapped data before updating the live checkout.
        if marker not in original:
            guard = original + '\nif ($uri ~* ^/(apps/web|wrapped-data|api/wrapped)(/|$)) { return 404; }\n'
            (folder / "guard").write_text(guard)
            reload_config(guard)
        if not branch:
            git("switch", "main")
        git("merge", "--ff-only", rev)
        if api_deps:
            run("npm", "ci", "--include=dev", cwd=web / "api")
        if backend:
            for script in ("prepareV3.js", "preparePages.js"):
                run("node", "scripts/" + script, cwd=web / "api")
            restart()
        if frontend:
            activate(dist)
        require(run("curl", "-sS", "--max-time", "8", "-o", "/dev/null", "-w", "%{http_code}",
                    "http://127.0.0.1:4000/api/wrapped/years.json", capture=True) == "404",
                "Wrapped API must remain unpublished")
        if config != original:
            reload_config(config)
        if not active:
            check_review()
        for path, expected in [("/wrapped.html", "200" if active else "302"),
                               ("/wrapped-data/2026/community.json", "404"),
                               ("/api/wrapped/years.json", "200" if active else "404")]:
            require(run("curl", "-sS", "--max-time", "12", "-o", "/dev/null", "-w", "%{http_code}",
                        site + path, capture=True) == expected, "Unexpected access for " + path)
        variant = current / "with-wrapped" if active else current
        directory = "nn2026" if active else "nn-assets"
        paths = ["/", "/player.html?id=1", "/matches.html", "/match.html", "/map.html"]
        if active:
            paths.append("/wrapped.html")
        for path in paths:
            html = run("curl", "-fsS", "--max-time", "15", site + path, capture=True)
            asset = re.search(rf'src="(/{directory}/[^"]+\.js)"', html)
            page = path.split("?")[0].lstrip("/") or "index.html"
            require(asset and (base / asset[1][1:]).is_file() and
                    asset[1] in (variant / page).read_text(), "Unexpected live build on " + path)
            run("curl", "-fsS", "--max-time", "15", "-o", "/dev/null", site + asset[1])
    except BaseException:
        rollback(folder)
        raise
    print("Main is live at", site, "with public Wrapped." if active else "with password-protected Wrapped.")


if __name__ == "__main__":
    require(os.geteuid() == 0, "Run as the server owner")
    lock = Path("/run/noname-website.lock").open("w")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    git("diff", "--quiet", "HEAD", "--")
    if sys.argv[1:] == ["--rollback"]:
        rollback(Path(__file__).resolve().parent)
    elif not sys.argv[1:]:
        publish()
    else:
        sys.exit("Unexpected arguments")
