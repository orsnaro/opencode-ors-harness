# Verification

Verified OpenCode version: **2.6.4 (TUI)**. See
[opencode-version.md](opencode-version.md).

## Prerequisites

- Bash, Git, coreutils, `jq`.
- Node.js for config and Deepgram plugin tests.
- Deno for guardrail/autosave tests and lint.
- gitleaks for secret scanning (or set `GITLEAKS_BIN` / `GITLEAKS_CONFIG`).
- Optional: ShellCheck for shell lint (the runner prints a skip message when it
  is not installed).
- Optional: Docker for the disposable smoke test.

No verification step writes credentials into the repository or an image.

## Local static, unit, and integration checks

Run the full local suite from the repository root:

```sh
bash tests/run.sh
```

It runs, in order:

1. `node --test tests/config.test.mjs`
2. `node --test plugins/deepgram-flux-voice/test/*.test.js`
3. `deno test --allow-read plugins/global-guardrails/test/rules.test.ts`
4. `deno test --allow-read plugins/plan-autosave/test/autosave.test.ts`
5. `deno lint plugins/global-guardrails plugins/plan-autosave`
6. `jq empty` on every JSON file in the repository
7. ShellCheck on shell scripts/hooks/helpers when available
8. `tests/version.test.sh`, `tests/scripts.test.sh`, `tests/hooks.test.sh`,
   `tests/gc.test.sh`, `tests/install.test.sh`, `tests/sanitize.test.sh`
9. `tools/check-sanitized.sh`
10. `tools/check-version-trailer.sh`

Expected final output: `all repository checks passed`. The runner exits on the
first failure and prints each command before running it.

Run individual checks if needed:

```sh
node --test tests/config.test.mjs
node --test plugins/deepgram-flux-voice/test/*.test.js
deno test --allow-read plugins/global-guardrails/test/rules.test.ts
deno test --allow-read plugins/plan-autosave/test/autosave.test.ts
deno lint plugins/global-guardrails plugins/plan-autosave
bash tests/version.test.sh
bash tests/scripts.test.sh
bash tests/hooks.test.sh
bash tests/gc.test.sh
bash tests/install.test.sh
bash tests/sanitize.test.sh
bash tools/check-sanitized.sh
bash tools/check-version-trailer.sh
```

Preview installer behavior without writing anything:

```sh
./install.sh --dry-run
```

Expected result: deterministic `LINK` (and `BACKUP`/`SKIP` where applicable)
lines and no filesystem changes.

## Sanitization and local deny-list

`tools/check-sanitized.sh [repo-root]` scans non-binary files (excluding `.git`
and `.superpowers`) for hardcoded home-directory paths, private IPv4 ranges
except loopback, `.ts.net` hostnames, non-example emails, backup filenames,
gitleaks findings, and optional local deny-list terms. Missing gitleaks or
config fails closed.

Pass local private terms only through the environment for that invocation:

```sh
HARNESS_BANNED_TERMS="term-one,term-two" bash tools/check-sanitized.sh
```

Do not put those terms into the repository, tests, or check scripts.

## Docker smoke test

Requirements: Docker and a runtime-only `OPENCODE_API_KEY` exported in your
shell. The key is passed to the disposable container through
`-e
OPENCODE_API_KEY` (the variable name only); it is not written to the
repository, a file, or an image layer, and no image build is performed.

```sh
OPENCODE_API_KEY=... bash tests/docker-smoke.sh
```

The script fails immediately when Docker, the Docker daemon, or
`OPENCODE_API_KEY` is missing; it does not silently skip. It installs the
repository from the host into a temporary `HOME` (symlinked to the same absolute
repository path that is mounted read-only in the container), runs
`ghcr.io/anomalyco/opencode:2.6.4` with `/bin/sh` (the image's entrypoint is
`opencode` and it does not ship Bash), and parses container output on the host.
It checks:

- `opencode --version` reports `2.6.4` (`opencode v2.6.4`).
- `opencode debug agents` includes all 19 harness agents.
- `opencode plugin list` includes `harness.global-guardrails`,
  `harness.plan-autosave`, and `deepgram-flux-voice`.
- `opencode api --standalone command.list` includes all 7 commands.
- `opencode api --standalone skill.list` includes all 3 skills.
- A temporary project `AGENTS.md` token is returned by
  `opencode run --standalone --model opencode/deepseek-v4.1-flash-free`, proving
  free-model connectivity and project/global instruction layering.

Expected final output: `Docker smoke test passed`. On failure, container output
is omitted from logs to avoid exposing runtime credentials; fix the named failed
check and rerun.

## Manual secret scan

```sh
bash "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/hooks/manual-scan.sh"
```

Inside a Git repository it scans staged changes and blocks on findings; outside
a repository it prints a warning-only config scan and exits 0. Missing gitleaks
blocks.
