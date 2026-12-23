#!/usr/bin/env bash
set -euo pipefail
cd /root/noname-v3
[[ $EUID == 0 ]] || { echo "Run as root"; exit 1; }
exec 9>/run/noname-update.lock
flock -n 9 || { echo "Another update is running"; exit 1; }
git diff --quiet HEAD -- || { echo "Build checkout has local changes"; exit 1; }
git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
git merge --ff-only origin/main
exec python3 scripts/publish-main.py
