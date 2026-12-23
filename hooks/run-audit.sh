#!/usr/bin/env bash
# One-time full-history audit (offline). Resumable, per-target timeout.
#
# Partial clones (remote.<name>.promisor=true) have blobs missing locally.
# GIT_NO_LAZY_FETCH=1 stops git from fetching them over the network; gitleaks
# then scans the commits that are locally available and reports the shortfall.
set -uo pipefail

HOOK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source "$HOOK_DIR/scan-common.sh"

STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/opencode-ors-harness"
AUDIT_DIR="${HARNESS_AUDIT_DIR:-$STATE_DIR/audit}"
LIST="${HARNESS_AUDIT_LIST:-$AUDIT_DIR/audit-list.txt}"
OUT="$AUDIT_DIR/reports"
SUMMARY="$OUT/audit-summary.txt"
GIT_TIMEOUT="${GIT_TIMEOUT:-900}"
DIR_TIMEOUT="${DIR_TIMEOUT:-600}"

# Hard offline guarantee: no lazy fetches, no credential prompts.
export GIT_NO_LAZY_FETCH=1
export GIT_TERMINAL_PROMPT=0

if [[ ! -x "$GITLEAKS_BIN" ]]; then
  echo "ERROR: gitleaks binary missing at $GITLEAKS_BIN" >&2
  exit 1
fi
if [[ ! -f "$LIST" ]]; then
  echo "ERROR: audit list missing: $LIST" >&2
  exit 1
fi

mkdir -p "$AUDIT_DIR" "$OUT"
chmod 700 "$AUDIT_DIR" "$OUT"
[[ -f "$SUMMARY" ]] || printf 'kind\ttarget\texit\tseconds\tfindings\tnote\n' > "$SUMMARY"
chmod 600 "$SUMMARY"

count=0
done_count=0
skipped=0

while IFS=$'\t' read -r kind path; do
  [[ -z "${kind:-}" ]] && continue
  case "$kind" in \#*) continue ;; esac
  [[ -e "$path" ]] || { echo "SKIP missing: $path" >&2; continue; }

  safe=$(printf '%s' "$path" | tr '/ ' '__')
  report="$OUT/${kind}-${safe}.json"
  log="$OUT/${kind}-${safe}.log"
  count=$((count + 1))

  if [[ -s "$report" ]]; then
    echo "SKIP already done: $kind $path"
    skipped=$((skipped + 1))
    continue
  fi

  start=$(date +%s)
  case "$kind" in
    git)
      echo "AUDIT git: $path"
      timeout "$GIT_TIMEOUT" "$GITLEAKS_BIN" git --redact --no-banner \
        --config "$GITLEAKS_CONFIG" \
        --report-format json --report-path "$report" "$path" >"$log" 2>&1
      rc=$?
      ;;
    dir)
      echo "AUDIT dir: $path"
      timeout "$DIR_TIMEOUT" "$GITLEAKS_BIN" dir --redact --no-banner \
        --config "$GITLEAKS_CONFIG" \
        --report-format json --report-path "$report" "$path" >"$log" 2>&1
      rc=$?
      ;;
    *)
      echo "SKIP unknown kind: $kind $path" >&2
      continue
      ;;
  esac
  end=$(date +%s)
  secs=$((end - start))

  findings="?"
  if [[ -s "$report" ]]; then
    findings=$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$report" 2>/dev/null || echo "?")
    chmod 600 "$report"
  fi
  [[ -f "$log" ]] && chmod 600 "$log"

  note=""
  case "$rc" in
    0) note="clean" ;;
    1) note="findings" ;;
    124) note="TIMEOUT" ;;
    *) note="error_or_findings" ;;
  esac
  if [[ -f "$log" ]] && grep -q 'lazy fetching disabled' "$log"; then
    note="${note};partial_history"
  fi

  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$kind" "$path" "$rc" "$secs" "$findings" "$note" >> "$SUMMARY"
  done_count=$((done_count + 1))
done < "$LIST"

chmod 600 "$OUT"/* 2>/dev/null || true
echo "audit complete: $done_count scanned this run, $skipped already done, $count targets total"
echo "summary: $SUMMARY"
exit 0
