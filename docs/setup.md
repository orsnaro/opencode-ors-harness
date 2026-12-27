# Setup and maintenance

Run the installer from the [harness repository](../README.md) root.

## Version

The verified OpenCode version and interface are recorded in
[version notes](opencode-version.md): **2.6.4 (TUI)**. Every commit in this
repository carries the exact trailer `OpenCode-Version: 2.6.4 (TUI)`.

## Prerequisites

- OpenCode 2.6.4 (TUI) or a compatible release.
- Bash, Git, and standard Unix tools for installation and hooks.
- `jq` on the host for verification and the Docker smoke test.
- Optional for verification: Node.js (plugin/config tests), Deno
  (guardrail-plugin tests), ShellCheck (shell lint), gitleaks (secret scans),
  and Docker (disposable smoke test).
- The installer makes no network calls, installs no packages, and never edits
  shell profiles.

## Quick start

```sh
./install.sh --dry-run
./install.sh
```

Restart OpenCode after installation. Copy variable names from `.env.example`
into your environment or local secret files and supply values there; never
commit values. See [Credentials and environment](#credentials-and-environment).

To add the bundled global Git hooks, run `./install.sh --git-hooks`. See
[Git hooks](#git-hooks).

## Update

```sh
git pull && ./install.sh
```

The installer discovers managed files dynamically and links each item
individually. Rerun `./install.sh` after pulling new files so they are linked.
Existing links to the same source are skipped; conflicting destinations are
backed up first. Keep the checkout separate from the install destinations.
Updates and uninstalls remove dangling links only when their targets match the
corresponding paths in this checkout.

## Installer flags

| Flag          | Behavior                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `--dry-run`   | Print planned `LINK`, `BACKUP`, `SKIP`, `UNLINK`, or `RESTORE` actions without changing anything.         |
| `--uninstall` | Remove only symlinks owned by this repository; leave unmanaged files and backups in place.                |
| `--git-hooks` | Also set global `git config core.hooksPath` to the installed hooks directory and save the previous value. |
| `--help`      | Print usage.                                                                                              |

`--uninstall` and `--git-hooks` cannot be combined and exit with status 2.
Unknown flags also exit with status 2.

### Managed paths and backups

Managed items are linked individually; the installer never replaces a whole
config directory:

- `$XDG_CONFIG_HOME/opencode` (default `~/.config/opencode`): `opencode.json`,
  `cli.json`, `AGENTS.md`, `global-guardrails.json`, and individual entries
  under `agents/`, `commands/`, `skills/`, `plugins/`, `templates/`, `scripts/`,
  and `hooks/`.
- `~/.local/bin/gc`: the guarded commit helper.

If a destination already exists and is not a symlink to the repository source,
it is moved to
`$XDG_STATE_HOME/opencode-ors-harness/backups/<UTC timestamp>/...` (default
under `~/.local/state/opencode-ors-harness/backups/`) before linking. Backup
directories are mode `700`. Unmanaged files in the same directories, existing
backups, and shell profiles are never modified.

### Uninstall

`./install.sh --uninstall` removes only symlinks that point at this repository's
sources. Unmanaged files and backups remain; non-owned destinations are reported
as `SKIP`. If the global hooks path still equals the installed hooks directory,
uninstall restores the value saved by `--git-hooks`; if it was changed by the
user, uninstall leaves it alone. If Git cannot read or restore the setting,
uninstall stops before unlinking files. Resolve the Git error and retry.

### Git hooks

`./install.sh --git-hooks` links the hook files and activates them globally:

- `pre-commit` scans staged changes and blocks on findings, missing/unreadable
  gitleaks or config, and repository `.gitleaksignore`.
- `pre-push` validates hook input, blocks direct pushes to `main` when
  `hooks.protectMain=true`, rejects shallow repositories, and scans outbound
  history.
- `commit-msg` requires the exact line `OpenCode-Version: 2.6.4 (TUI)` in every
  commit message while the hooks are active.

The previous `core.hooksPath` value (or `unset`) is saved in
`$XDG_STATE_HOME/opencode-ors-harness/hooks-path.previous`. These hooks are
global Git configuration and affect every repository until uninstalled. `gc` and
the hooks never bypass gitleaks; a repository `.gitleaksignore` is prohibited.

## Credentials and environment

Never commit keys, tokens, passwords, private endpoints, account/calendar IDs,
or personal paths. Supply credentials through:

- environment variables,
- local user files with restrictive permissions (for example a key file under
  `~/.config/opencode/` with mode `600`), or
- `/connect` inside OpenCode,

or load them from a password/credential manager of your choice. The installer
does not read `.env.example`; it only documents variable names. Every entry in
`.env.example` has an empty value.

Provider presets keep literal provider/model IDs and use
`OPENCODE_<ID>_BASE_URL` / `OPENCODE_<ID>_API_KEY` placeholders for endpoints
and keys. Unset values leave provider configuration empty while model selectors
remain unchanged. Optional integrations fail soft or visibly as documented: the
Google Calendar MCP command comes from `GOOGLE_CALENDAR_MCP_COMMAND`, the Muse
bridge uses `MUSE_BRIDGE_URL`, `MUSE_BRIDGE_API_KEY`/`MUSE_BRIDGE_KEY_FILE`, and
`OPENCODE_SERVE_URL`/`OPENCODE_SERVE_PASSWORD`, and the Deepgram plugin uses
`DEEPGRAM_API_KEY` or `DEEPGRAM_KEY_PATH`.

### Manual secret scan

With gitleaks available (or via `GITLEAKS_BIN`), run:

```sh
bash "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/hooks/manual-scan.sh"
```

Inside a Git repository it scans staged changes like `pre-commit` and blocks on
findings; outside a repository it performs a warning-only config scan. From a
checkout you can also run `bash hooks/manual-scan.sh`.

### Speech-to-text order

See [speech-to-text](stt.md). The recommended order is **Hex primary, Deepgram
fallback** through the OpenCode voice plugin. This is a recommended order, not
automatic failover: choose Deepgram explicitly when Hex is not the right path.

### Optional Deno presets

The core config omits formatter and guardrail linter maps by default. To opt in,
copy the `formatter` object from `presets/deno-formatter.json` into
`opencode.json`, and/or merge the `linters` map from
`presets/deno-guardrail-linters.json` into `global-guardrails.json` while
keeping `maxLintCommands: 4`. Neither preset is enabled automatically.

## Project-local example

`examples/project-local/` is a fully anonymous example showing global + project
`AGENTS.md` layering and a project `.opencode/global-guardrails.json` override.
It contains no real project name, endpoint, account identifier, domain, path, or
attribution.

## Verification

Local static/unit/installer/hook verification:

```sh
bash tests/run.sh
bash tools/check-sanitized.sh
bash tools/check-version-trailer.sh
```

Optional local deny-list for repository checks (not stored in the repo):

```sh
HARNESS_BANNED_TERMS="term-one,term-two" bash tools/check-sanitized.sh
```

Docker smoke test (requires Docker and a runtime-only `OPENCODE_API_KEY`):

```sh
OPENCODE_API_KEY=... bash tests/docker-smoke.sh
```

See [verification](verification.md) for exact commands, expected results, and
credential handling. Security guidance lives in [SECURITY.md](../SECURITY.md).
