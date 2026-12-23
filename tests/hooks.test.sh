#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_CONFIG_GLOBAL="$tmp/gitconfig"
export GIT_CONFIG_NOSYSTEM=1
: > "$GIT_CONFIG_GLOBAL"

fail() { echo "FAIL: $*" >&2; exit 1; }
expect_fail() { local label=$1; shift; if "$@" >/dev/null 2>&1; then fail "$label"; fi; }

STUB="$tmp/gitleaks"
cat > "$STUB" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$GITLEAKS_LOG"
report=""
prev=""
for arg in "$@"; do
  if [[ "$prev" == "--report-path" ]]; then report="$arg"; fi
  prev="$arg"
done
if [[ -n "$report" ]]; then printf '[]\n' > "$report"; fi
sub="${1:-}"
if [[ "${GITLEAKS_STUB_CONSUME_STDIN:-0}" == "1" ]]; then cat >/dev/null; fi
case "$sub" in
  dir) exit "${GITLEAKS_DIR_RC:-0}" ;;
  git) exit "${GITLEAKS_GIT_RC:-0}" ;;
  *) exit 0 ;;
esac
EOF
chmod +x "$STUB"
export GITLEAKS_LOG="$tmp/gitleaks.log"
export GITLEAKS_BIN="$STUB"
export GITLEAKS_CONFIG="$ROOT/hooks/gitleaks.toml"
export XDG_CONFIG_HOME="$tmp/xdg-config"
mkdir -p "$XDG_CONFIG_HOME/opencode"

new_repo() {
  local dir=$1
  mkdir -p "$dir"
  git -C "$dir" init -q
  git -C "$dir" config user.email test@example.com
  git -C "$dir" config user.name Test
  printf 'hello\n' > "$dir/a.txt"
  git -C "$dir" add a.txt
  git -C "$dir" commit -qm init
}

# pre-commit: missing binary/config block; pass; findings block; warning failure ignored.
repo="$tmp/repo"
new_repo "$repo"
rm -f "$GITLEAKS_LOG"
expect_fail "pre-commit missing binary" env GITLEAKS_BIN="$tmp/missing" bash -c "cd '$repo' && bash '$ROOT/hooks/pre-commit'"
expect_fail "pre-commit missing config" env GITLEAKS_CONFIG="$tmp/missing.toml" bash -c "cd '$repo' && bash '$ROOT/hooks/pre-commit'"

rm -f "$GITLEAKS_LOG"
(cd "$repo" && GITLEAKS_DIR_RC=1 GITLEAKS_GIT_RC=0 bash "$ROOT/hooks/pre-commit")
grep -q '^dir ' "$GITLEAKS_LOG" || fail "pre-commit warning scan"
grep -q '^git ' "$GITLEAKS_LOG" || fail "pre-commit staged scan"

rm -f "$GITLEAKS_LOG"
expect_fail "pre-commit findings" env GITLEAKS_GIT_RC=1 bash -c "cd '$repo' && bash '$ROOT/hooks/pre-commit'"

touch "$repo/.gitleaksignore"
expect_fail "pre-commit .gitleaksignore" bash -c "cd '$repo' && bash '$ROOT/hooks/pre-commit'"
rm -f "$repo/.gitleaksignore"

# pre-push: pass, findings, invalid OID, protect main, shallow, stdin preservation.
sha=$(git -C "$repo" rev-parse HEAD)
zero=0000000000000000000000000000000000000000
rm -f "$GITLEAKS_LOG"
printf 'refs/heads/feat %s refs/heads/feat %s\n' "$sha" "$zero" | (
  cd "$repo" && bash "$ROOT/hooks/pre-push"
)
grep -q '^git ' "$GITLEAKS_LOG" || fail "pre-push history scan"

rm -f "$GITLEAKS_LOG"
expect_fail "pre-push findings" bash -c "cd '$repo' && printf 'refs/heads/feat %s refs/heads/feat %s\n' '$sha' '$zero' | GITLEAKS_GIT_RC=1 bash '$ROOT/hooks/pre-push'"

rm -f "$GITLEAKS_LOG"
expect_fail "pre-push invalid oid" bash -c "cd '$repo' && printf 'refs/heads/feat notasha refs/heads/feat %s\n' '$zero' | bash '$ROOT/hooks/pre-push'"
if grep -q '^git ' "$GITLEAKS_LOG"; then fail "pre-push scanned after invalid oid"; fi

git -C "$repo" config hooks.protectMain true
expect_fail "pre-push main" bash -c "cd '$repo' && printf 'refs/heads/main %s refs/heads/main %s\n' '$sha' '$zero' | bash '$ROOT/hooks/pre-push'"
git -C "$repo" config --unset hooks.protectMain

rm -f "$GITLEAKS_LOG"
printf 'refs/heads/feat %s refs/heads/feat %s\n' "$sha" "$zero" | (
  cd "$repo" && GITLEAKS_STUB_CONSUME_STDIN=1 bash "$ROOT/hooks/pre-push"
)
grep -q '^git ' "$GITLEAKS_LOG" || fail "pre-push warning scan consumed stdin"

clone="$tmp/shallow"
git clone -q --depth 1 "file://$repo" "$clone"
git -C "$clone" config user.email test@example.com
git -C "$clone" config user.name Test
shallow_sha=$(git -C "$clone" rev-parse HEAD)
expect_fail "pre-push shallow" bash -c "cd '$clone' && printf 'refs/heads/feat %s refs/heads/feat %s\n' '$shallow_sha' '$zero' | bash '$ROOT/hooks/pre-push'"

# commit-msg: exact non-comment trailer required.
msg="$tmp/msg.txt"
printf 'subject\n\nbody\n' > "$msg"
expect_fail "commit-msg missing trailer" bash "$ROOT/hooks/commit-msg" "$msg"
printf 'subject\n\nOpenCode-Version: 2.6.4 (TUI)\n' > "$msg"
bash "$ROOT/hooks/commit-msg" "$msg" || fail "commit-msg accepts exact trailer"
printf 'subject\n\n# OpenCode-Version: 2.6.4 (TUI)\n' > "$msg"
expect_fail "commit-msg commented trailer" bash "$ROOT/hooks/commit-msg" "$msg"
expect_fail "commit-msg missing file" bash "$ROOT/hooks/commit-msg" "$tmp/nope"

# manual-scan: inside repo scans staged; outside repo only warning scan.
rm -f "$GITLEAKS_LOG"
(cd "$repo" && GITLEAKS_GIT_RC=0 bash "$ROOT/hooks/manual-scan.sh")
grep -q '^git ' "$GITLEAKS_LOG" || fail "manual-scan inside repo"
expect_fail "manual-scan findings" env GITLEAKS_GIT_RC=1 bash -c "cd '$repo' && bash '$ROOT/hooks/manual-scan.sh'"
expect_fail "manual-scan missing binary" env GITLEAKS_BIN="$tmp/missing" bash -c "cd '$repo' && bash '$ROOT/hooks/manual-scan.sh'"

mkdir -p "$tmp/outside"
rm -f "$GITLEAKS_LOG"
(cd "$tmp/outside" && GITLEAKS_DIR_RC=1 bash "$ROOT/hooks/manual-scan.sh") || fail "manual-scan outside repo should pass warning-only"
grep -q '^dir ' "$GITLEAKS_LOG" || fail "manual-scan outside warning scan"

# Audit helpers: state dirs/perms and resumable run with stub.
audit_root="$tmp/audit-root"
new_repo "$audit_root/repo"
export XDG_STATE_HOME="$tmp/state"
export HARNESS_AUDIT_ROOT="$audit_root"
list=$(bash "$ROOT/hooks/generate-audit-list.sh")
audit_dir="$XDG_STATE_HOME/opencode-ors-harness/audit"
[[ "$list" == "$audit_dir/audit-list.txt" ]] || fail "generate audit list path: $list"
grep -q $'^git\t' "$list" || fail "generate audit list contains repo"
grep -q "$audit_root/repo" "$list" || fail "generate audit list root"
[[ $(stat -c '%a' "$audit_dir") == 700 ]] || fail "audit dir mode"
[[ $(stat -c '%a' "$list") == 600 ]] || fail "audit list mode"
rm -f "$GITLEAKS_LOG"
bash "$ROOT/hooks/run-audit.sh" >/dev/null
[[ -f "$audit_dir/reports/audit-summary.txt" ]] || fail "audit summary"
grep -q '^git ' "$GITLEAKS_LOG" || fail "run-audit scanned repo"
out2=$(bash "$ROOT/hooks/run-audit.sh")
grep -q 'already done' <<< "$out2" || fail "run-audit resumable"

echo "all hook checks passed"
