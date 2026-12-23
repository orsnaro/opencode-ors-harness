#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

make_fake() {
  local dir=$1 name=$2
  mkdir -p "$dir/superpowers/skills/brainstorming/scripts"
  cat > "$dir/superpowers/skills/brainstorming/scripts/$name" <<'EOF'
#!/usr/bin/env bash
printf 'PATH=%s\n' "$PATH" > "$CAPTURE"
for arg in "$@"; do printf 'ARG=%s\n' "$arg" >> "$CAPTURE"; done
EOF
  chmod +x "$dir/superpowers/skills/brainstorming/scripts/$name"
}

# Setup fake cache and upstream scripts.
export HOME="$tmp/home"
mkdir -p "$HOME"
export XDG_CACHE_HOME="$tmp/cache"
export CAPTURE="$tmp/capture.txt"
make_fake "$XDG_CACHE_HOME/opencode/npm/old" start-server.sh
make_fake "$XDG_CACHE_HOME/opencode/npm/new" start-server.sh
make_fake "$XDG_CACHE_HOME/opencode/npm/old" stop-server.sh
make_fake "$XDG_CACHE_HOME/opencode/npm/new" stop-server.sh
touch -d '2020-01-01' "$XDG_CACHE_HOME/opencode/npm/old/superpowers/skills/brainstorming/scripts/start-server.sh"
touch -d '2021-01-01' "$XDG_CACHE_HOME/opencode/npm/new/superpowers/skills/brainstorming/scripts/start-server.sh"
touch -d '2020-01-01' "$XDG_CACHE_HOME/opencode/npm/old/superpowers/skills/brainstorming/scripts/stop-server.sh"
touch -d '2021-01-01' "$XDG_CACHE_HOME/opencode/npm/new/superpowers/skills/brainstorming/scripts/stop-server.sh"

# Start: rejects arguments.
if bash "$ROOT/scripts/brainstorm-start.sh" extra >"$tmp/out" 2>"$tmp/err"; then fail "start accepted args"; fi
grep -Fq '{"error":"brainstorm-start accepts no arguments"}' "$tmp/err" || fail "start arg JSON"
status=0; bash "$ROOT/scripts/brainstorm-start.sh" extra >/dev/null 2>&1 || status=$?
[[ $status -eq 2 ]] || fail "start arg exit $status"

# Start: default project root is $PWD, PATH gets runtime bin.
mkdir -p "$tmp/runtime/bin"
rm -f "$CAPTURE"
(cd "$tmp" && BRAINSTORM_RUNTIME_BIN="$tmp/runtime/bin" bash "$ROOT/scripts/brainstorm-start.sh")
grep -Fq "ARG=--project-dir" "$CAPTURE" || fail "start project-dir flag"
grep -Fq "ARG=$tmp" "$CAPTURE" || fail "start default pwd root"
grep -Fq "ARG=--open" "$CAPTURE" || fail "start open flag"
grep -Fq "PATH=$tmp/runtime/bin:" "$CAPTURE" || fail "start runtime PATH"

# Start: BRAINSTORM_PROJECT_ROOT overrides PWD.
rm -f "$CAPTURE"
BRAINSTORM_PROJECT_ROOT="$tmp/project" bash "$ROOT/scripts/brainstorm-start.sh"
grep -Fq "ARG=$tmp/project" "$CAPTURE" || fail "start override root"

# Stop: rejects arguments and missing script.
if bash "$ROOT/scripts/brainstorm-stop.sh" extra >"$tmp/out" 2>"$tmp/err"; then fail "stop accepted args"; fi
grep -Fq '{"error":"brainstorm-stop accepts no arguments"}' "$tmp/err" || fail "stop arg JSON"
status=0; bash "$ROOT/scripts/brainstorm-stop.sh" extra >/dev/null 2>&1 || status=$?
[[ $status -eq 2 ]] || fail "stop arg exit $status"

# Stop: no session root / empty root.
rm -rf "$HOME/.superpowers"
out=$(bash "$ROOT/scripts/brainstorm-stop.sh")
[[ "$out" == '{"status":"no_session"}' ]] || fail "stop absent root: $out"
mkdir -p "$HOME/.superpowers/brainstorm"
out=$(bash "$ROOT/scripts/brainstorm-stop.sh")
[[ "$out" == '{"status":"no_session"}' ]] || fail "stop empty root: $out"

# Stop: newest session dir is passed.
mkdir -p "$HOME/.superpowers/brainstorm/old" "$HOME/.superpowers/brainstorm/new"
touch -d '2020-01-01' "$HOME/.superpowers/brainstorm/old"
touch -d '2022-01-01' "$HOME/.superpowers/brainstorm/new"
rm -f "$CAPTURE"
bash "$ROOT/scripts/brainstorm-stop.sh"
grep -Fq "ARG=$HOME/.superpowers/brainstorm/new" "$CAPTURE" || fail "stop newest session"

# Stop: BRAINSTORM_SESSION_ROOT override.
mkdir -p "$tmp/sessions/one"
touch -d '2023-01-01' "$tmp/sessions/one"
rm -f "$CAPTURE"
BRAINSTORM_SESSION_ROOT="$tmp/sessions" bash "$ROOT/scripts/brainstorm-stop.sh"
grep -Fq "ARG=$tmp/sessions/one" "$CAPTURE" || fail "stop session root override"

# Missing upstream scripts.
rm -rf "$XDG_CACHE_HOME/opencode/npm"
status=0; bash "$ROOT/scripts/brainstorm-start.sh" >"$tmp/out" 2>"$tmp/err" || status=$?
[[ $status -eq 1 ]] || fail "missing start exit $status"
grep -Fq '{"error":"brainstorming start-server.sh not found"}' "$tmp/err" || fail "missing start JSON"
status=0; bash "$ROOT/scripts/brainstorm-stop.sh" >"$tmp/out" 2>"$tmp/err" || status=$?
[[ $status -eq 1 ]] || fail "missing stop exit $status"
grep -Fq '{"error":"brainstorming stop-server.sh not found"}' "$tmp/err" || fail "missing stop JSON"

echo "all scripts checks passed"
