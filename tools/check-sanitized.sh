#!/usr/bin/env bash
# Sanitization check for the public harness repository.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${1:-$(cd "$SCRIPT_DIR/.." && pwd)}"

if [[ ! -d "$ROOT" ]]; then
  echo "FAIL: repository root not found: $ROOT" >&2
  exit 2
fi
if ! ROOT="$(cd -- "$ROOT" && pwd -P)"; then
  echo "FAIL: repository root not readable: $ROOT" >&2
  exit 2
fi

if [[ -n "${GITLEAKS_BIN:-}" ]]; then
  :
elif command -v gitleaks >/dev/null 2>&1; then
  GITLEAKS_BIN="$(command -v gitleaks)"
else
  GITLEAKS_BIN="$HOME/.local/bin/gitleaks"
fi
GITLEAKS_CONFIG="${GITLEAKS_CONFIG:-$ROOT/hooks/gitleaks.toml}"

if [[ ! -x "$GITLEAKS_BIN" ]]; then
  echo "FAIL: gitleaks binary missing or not executable: $GITLEAKS_BIN" >&2
  exit 1
fi
if [[ ! -r "$GITLEAKS_CONFIG" ]]; then
  echo "FAIL: gitleaks config missing or unreadable: $GITLEAKS_CONFIG" >&2
  exit 1
fi

fail=0
report() {
  printf 'FAIL: %s\n' "$*" >&2
  fail=1
}

home_re='(^|[^[:alnum:]_.-])(/home/|/Users/)[[:alnum:]_.-]+'
private_re='(10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}|192\.168\.[0-9]{1,3}\.[0-9]{1,3}|172\.(1[6-9]|2[0-9]|3[01])\.[0-9]{1,3}\.[0-9]{1,3}|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3})'
tsnet_re='[[:alnum:]-]+(\.[[:alnum:]-]+)*\.ts\.net'
email_re='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
allowed_email_re='@([a-z0-9-]+\.)*example\.(com|org|net)$'

grep_scan() {
  local file=$1 rel=$2 label=$3 flags=$4 pattern=$5
  local out rc hit
  out="$(grep -a "$flags" -- "$pattern" "$file" 2>/dev/null)"
  rc=$?
  if (( rc > 1 )); then
    report "grep failed for $label in $rel"
    return
  fi
  while IFS= read -r hit; do
    [[ -n "$hit" ]] || continue
    report "$label in $rel:${hit%%:*}"
  done <<< "$out"
}

email_scan() {
  local file=$1 rel=$2 out rc hit email lower
  out="$(LC_ALL=C grep -a -noE -- "$email_re" "$file" 2>/dev/null)"
  rc=$?
  if (( rc > 1 )); then
    report "grep failed for email scan in $rel"
    return
  fi
  while IFS= read -r hit; do
    [[ -n "$hit" ]] || continue
    email="${hit#*:}"
    lower="$(printf '%s' "$email" | tr '[:upper:]' '[:lower:]')"
    if [[ ! "$lower" =~ $allowed_email_re ]]; then
      report "non-example email in $rel:${hit%%:*}"
    fi
  done <<< "$out"
}

scan_tmp="$(mktemp -d)" || {
  echo "FAIL: unable to create temporary directory" >&2
  echo "sanitized check failed" >&2
  exit 1
}
trap 'rm -rf "$scan_tmp"' EXIT

# Backup filenames are checked by path, not content.
if ! find "$ROOT" \( -name .git -o -name .superpowers -o -name node_modules \) -prune -o -name '*.bak*' -print0 > "$scan_tmp/backups" 2>/dev/null; then
  report "backup discovery failed in $ROOT"
fi
if [[ -f "$scan_tmp/backups" ]] && { exec 3<"$scan_tmp/backups"; } 2>/dev/null; then
  while IFS= read -r -d '' hit; do
    report "backup filename: ${hit#"$ROOT"/}"
  done <&3
  exec 3<&-
else
  report "backup discovery list unreadable in $ROOT"
fi

if ! find "$ROOT" \( -name .git -o -name .superpowers -o -name node_modules \) -prune -o -type f -print0 > "$scan_tmp/files" 2>/dev/null; then
  report "file discovery failed in $ROOT"
fi

if [[ -f "$scan_tmp/files" ]] && { exec 3<"$scan_tmp/files"; } 2>/dev/null; then
  while IFS= read -r -d '' file; do
    rel="${file#"$ROOT"/}"
    LC_ALL=C grep -Iq . "$file" >/dev/null 2>&1
    rc=$?
    if (( rc == 1 )); then
      continue
    fi
    if (( rc > 1 )); then
      report "read error in $rel"
      continue
    fi

    grep_scan "$file" "$rel" "home-directory path" -nE "$home_re"
    grep_scan "$file" "$rel" "private IPv4" -nE "\b${private_re}\b"
    grep_scan "$file" "$rel" "private hostname" -nE "$tsnet_re"
    email_scan "$file" "$rel"

    if [[ -n "${HARNESS_BANNED_TERMS:-}" ]]; then
      while IFS= read -r term; do
        term="${term%$'\r'}"
        [[ -z "$term" ]] && continue
        grep_scan "$file" "$rel" "banned term" -nF "$term"
      done < <(printf '%s\n' "$HARNESS_BANNED_TERMS" | tr ',' '\n')
    fi
  done <&3
  exec 3<&-
else
  report "file discovery list unreadable in $ROOT"
fi

if ! "$GITLEAKS_BIN" dir --redact --no-banner --ignore-gitleaks-allow --config "$GITLEAKS_CONFIG" "$ROOT" >/dev/null; then
  report "gitleaks findings or scan failure in $ROOT"
fi

if [[ "$fail" -ne 0 ]]; then
  echo "sanitized check failed" >&2
  exit 1
fi
echo "sanitized check passed"
exit 0
