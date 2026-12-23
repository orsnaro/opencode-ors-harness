#!/usr/bin/env bash
# Fixed-argument visual companion launcher for planner agents.
# Planners cannot pass arguments: dangerous upstream flags stay unreachable.
set -euo pipefail

if (( $# != 0 )); then
  printf '{"error":"brainstorm-start accepts no arguments"}\n' >&2
  exit 2
fi

if [[ -n "${BRAINSTORM_RUNTIME_BIN:-}" ]]; then
  export PATH="$BRAINSTORM_RUNTIME_BIN:$PATH"
fi

cache_root="${XDG_CACHE_HOME:-$HOME/.cache}/opencode/npm"
scripts_dir=""
while IFS= read -r candidate; do
  scripts_dir="$(dirname "$candidate")"
  break
done < <(find "$cache_root" -type f \
  -path '*/superpowers/skills/brainstorming/scripts/start-server.sh' \
  -printf '%T@ %p\n' 2>/dev/null | sort -nr | cut -d' ' -f2-)

if [[ -z "$scripts_dir" || ! -f "$scripts_dir/start-server.sh" ]]; then
  printf '{"error":"brainstorming start-server.sh not found"}\n' >&2
  exit 1
fi

project_root="${BRAINSTORM_PROJECT_ROOT:-$PWD}"
exec bash "$scripts_dir/start-server.sh" --project-dir "$project_root" --open
