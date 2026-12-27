#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
CHECKER="$SCRIPT_DIR/../tools/check-version-trailer.sh"
TRAILER="OpenCode-Version: 2.6.4 (TUI)"

PASS=0
FAIL=0

pass() {
  PASS=$((PASS + 1))
  printf 'ok - %s\n' "$1"
}

fail() {
  FAIL=$((FAIL + 1))
  printf 'not ok - %s\n' "$1" >&2
  if [[ -n "${OUTPUT:-}" ]]; then
    printf '  checker output: %s\n' "$OUTPUT" >&2
  fi
}

TMP_ROOT="$(mktemp -d)"
trap 'rm -rf -- "$TMP_ROOT"' EXIT
export GIT_CONFIG_GLOBAL="$TMP_ROOT/gitconfig" GIT_CONFIG_NOSYSTEM=1

make_repo() {
  local repo="$1"
  mkdir -p "$repo/docs"
  git -C "$repo" init -q
  git -C "$repo" config user.name "Test User"
  git -C "$repo" config user.email "test@example.com"
  git -C "$repo" config commit.gpgsign false
}

write_version_doc() {
  local repo="$1"
  printf '# OpenCode Version\n\n%s\n' "$TRAILER" > "$repo/docs/opencode-version.md"
}

commit_message() {
  local repo="$1" message="$2"
  git -C "$repo" add -A
  git -C "$repo" commit -q --no-verify -m "$message"
}

run_checker() {
  local repo="$1"
  STATUS=0
  OUTPUT="$(bash "$CHECKER" "$repo" 2>&1)" || STATUS=$?
}

# Missing trailer exits 1 and names the offending commit.
repo="$TMP_ROOT/missing-trailer"
make_repo "$repo"
write_version_doc "$repo"
commit_message "$repo" "feat: missing trailer"
sha="$(git -C "$repo" rev-parse HEAD)"
run_checker "$repo"
if [[ $STATUS -eq 1 && "$OUTPUT" == *"$sha"* ]]; then
  pass "missing trailer exits 1 and names the commit"
else
  fail "missing trailer exits 1 and names the commit (status $STATUS)"
fi

# Exact trailer exits 0.
repo="$TMP_ROOT/with-trailer"
make_repo "$repo"
write_version_doc "$repo"
commit_message "$repo" "$(printf 'feat: with trailer\n\n%s' "$TRAILER")"
run_checker "$repo"
if [[ $STATUS -eq 0 ]]; then
  pass "exact trailer exits 0"
else
  fail "exact trailer exits 0 (status $STATUS)"
fi

# Version line in the body (not a trailer block) exits 1.
repo="$TMP_ROOT/body-trailer"
make_repo "$repo"
write_version_doc "$repo"
commit_message "$repo" "$(printf 'feat: body trailer\n\n%s\n\nNot a trailer block.' "$TRAILER")"
run_checker "$repo"
if [[ $STATUS -eq 1 ]]; then
  pass "body-only version line exits 1"
else
  fail "body-only version line exits 1 (status $STATUS)"
fi

# Trailer with non-canonical whitespace exits 1 (no normalization).
repo="$TMP_ROOT/padded-trailer"
make_repo "$repo"
write_version_doc "$repo"
commit_message "$repo" "feat: padded trailer

OpenCode-Version:  2.6.4 (TUI)"
run_checker "$repo"
if [[ $STATUS -eq 1 ]]; then
  pass "trailer with extra whitespace exits 1"
else
  fail "trailer with extra whitespace exits 1 (status $STATUS)"
fi

# Missing version doc exits 1.
repo="$TMP_ROOT/missing-doc"
make_repo "$repo"
printf 'placeholder\n' > "$repo/README.md"
commit_message "$repo" "$(printf 'feat: with trailer\n\n%s' "$TRAILER")"
run_checker "$repo"
if [[ $STATUS -eq 1 && "$OUTPUT" == *"opencode-version.md"* ]]; then
  pass "missing version doc exits 1"
else
  fail "missing version doc exits 1 (status $STATUS)"
fi

# Version doc without 2.6.4/TUI exits 1.
repo="$TMP_ROOT/stale-doc"
make_repo "$repo"
printf '# OpenCode Version\n\n2.5.5 CLI\n' > "$repo/docs/opencode-version.md"
commit_message "$repo" "$(printf 'feat: with trailer\n\n%s' "$TRAILER")"
run_checker "$repo"
if [[ $STATUS -eq 1 ]]; then
  pass "version doc without 2.6.4/TUI exits 1"
else
  fail "version doc without 2.6.4/TUI exits 1 (status $STATUS)"
fi

# Trailer hidden in a comment line does not satisfy the rule.
repo="$TMP_ROOT/comment-trailer"
make_repo "$repo"
write_version_doc "$repo"
commit_message "$repo" "$(printf 'feat: comment trailer\n\n# %s' "$TRAILER")"
run_checker "$repo"
if [[ $STATUS -eq 1 ]]; then
  pass "commented trailer line exits 1"
else
  fail "commented trailer line exits 1 (status $STATUS)"
fi

# Repo with no commits exits 1.
repo="$TMP_ROOT/no-commits"
make_repo "$repo"
run_checker "$repo"
if [[ $STATUS -eq 1 && "$OUTPUT" == *"no commits"* ]]; then
  pass "no commits exits 1"
else
  fail "no commits exits 1 (status $STATUS)"
fi

if [[ $FAIL -gt 0 ]]; then
  printf '%d passed, %d failed\n' "$PASS" "$FAIL" >&2
  exit 1
fi
printf 'all %d checks passed\n' "$PASS"
