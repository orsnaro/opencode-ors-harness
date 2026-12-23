#!/usr/bin/env bash
set -euo pipefail

TRAILER="OpenCode-Version: 2.6.4 (TUI)"

if [[ $# -gt 1 ]]; then
  printf 'usage: %s [repo-root]\n' "$0" >&2
  exit 2
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="${1:-$(dirname -- "$SCRIPT_DIR")}"

if ! git -C "$REPO_ROOT" rev-parse --git-dir >/dev/null 2>&1; then
  printf 'error: not a git repository: %s\n' "$REPO_ROOT" >&2
  exit 1
fi

failures=0

report() {
  printf '%s\n' "$1" >&2
  failures=$((failures + 1))
}

commits="$(git -C "$REPO_ROOT" rev-list --all)"
if [[ -z "$commits" ]]; then
  printf 'error: no commits in %s\n' "$REPO_ROOT" >&2
  exit 1
fi

while IFS= read -r sha; do
  [[ -z "$sha" ]] && continue
  message="$(git -C "$REPO_ROOT" show -s --format=%B "$sha")"
  if ! grep -v '^#' <<< "$message" | grep -Fxq -- "$TRAILER"; then
    report "missing trailer in commit $sha"
  fi
done <<< "$commits"

VERSION_DOC="$REPO_ROOT/docs/opencode-version.md"
if [[ ! -f "$VERSION_DOC" ]]; then
  report "missing version doc: docs/opencode-version.md"
elif ! grep -q '2\.6\.4' "$VERSION_DOC" || ! grep -q 'TUI' "$VERSION_DOC"; then
  report "version doc does not record OpenCode 2.6.4 (TUI)"
fi

if [[ $failures -gt 0 ]]; then
  exit 1
fi
printf 'version trailer check passed\n'
