#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

MARKER='HARMLESS_MARKER_7QK9'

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
  shift
  env GITLEAKS_BIN="$STUB" GITLEAKS_CONFIG="$CONFIG" \
    HARNESS_BANNED_TERMS="${BANNED:-}" STUB_RC="${STUB_RC:-0}" "$@" \
    bash "$CHECK" "$dir"
}

expect_private_fail() {
  local label=$1 dir=$2
  shift 2
  local output status=0
  output=$(run_check "$dir" "$@" 2>&1) || status=$?
  [[ $status -ne 0 ]] || fail "$label: expected nonzero status"
  [[ "$output" != *"$MARKER"* ]] || fail "$label: leaked matching content"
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
printf 'path=/%s/%s/file %s\n' home alice "$MARKER" > "$bad_home/file"
expect_private_fail "hardcoded /home path" "$bad_home"

bad_users="$tmp/userspath"
mkdir -p "$bad_users"
printf 'path=/%s/%s/file %s\n' Users bob "$MARKER" > "$bad_users/file"
expect_private_fail "hardcoded /Users path" "$bad_users"

bad_ip="$tmp/ip"
mkdir -p "$bad_ip"
printf 'host=%s.%s.%s.%s %s\n' 10 1 2 3 "$MARKER" > "$bad_ip/file"
expect_private_fail "private IPv4" "$bad_ip"

bad_cgnat="$tmp/cgnat"
mkdir -p "$bad_cgnat"
printf 'host=%s.%s.%s.%s %s\n' 100 64 1 2 "$MARKER" > "$bad_cgnat/file"
expect_private_fail "CGNAT IPv4" "$bad_cgnat"

bad_host="$tmp/host"
mkdir -p "$bad_host"
printf 'host=%s.%s.%s %s\n' mybox ts net "$MARKER" > "$bad_host/file"
expect_private_fail "ts.net hostname" "$bad_host"

bad_email="$tmp/email"
mkdir -p "$bad_email"
printf 'mail=%s_%s@%s\n' user "$MARKER" corp.invalid > "$bad_email/file"
expect_private_fail "non-example email" "$bad_email"

bad_backup="$tmp/backup"
mkdir -p "$bad_backup"
printf 'data\n' > "$bad_backup/archive.bak"
expect_fail "backup filename" run_check "$bad_backup"

STUB_RC=1 expect_fail "gitleaks finding" run_check "$clean"

banned_term="privateword_$MARKER"
bad_term="$tmp/term"
mkdir -p "$bad_term"
printf 'value=%s\n' "$banned_term" > "$bad_term/file"
BANNED="$banned_term" expect_private_fail "banned term" "$bad_term"

term_link="$tmp/term-link"
ln -s "$bad_term" "$term_link"
BANNED="$banned_term" expect_private_fail "banned term via symlinked root" "$term_link"

interior_link_root="$tmp/interior-link-root"
mkdir -p "$interior_link_root"
printf 'Clean fixture.\n' > "$interior_link_root/README.md"
ln -s "$bad_term/file" "$interior_link_root/escape"
BANNED="$banned_term" run_check "$interior_link_root" >/dev/null ||
  fail "interior symlink should not be followed"

expect_fail "missing gitleaks" env GITLEAKS_BIN="$tmp/missing" GITLEAKS_CONFIG="$CONFIG" bash "$CHECK" "$clean"
expect_fail "missing gitleaks config" env GITLEAKS_BIN="$STUB" GITLEAKS_CONFIG="$tmp/missing.toml" bash "$CHECK" "$clean"

fake_find="$tmp/fake-find"
mkdir -p "$fake_find"
printf '#!/usr/bin/env bash\nexit 1\n' > "$fake_find/find"
chmod +x "$fake_find/find"
bad_discovery="$tmp/discovery"
mkdir -p "$bad_discovery"
printf 'path=/%s/%s/file %s\n' home alice "$MARKER" > "$bad_discovery/file"
expect_private_fail "failed discovery" "$bad_discovery" PATH="$fake_find:$PATH"

real_find="$(command -v find)"
break_lists="$tmp/break-lists"
cat > "$break_lists" <<EOF
find() {
  command "$real_find" "\$@"
  local rc=\$?
  if [[ "\${BREAK_LIST:-}" == backups && ! -e "\$scan_tmp/files" ]]; then
    rm -f -- "\$scan_tmp/backups"
    ln -s /nonexistent "\$scan_tmp/backups"
  fi
  if [[ "\${BREAK_LIST:-}" == files && ( -e "\$scan_tmp/files" || -L "\$scan_tmp/files" ) ]]; then
    rm -f -- "\$scan_tmp/files"
    ln -s /nonexistent "\$scan_tmp/files"
  fi
  return \$rc
}
EOF
unreadable="$tmp/unreadable-lists"
mkdir -p "$unreadable"
printf 'Clean %s\n' "$MARKER" > "$unreadable/README.md"
printf 'data\n' > "$unreadable/${MARKER}.bak"
expect_private_fail "unreadable backup list" "$unreadable" \
  BASH_ENV="$break_lists" BREAK_LIST=backups

unreadable_files="$tmp/unreadable-files"
mkdir -p "$unreadable_files"
printf 'value=privateword_%s\n' "$MARKER" > "$unreadable_files/file"
BANNED="privateword_$MARKER" expect_private_fail "unreadable file list" "$unreadable_files" \
  BASH_ENV="$break_lists" BREAK_LIST=files

no_mapfile="$tmp/no-mapfile"
printf 'enable -n mapfile 2>/dev/null || true\n' > "$no_mapfile"
bad_mapfile="$tmp/nomapfile"
mkdir -p "$bad_mapfile"
printf 'path=/%s/%s/file %s\n' home alice "$MARKER" > "$bad_mapfile/file"
expect_private_fail "mapfile unavailable" "$bad_mapfile" BASH_ENV="$no_mapfile"

real_grep="$(command -v grep)"
fake_grep="$tmp/fake-grep"
mkdir -p "$fake_grep"
cat > "$fake_grep/grep" <<'EOF'
#!/usr/bin/env bash
if [[ ${1:-} == -Iq && ${FAKE_GREP_MODE:-} == probe ]]; then
  printf '1:%s\n' "$MARKER"
  exit 2
fi
if [[ ${1:-} == -Iq ]]; then
  exec "$REAL_GREP" "$@"
fi
printf '1:%s\n' "$MARKER"
exit 2
EOF
chmod +x "$fake_grep/grep"
bad_grep="$tmp/grepfail"
mkdir -p "$bad_grep"
printf 'path=/%s/%s/file %s\n' home alice "$MARKER" > "$bad_grep/file"
expect_private_fail "grep probe failure" "$bad_grep" \
  PATH="$fake_grep:$PATH" MARKER="$MARKER" REAL_GREP="$real_grep" FAKE_GREP_MODE=probe
expect_private_fail "grep scan failure" "$bad_grep" \
  PATH="$fake_grep:$PATH" MARKER="$MARKER" REAL_GREP="$real_grep" FAKE_GREP_MODE=scan

bad_utf8_term="$tmp/utf8-term"
mkdir -p "$bad_utf8_term"
printf 'hiddenword_%s\377\n' "$MARKER" > "$bad_utf8_term/file"
BANNED=hiddenword expect_private_fail "invalid UTF-8 banned term" "$bad_utf8_term" LC_ALL=C.UTF-8

bad_utf8_email="$tmp/utf8-email"
mkdir -p "$bad_utf8_email"
printf 'mail=%s_%s@%s\377\n' user "$MARKER" corp.invalid > "$bad_utf8_email/file"
expect_private_fail "invalid UTF-8 email" "$bad_utf8_email" LC_ALL=C.UTF-8

bad_utf8_home="$tmp/utf8-home"
mkdir -p "$bad_utf8_home"
printf 'path=/%s/%s/file %s\n' home '用户' "$MARKER" > "$bad_utf8_home/file"
expect_private_fail "non-Latin home path under UTF-8" "$bad_utf8_home" LC_ALL=C.UTF-8

echo "all sanitize checks passed"
