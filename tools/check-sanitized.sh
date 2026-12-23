#!/usr/bin/env bash
# Sanitization check for the public harness repository.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${1:-$(cd "$SCRIPT_DIR/.." && pwd)}"

if [[ ! -d "$ROOT" ]]; then
  echo "FAIL: repository root not found: $ROOT" >&2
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

# Backup filenames are checked by path, not content.
while IFS= read -r -d '' hit; do
  report "backup filename: ${hit#"$ROOT"/}"
done < <(find "$ROOT" \( -name .git -o -name .superpowers -o -name node_modules \) -prune -o -name '*.bak*' -print0 2>/dev/null)

mapfile -d '' files < <(find "$ROOT" \( -name .git -o -name .superpowers -o -name node_modules \) -prune -o -type f -print0 2>/dev/null)

for file in "${files[@]}"; do
  rel="${file#"$ROOT"/}"
  if ! LC_ALL=C grep -Iq . "$file" 2>/dev/null; then
    continue
  fi

  while IFS= read -r hit; do
    report "home-directory path in $rel: $hit"
  done < <(grep -nE "$home_re" "$file" 2>/dev/null || true)

  while IFS= read -r hit; do
    report "private IPv4 in $rel: $hit"
  done < <(grep -nE "\b${private_re}\b" "$file" 2>/dev/null || true)

  while IFS= read -r hit; do
    report "private hostname in $rel: $hit"
  done < <(grep -nE "$tsnet_re" "$file" 2>/dev/null || true)

  while IFS= read -r hit; do
    email="${hit#*:}"
    lower="$(printf '%s' "$email" | tr '[:upper:]' '[:lower:]')"
    if [[ ! "$lower" =~ $allowed_email_re ]]; then
      report "non-example email in $rel: $hit"
    fi
  done < <(grep -noE "$email_re" "$file" 2>/dev/null || true)

  if [[ -n "${HARNESS_BANNED_TERMS:-}" ]]; then
    while IFS= read -r term; do
      term="${term%$'\r'}"
      [[ -z "$term" ]] && continue
      while IFS= read -r hit; do
        report "banned term in $rel: $hit"
      done < <(grep -nF -- "$term" "$file" 2>/dev/null || true)
    done < <(printf '%s\n' "$HARNESS_BANNED_TERMS" | tr ',' '\n')
  fi
done

if ! "$GITLEAKS_BIN" dir --redact --no-banner --ignore-gitleaks-allow --config "$GITLEAKS_CONFIG" "$ROOT" >/dev/null; then
  report "gitleaks findings or scan failure in $ROOT"
fi

if [[ "$fail" -ne 0 ]]; then
  echo "sanitized check failed" >&2
  exit 1
fi
echo "sanitized check passed"
exit 0
