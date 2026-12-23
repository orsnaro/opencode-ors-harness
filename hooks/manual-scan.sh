#!/usr/bin/env bash
# Manual equivalent of the global gitleaks hooks.
# Inside a repo it scans staged changes; elsewhere it warns only.
set -uo pipefail

HOOK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source "$HOOK_DIR/scan-common.sh"

[[ -r "$GITLEAKS_CONFIG" ]] || {
  echo "BLOCKED: Gitleaks config missing or unreadable." >&2
  exit 1
}
if [[ ! -x "$GITLEAKS_BIN" ]]; then
  echo "BLOCKED: gitleaks binary missing at $GITLEAKS_BIN" >&2
  exit 1
fi

repo_root=$(git rev-parse --show-toplevel 2>/dev/null || true)
if [[ -z "$repo_root" ]]; then
  echo "not inside a git repository: warning-only config scan" >&2
  scan_warnings ""
  exit 0
fi

cd "$repo_root" || exit 1
scan_warnings "$repo_root"

if [[ -e .gitleaksignore || -L .gitleaksignore ]]; then
  echo "BLOCKED: Repository .gitleaksignore is prohibited." >&2
  exit 1
fi

echo "── scanning staged changes for secrets ──" >&2
if ! "$GITLEAKS_BIN" git --pre-commit --staged --redact --no-banner --ignore-gitleaks-allow --config "$GITLEAKS_CONFIG" >&2; then
  echo "FINDINGS: secret(s) in staged changes." >&2
  exit 1
fi
echo "OK: no secrets in staged changes." >&2
exit 0
