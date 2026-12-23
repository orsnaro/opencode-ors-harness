#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
GC="$ROOT/bin/gc"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_CONFIG_GLOBAL="$tmp/gitconfig"
export GIT_CONFIG_NOSYSTEM=1
: > "$GIT_CONFIG_GLOBAL"

fail() { echo "FAIL: $*" >&2; exit 1; }

status=0
"$GC" >/dev/null 2>&1 || status=$?
[[ $status -eq 2 ]] || fail "usage exit $status"

mkdir -p "$tmp/nonrepo"
status=0
(cd "$tmp/nonrepo" && "$GC" msg) >/dev/null 2>&1 || status=$?
[[ $status -eq 2 ]] || fail "not-repo exit $status"

repo="$tmp/protected"
git init -q "$repo"
git -C "$repo" config user.email test@example.com
git -C "$repo" config user.name Test
git -C "$repo" symbolic-ref HEAD refs/heads/main
printf 'safe\n' > "$repo/safe.txt"
git -C "$repo" add safe.txt
git -C "$repo" commit -qm init
status=0
(cd "$repo" && "$GC" $'msg\n\nOpenCode-Version: 2.6.4 (TUI)') >/dev/null 2>&1 || status=$?
[[ $status -eq 3 ]] || fail "main refusal exit $status"

git -C "$repo" checkout -q -b feat
for path in .env serve.env service.json secret.key id_rsa .npmrc .git-credentials .env.local; do
  mkdir -p "$repo/$(dirname "$path")"
  printf 'x\n' > "$repo/$path"
  status=0
  (cd "$repo" && "$GC" $'msg\n\nOpenCode-Version: 2.6.4 (TUI)') >/dev/null 2>&1 || status=$?
  [[ $status -eq 4 ]] || fail "protected $path exit $status"
  [[ -z "$(git -C "$repo" diff --cached --name-only)" ]] || fail "protected $path left staged"
  rm -f "$repo/$path"
done

# Success, .env.example allowed, receipt includes branch/commit, trailer present.
rm -rf "$repo"
git init -q "$repo"
git -C "$repo" config user.email test@example.com
git -C "$repo" config user.name Test
git -C "$repo" symbolic-ref HEAD refs/heads/feat
printf 'safe\n' > "$repo/safe.txt"
printf '# example\n' > "$repo/.env.example"
out=$(cd "$repo" && "$GC" $'feat: initial\n\nOpenCode-Version: 2.6.4 (TUI)')
git -C "$repo" log -1 --format=%B | grep -Fxq 'OpenCode-Version: 2.6.4 (TUI)' || fail "trailer missing"
grep -q 'feat' <<< "$out" || fail "receipt branch missing: $out"
grep -qi 'commit\|[0-9a-f]\{7\}' <<< "$out" || fail "receipt commit missing: $out"
[[ "$(git -C "$repo" rev-parse --abbrev-ref HEAD)" == "feat" ]] || fail "branch"

echo "all gc checks passed"
