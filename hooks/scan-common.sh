#!/usr/bin/env bash
# Warning-only scans. Repository gates use the original configuration without
# any warning-only exclusions.
set -uo pipefail

HOOK_DIR="${HOOK_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
if [[ -n "${GITLEAKS_BIN:-}" ]]; then
  :
elif command -v gitleaks >/dev/null 2>&1; then
  GITLEAKS_BIN="$(command -v gitleaks)"
else
  GITLEAKS_BIN="$HOME/.local/bin/gitleaks"
fi
GITLEAKS_CONFIG="${GITLEAKS_CONFIG:-$HOOK_DIR/gitleaks.toml}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"

scan_warnings() {
  local repo_root="${1:-}"
  if [[ ! -x "$GITLEAKS_BIN" ]]; then
    echo "WARNING: gitleaks binary missing at $GITLEAKS_BIN" >&2
    return 0
  fi

  if [[ -d "$CONFIG_DIR" ]]; then
    echo "── warning-only scan: $CONFIG_DIR ──" >&2
    "$GITLEAKS_BIN" dir --redact --no-banner --verbose --ignore-gitleaks-allow --config "$GITLEAKS_CONFIG" "$CONFIG_DIR" >&2 || true
  fi

  if [[ -n "$repo_root" && -d "$repo_root/.opencode" ]]; then
    echo "── warning-only scan: $repo_root/.opencode ──" >&2
    "$GITLEAKS_BIN" dir --redact --no-banner --verbose --ignore-gitleaks-allow --config "$GITLEAKS_CONFIG" "$repo_root/.opencode" >&2 || true
  fi
}
