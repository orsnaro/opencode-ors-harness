#!/usr/bin/env bash
# Build the one-time audit input list: git repos + non-git leak locations.
set -uo pipefail

STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/opencode-ors-harness"
AUDIT_DIR="${HARNESS_AUDIT_DIR:-$STATE_DIR/audit}"
AUDIT_ROOT="${HARNESS_AUDIT_ROOT:-$HOME}"
LIST="${HARNESS_AUDIT_LIST:-$AUDIT_DIR/audit-list.txt}"

mkdir -p "$AUDIT_DIR"
chmod 700 "$AUDIT_DIR"
TMP=$(mktemp "$AUDIT_DIR/audit-list.XXXXXX")
trap 'rm -f "$TMP"' EXIT

{
  echo "# git repos"
  find "$AUDIT_ROOT" -maxdepth 6 \
    \( -name .git -type d -o -name .git -type f \) -print 2>/dev/null \
    | sed 's|/\.git$||' \
    | grep -Ev '/(\.cache|\.local/share|node_modules)/' \
    | sort -u \
    | while IFS= read -r r; do printf 'git\t%s\n' "$r"; done

  echo "# non-git leak locations"
  for d in \
    "$AUDIT_ROOT/.config/opencode" \
    "$AUDIT_ROOT/.ssh" \
    "$AUDIT_ROOT/.gnupg" \
    "$AUDIT_ROOT/.local/share/opencode" \
    "$AUDIT_ROOT/.superpowers"; do
    [[ -e "$d" ]] && printf 'dir\t%s\n' "$d"
  done

  for f in \
    "$AUDIT_ROOT/.bash_history" \
    "$AUDIT_ROOT/.zsh_history"; do
    [[ -f "$f" ]] && printf 'dir\t%s\n' "$f"
  done
} > "$TMP"

mv "$TMP" "$LIST"
chmod 600 "$LIST"
printf '%s\n' "$LIST"
