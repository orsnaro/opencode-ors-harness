#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

run() {
  printf '+ %s\n' "$*" >&2
  "$@"
}

run node --test tests/config.test.mjs
run node --test plugins/deepgram-flux-voice/test/*.test.js
run deno test --allow-read plugins/global-guardrails/test/rules.test.ts
run deno test --allow-read plugins/plan-autosave/test/autosave.test.ts
run deno lint plugins/global-guardrails plugins/plan-autosave

mapfile -d '' json_files < <(find . \( -name .git -o -name .superpowers -o -name node_modules \) -prune -o -type f -name '*.json' -print0)
if (( ${#json_files[@]} > 0 )); then
  run jq empty "${json_files[@]}"
fi

mapfile -d '' shell_files < <(find . \( -name .git -o -name .superpowers -o -name node_modules \) -prune -o -type f \( -name '*.sh' -o -path './bin/gc' -o -path './hooks/pre-commit' -o -path './hooks/pre-push' -o -path './hooks/commit-msg' \) -print0)
if command -v shellcheck >/dev/null 2>&1; then
  run shellcheck "${shell_files[@]}"
else
  echo 'SKIP: shellcheck not installed; install shellcheck to lint shell files' >&2
fi

for test_script in \
  tests/version.test.sh \
  tests/scripts.test.sh \
  tests/hooks.test.sh \
  tests/gc.test.sh \
  tests/install.test.sh \
  tests/sanitize.test.sh; do
  run bash "$test_script"
done

run bash tools/check-sanitized.sh
run bash tools/check-version-trailer.sh

echo "all repository checks passed" >&2
