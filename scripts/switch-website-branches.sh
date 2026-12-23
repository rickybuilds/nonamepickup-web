#!/usr/bin/env bash
# One-time website branch migration. Run from the separate preview checkout.
set -euo pipefail
api=/var/www/tfcbot
web=/root/noname-v3
production=5112a743b513b5421d0af438818e34b9ff6a3e40
preview=${1:?Pass the reviewed v3 commit}
stamp=$(date -u +%Y%m%dT%H%M%SZ)
stop() { echo "Stopped: $*" >&2; exit 1; }
trap 'echo "Migration stopped at line $LINENO. Check git status in both checkouts." >&2' ERR

check_checkout() (
  cd "$1"
  [[ $(git rev-parse --show-toplevel) == "$1" ]] || stop "Unexpected checkout at $1"
  case "$(git remote get-url origin)" in
    git@github.com:rickybuilds/nonamepickup-web.git|https://github.com/rickybuilds/nonamepickup-web.git) ;;
    *) stop "Unexpected origin in $1" ;;
  esac
  branch=$(git branch --show-current)
  [[ $branch == "$2" || $branch == "$3" ]] || stop "Unexpected branch $branch in $1"
  git diff --quiet HEAD -- && git diff --cached --quiet || stop "Tracked changes in $1"
  for state in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-apply rebase-merge; do
    [[ ! -e $(git rev-parse --git-path "$state") ]] || stop "Unfinished operation in $1"
  done
  git fetch --no-tags origin "refs/heads/$3:refs/remotes/origin/$3"
  [[ $(git rev-parse "origin/$3") == "$4" ]] || stop "Unexpected origin/$3 revision"
  git merge-base --is-ancestor HEAD "$4" || stop "$1 has diverged or needs more history"
  if git show-ref --quiet --verify "refs/heads/$3"; then
    git merge-base --is-ancestor "refs/heads/$3" "$4" || stop "Local $3 has separate changes"
  fi
)

migrate() (
  cd "$1"
  git tag "before-switch/$stamp/$2-current" HEAD
  if [[ $(git branch --show-current) != "$2" ]]; then
    if git show-ref --quiet --verify "refs/heads/$2"; then
      git tag "before-switch/$stamp/$2-previous" "refs/heads/$2"
    fi
    git branch -M "$2"
  fi
  # Replace obsolete single-branch fetch rules. Keep full clones tracking both branches.
  if git config --get-all remote.origin.fetch | grep -Fqx '+refs/heads/*:refs/remotes/origin/*'; then
    git remote set-branches origin main v3
  else
    git remote set-branches origin "$2"
  fi
  git branch --set-upstream-to="origin/$2" "$2"
  if [[ $2 == v3 ]]; then
    git -c merge.autoStash=false merge --no-overwrite-ignore --ff-only "$preview"
  fi
  git status -sb
)

check_checkout "$api" feature/pickup-audit-api main "$production"
check_checkout "$web" feature/v3-wrapped v3 "$preview"
[[ $(git -C "$api" rev-parse HEAD) == "$production" ]] || stop 'Production differs from the audited live commit'
# Avoid changing code used directly by the existing season services.
git -C "$web" diff --quiet HEAD "$preview" -- scripts/season-api.mjs scripts/season2026.py scripts/refresh_wrapped.py api/src/routes/wrapped.js || stop 'Review service source changes first'
curl -fsS --max-time 10 http://127.0.0.1:4000/api/queue -o /dev/null
migrate "$web" v3
migrate "$api" main
[[ $(git -C "$api" rev-parse HEAD) == "$production" ]]
curl -fsS --max-time 10 http://127.0.0.1:4000/api/queue -o /dev/null
echo "API responding. Production revision unchanged. Local rollback tags under before-switch/$stamp."
