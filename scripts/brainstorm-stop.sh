#!/usr/bin/env bash
# Fixed-session visual companion stopper for planner agents.
# It discovers only the newest session under the configured session root.
set -euo pipefail

if (( $# != 0 )); then
  printf '{"error":"brainstorm-stop accepts no arguments"}\n' >&2
  exit 2
fi

cache_root="${XDG_CACHE_HOME:-$HOME/.cache}/opencode/npm"
scripts_dir=""
while IFS= read -r candidate; do
  scripts_dir="$(dirname "$candidate")"
  break
done < <(find "$cache_root" -type f \
  -path '*/superpowers/skills/brainstorming/scripts/stop-server.sh' \
  -printf '%T@ %p\n' 2>/dev/null | sort -nr | cut -d' ' -f2-)

if [[ -z "$scripts_dir" || ! -f "$scripts_dir/stop-server.sh" ]]; then
  printf '{"error":"brainstorming stop-server.sh not found"}\n' >&2
  exit 1
fi

session_root="${BRAINSTORM_SESSION_ROOT:-$HOME/.superpowers/brainstorm}"
if [[ ! -d "$session_root" ]]; then
  printf '{"status":"no_session"}\n'
  exit 0
fi

session_dir=""
while IFS= read -r candidate; do
  session_dir="$candidate"
  break
done < <(find "$session_root" -mindepth 1 -maxdepth 1 -type d \
  -printf '%T@ %p\n' 2>/dev/null | sort -nr | cut -d' ' -f2-)

if [[ -z "$session_dir" ]]; then
  printf '{"status":"no_session"}\n'
  exit 0
fi

exec bash "$scripts_dir/stop-server.sh" "$session_dir"
