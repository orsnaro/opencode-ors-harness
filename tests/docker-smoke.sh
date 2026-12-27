#!/usr/bin/env bash
# Disposable Docker smoke test. Credentials are supplied only at runtime via
# OPENCODE_API_KEY and are never written to an image, file, or the repository.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE="${OPENCODE_IMAGE:-ghcr.io/anomalyco/opencode:2.6.4}"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker is required for tests/docker-smoke.sh" >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker daemon is not available" >&2
  exit 1
fi
if [[ -z "${OPENCODE_API_KEY:-}" ]]; then
  echo "ERROR: OPENCODE_API_KEY must be supplied in the environment at runtime (never committed)." >&2
  exit 1
fi
if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq is required for tests/docker-smoke.sh" >&2
  exit 1
fi

tmp=$(mktemp -d)
cleanup() {
  if [[ -d "$tmp/home" ]]; then
    docker run --rm --entrypoint /bin/sh -v "$tmp/home:$tmp/home" "$IMAGE" \
      -c "rm -rf '$tmp/home'/* '$tmp/home'/.[!.]* '$tmp/home'/..?*" >/dev/null 2>&1 || true
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
mkdir -p "$tmp/home" "$tmp/project"
token="SMOKE_TOKEN_$(date +%s)_$$"
cat > "$tmp/project/AGENTS.md" <<EOF
# Project instructions

Project layer token: $token
EOF

# The image's entrypoint is opencode and it has /bin/sh but no bash. Install the
# mounted repository into the temporary HOME from the host, then run container
# commands with /bin/sh and the same absolute paths bind-mounted read-only.
HOME="$tmp/home" XDG_CONFIG_HOME="$tmp/home/.config" \
  XDG_STATE_HOME="$tmp/home/.local/state" bash "$ROOT/install.sh" >/dev/null

log="$tmp/container.log"
set +e
docker run --rm --entrypoint /bin/sh \
  -v "$ROOT:$ROOT:ro" \
  -v "$tmp/home:$tmp/home" \
  -v "$tmp/project:$tmp/project:ro" \
  -e HOME="$tmp/home" \
  -e XDG_CONFIG_HOME="$tmp/home/.config" \
  -e XDG_STATE_HOME="$tmp/home/.local/state" \
  -e OPENCODE_API_KEY \
  "$IMAGE" -c "
set -eu
echo '===BEGIN VERSION==='
opencode --version
echo '===END VERSION==='

echo '===BEGIN AGENTS==='
opencode --standalone debug agents
echo '===END AGENTS==='

echo '===BEGIN PLUGINS==='
i=0
while [ \$i -lt 30 ]; do
  opencode plugin list >/tmp/plugins.txt 2>&1 || true
  if grep -q 'harness.global-guardrails' /tmp/plugins.txt 2>/dev/null && grep -q 'harness.plan-autosave' /tmp/plugins.txt 2>/dev/null; then break; fi
  sleep 1
  i=\$((i + 1))
done
cat /tmp/plugins.txt
echo '===END PLUGINS==='

export OPENCODE_PASSWORD=smoke-test
opencode serve --hostname 127.0.0.1 --port 4397 >/tmp/serve.log 2>&1 &
serve_pid=\$!
trap 'kill \$serve_pid 2>/dev/null || true' EXIT
i=0
while [ \$i -lt 30 ]; do
  if opencode api --server http://127.0.0.1:4397 command.list >/tmp/commands.json 2>/dev/null; then
    if grep -q '\"bro\"' /tmp/commands.json 2>/dev/null; then break; fi
  fi
  sleep 1
  i=\$((i + 1))
done
echo '===BEGIN COMMANDS==='
cat /tmp/commands.json
echo
echo '===END COMMANDS==='

i=0
while [ \$i -lt 30 ]; do
  if opencode api --server http://127.0.0.1:4397 skill.list >/tmp/skills.json 2>/dev/null; then
    if grep -q 'muse-bridge' /tmp/skills.json 2>/dev/null; then break; fi
  fi
  sleep 1
  i=\$((i + 1))
done
echo '===BEGIN SKILLS==='
cat /tmp/skills.json
echo
echo '===END SKILLS==='

kill \$serve_pid 2>/dev/null || true
wait \$serve_pid 2>/dev/null || true

echo '===BEGIN RUN==='
cd '$tmp/project'
opencode run --standalone --model opencode/deepseek-v4.1-flash-free \"Reply with only the project layer token from the project instructions.\"
echo '===END RUN==='
" >"$log" 2>&1
rc=$?
set -e

if [[ $rc -ne 0 ]]; then
  echo "ERROR: Docker smoke container failed (exit $rc); container output omitted to avoid exposing runtime credentials." >&2
  exit 1
fi

fail=0
note_fail() { echo "FAIL: $1" >&2; fail=1; }
section() {
  local name=$1
  if ! grep -Fq "===BEGIN $name===" "$log" || ! grep -Fq "===END $name===" "$log"; then
    note_fail "missing $name section"
    return 0
  fi
  awk -v b="===BEGIN $name===" -v e="===END $name===" '
    $0 == b { inside = 1; next }
    $0 == e { inside = 0 }
    inside { print }
  ' "$log"
}

check_names() {
  local kind=$1 data=$2
  shift 2
  local filter names name
  case $kind in
    agent)
      filter='if type == "array" then .[] | .id else error("agents must be an array") end'
      ;;
    command|skill)
      filter='if type == "array" then .[] | .name elif type == "object" and (.data | type == "array") then .data[] | .name else error("unexpected JSON shape") end'
      ;;
    *)
      note_fail "unknown JSON kind: $kind"
      return
      ;;
  esac
  # Keep identifiers JSON-quoted so embedded newlines cannot split a name.
  if ! names=$(jq -ec "$filter" <<< "$data" 2>/dev/null); then
    note_fail "$kind output is not valid JSON"
    return
  fi
  for name in "$@"; do
    grep -Fxq -- "\"$name\"" <<< "$names" || note_fail "$kind missing: $name"
  done
}

version=$(section VERSION)
grep -Fq '2.6.4' <<< "$version" || note_fail "opencode version is not 2.6.4"

check_names agent "$(section AGENTS)" \
  build plan plan+ plan++ chatter \
  coder-free coder-paid coder-inherit \
  tester-free tester-paid tester-inherit \
  investigator-free investigator-paid investigator-inherit \
  reviewer-free reviewer-paid reviewer-inherit \
  plan-final-reviewer implementation-final-reviewer

plugins=$(section PLUGINS | awk '{print $1}')
for plugin in harness.global-guardrails harness.plan-autosave deepgram-flux-voice; do
  grep -Fxq -- "$plugin" <<< "$plugins" || note_fail "plugin missing: $plugin"
done

check_names command "$(section COMMANDS)" \
  bro how secret-scan sharpen teach unslop why

check_names skill "$(section SKILLS)" \
  calendar hex muse-bridge

run_output=$(section RUN)
grep -Fq -- "$token" <<< "$run_output" || note_fail "project AGENTS.md token not returned by free-model run"

if [[ $fail -ne 0 ]]; then
  echo "Docker smoke test failed" >&2
  exit 1
fi
echo "Docker smoke test passed"
