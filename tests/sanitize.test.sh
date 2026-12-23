#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
expect_fail() { local label=$1; shift; if "$@" >/dev/null 2>&1; then fail "$label"; fi; }

STUB="$tmp/gitleaks"
cat > "$STUB" <<'EOF'
#!/usr/bin/env bash
exit "${STUB_RC:-0}"
EOF
chmod +x "$STUB"
CHECK="$ROOT/tools/check-sanitized.sh"
CONFIG="$ROOT/hooks/gitleaks.toml"

run_check() {
  local dir=$1
  env GITLEAKS_BIN="$STUB" GITLEAKS_CONFIG="$CONFIG" \
    HARNESS_BANNED_TERMS="${BANNED:-}" STUB_RC="${STUB_RC:-0}" \
    bash "$CHECK" "$dir"
}

clean="$tmp/clean"
mkdir -p "$clean"
{
  printf 'Clean fixture.\n'
  printf 'Contact: %s@%s\n' user example.com
} > "$clean/README.md"
run_check "$clean" >/dev/null || fail "clean fixture should pass"

bad_home="$tmp/homepath"
mkdir -p "$bad_home"
printf 'path=/%s/%s/file\n' home alice > "$bad_home/file"
expect_fail "hardcoded /home path" run_check "$bad_home"

bad_users="$tmp/userspath"
mkdir -p "$bad_users"
printf 'path=/%s/%s/file\n' Users bob > "$bad_users/file"
expect_fail "hardcoded /Users path" run_check "$bad_users"

bad_ip="$tmp/ip"
mkdir -p "$bad_ip"
printf 'host=%s.%s.%s.%s\n' 10 1 2 3 > "$bad_ip/file"
expect_fail "private IPv4" run_check "$bad_ip"

bad_cgnat="$tmp/cgnat"
mkdir -p "$bad_cgnat"
printf 'host=%s.%s.%s.%s\n' 100 64 1 2 > "$bad_cgnat/file"
expect_fail "CGNAT IPv4" run_check "$bad_cgnat"

bad_host="$tmp/host"
mkdir -p "$bad_host"
printf 'host=%s.%s.%s\n' mybox ts net > "$bad_host/file"
expect_fail "ts.net hostname" run_check "$bad_host"

bad_email="$tmp/email"
mkdir -p "$bad_email"
printf 'mail=%s@%s\n' user corp.invalid > "$bad_email/file"
expect_fail "non-example email" run_check "$bad_email"

bad_backup="$tmp/backup"
mkdir -p "$bad_backup"
printf 'data\n' > "$bad_backup/archive.bak"
expect_fail "backup filename" run_check "$bad_backup"

STUB_RC=1 expect_fail "gitleaks finding" run_check "$clean"

bad_term="$tmp/term"
mkdir -p "$bad_term"
printf 'value=%s\n' privateword > "$bad_term/file"
BANNED="privateword" expect_fail "banned term" run_check "$bad_term"

expect_fail "missing gitleaks" env GITLEAKS_BIN="$tmp/missing" GITLEAKS_CONFIG="$CONFIG" bash "$CHECK" "$clean"
expect_fail "missing gitleaks config" env GITLEAKS_BIN="$STUB" GITLEAKS_CONFIG="$tmp/missing.toml" bash "$CHECK" "$clean"

echo "all sanitize checks passed"
