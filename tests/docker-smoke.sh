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
if [[ -z "${OPENCODE_API_KEY:-}" ]]; then
  echo "ERROR: OPENCODE_API_KEY must be supplied in the environment at runtime (never committed)." >&2
  exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/project"
token="SMOKE_TOKEN_$(date +%s)_$$"
cat > "$tmp/project/AGENTS.md" <<EOF
# Project instructions

Project layer token: $token
EOF

log="$tmp/container.log"
set +e
docker run --rm --user "$(id -u):$(id -g)" \
  -v "$ROOT:/repo:ro" \
  -v "$tmp/project:/project:ro" \
  -e OPENCODE_API_KEY \
  "$IMAGE" bash -lc '
set -euo pipefail
export HOME=/tmp/home
export XDG_CONFIG_HOME=/tmp/home/.config
export XDG_STATE_HOME=/tmp/home/.local/state
mkdir -p "$HOME"
cd /repo
./install.sh >/dev/null

echo "===BEGIN VERSION==="
opencode --version
echo "===END VERSION==="

echo "===BEGIN AGENTS==="
opencode debug agents
echo "===END AGENTS==="

echo "===BEGIN PLUGINS==="
opencode plugin list
echo "===END PLUGINS==="

echo "===BEGIN COMMANDS==="
opencode api --standalone command.list
echo "===END COMMANDS==="

echo "===BEGIN SKILLS==="
opencode api --standalone skill.list
echo "===END SKILLS==="

echo "===BEGIN RUN==="
cd /project
opencode run --standalone --model opencode/deepseek-v4.1-flash-free "Reply with only the project layer token from the project instructions."
echo "===END RUN==="
' >"$log" 2>&1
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

version=$(section VERSION)
grep -Fq '2.6.4' <<< "$version" || note_fail "opencode version is not 2.6.4"

agents=$(section AGENTS)
for agent in \
  build plan plan+ plan++ chatter \
  coder-free coder-paid coder-inherit \
  tester-free tester-paid tester-inherit \
  investigator-free investigator-paid investigator-inherit \
  reviewer-free reviewer-paid reviewer-inherit \
  plan-final-reviewer implementation-final-reviewer; do
  grep -Fq -- "$agent" <<< "$agents" || note_fail "agent missing: $agent"
done

plugins=$(section PLUGINS)
for plugin in harness.global-guardrails harness.plan-autosave deepgram-flux-voice; do
  grep -Fq -- "$plugin" <<< "$plugins" || note_fail "plugin missing: $plugin"
done

commands=$(section COMMANDS)
for command in bro how secret-scan sharpen teach unslop why; do
  grep -Fq -- "$command" <<< "$commands" || note_fail "command missing: $command"
done

skills=$(section SKILLS)
for skill in calendar hex muse-bridge; do
  grep -Fq -- "$skill" <<< "$skills" || note_fail "skill missing: $skill"
done

run_output=$(section RUN)
grep -Fq -- "$token" <<< "$run_output" || note_fail "project AGENTS.md token not returned by free-model run"

if [[ $fail -ne 0 ]]; then
  echo "Docker smoke test failed" >&2
  exit 1
fi
echo "Docker smoke test passed"
