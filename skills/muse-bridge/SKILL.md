---
name: muse-bridge
description: Operate a local Muse bridge and pair an OpenCode serve instance using environment-configured URLs, keys, and credentials.
metadata:
  opencode/autoinvoke: false
---

# Muse Bridge

The bridge and the OpenCode serve instance are configured only through
environment variables and local files. This skill assumes no default host, port,
account, or credential.

## Required settings

| Variable                  | Purpose                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| `MUSE_BRIDGE_URL`         | Base URL of the Muse bridge.                                                               |
| `MUSE_BRIDGE_API_KEY`     | Bridge API key from the environment.                                                       |
| `MUSE_BRIDGE_KEY_FILE`    | Path to a local file holding the bridge API key, used when `MUSE_BRIDGE_API_KEY` is unset. |
| `OPENCODE_SERVE_URL`      | Base URL of the OpenCode serve instance.                                                   |
| `OPENCODE_SERVE_PASSWORD` | Basic-auth password for the OpenCode serve API, user `opencode`.                           |

Fail visibly when a required setting is missing. Never fall back to a guessed
URL, host, port, account, session, or credential.

## Safety rules

- Never print, log, paste, or commit API keys, passwords, request headers, or
  credential-bearing URLs. Deliver a pairing link only to the user who asked for
  it; do not log, save, or commit it.
- Work only against the configured local endpoints. Do not expose the bridge or
  serve listener to untrusted networks.
- Do not use `set -x` or verbose request logging in these commands.
- If a request fails, show the failing step and HTTP status without secret
  values, and stop instead of retrying with inferred values.

## Check bridge health

Requires `MUSE_BRIDGE_URL` and either `MUSE_BRIDGE_API_KEY` or a readable
`MUSE_BRIDGE_KEY_FILE`.

```sh
set -euo pipefail
: "${MUSE_BRIDGE_URL:?set MUSE_BRIDGE_URL}"
if [ -n "${MUSE_BRIDGE_API_KEY:-}" ]; then
  api_key=$MUSE_BRIDGE_API_KEY
elif [ -n "${MUSE_BRIDGE_KEY_FILE:-}" ] && [ -r "$MUSE_BRIDGE_KEY_FILE" ]; then
  api_key=$(cat "$MUSE_BRIDGE_KEY_FILE")
else
  printf '%s\n' 'missing MUSE_BRIDGE_API_KEY or readable MUSE_BRIDGE_KEY_FILE' >&2
  exit 1
fi
curl -fsS --max-time 10 "$MUSE_BRIDGE_URL/healthz"
curl -fsS --max-time 10 -H "Authorization: Bearer $api_key" \
  "$MUSE_BRIDGE_URL/readyz"
```

## Pair an OpenCode serve session

Requires `OPENCODE_SERVE_URL` and `OPENCODE_SERVE_PASSWORD`. The pairing code is
short-lived and single-use; give the resulting link only to the user.

```sh
set -euo pipefail
: "${OPENCODE_SERVE_URL:?set OPENCODE_SERVE_URL}"
: "${OPENCODE_SERVE_PASSWORD:?set OPENCODE_SERVE_PASSWORD}"
pair_code=$(curl -fsS -u "opencode:$OPENCODE_SERVE_PASSWORD" \
  -X POST "$OPENCODE_SERVE_URL/api/pair" | jq -er '.code')
printf '%s/auth/connect/%s\n' "$OPENCODE_SERVE_URL" "$pair_code"
```

Report a missing setting or failed request as an error with the relevant
variable name. Never echo the password, API key, or headers while diagnosing.
