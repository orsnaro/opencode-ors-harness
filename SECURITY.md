# Security

## Secret handling

- Never commit keys, tokens, passwords, private endpoints, service passwords,
  account/calendar identifiers, or local secret files.
- Keep secrets in environment variables, local user files with restrictive
  permissions (for example mode `600`), or a password/credential manager of your
  choice; use `/connect` inside OpenCode where appropriate. The repository makes
  no assumption about which credential-manager product you use.
- `.env.example` lists variable names with empty values only. The installer does
  not copy or source it, and it never edits shell profiles.
- Provider endpoints and keys are placeholders (`OPENCODE_<ID>_BASE_URL`,
  `OPENCODE_<ID>_API_KEY`); model selectors stay literal. Unset variables leave
  configuration empty rather than guessing endpoints.

## Fail-closed repository gates

The bundled hooks are designed to fail closed:

- `pre-commit` blocks when gitleaks or its config is missing/unreadable, when a
  repository `.gitleaksignore` exists, or when the staged scan reports findings
  or fails. Warning-only scans of the user's OpenCode config directory and a
  repository `.opencode` directory never change the exit code.
- `pre-push` validates SHA-1/SHA-256 object IDs, blocks direct pushes to `main`
  when `hooks.protectMain=true`, rejects shallow repositories, and scans all
  reachable history for new refs or the pushed range. Failures block the push.
- `commit-msg` requires the exact non-comment line
  `OpenCode-Version: 2.6.4 (TUI)` in every commit message.
- `gc` refuses `main`, `master`, and `dev`, rejects protected staged files
  (environment files except `.env.example`, private key files, SSH key files,
  `.netrc`, `.npmrc`, `.pypirc`, `.git-credentials`, and `service.json`), and
  prints a receipt after committing.

`./install.sh --git-hooks` activates these hooks globally via Git's
`core.hooksPath`, saving the previous value so uninstall can restore it only if
it has not been changed by the user. Do not bypass a hook with `--no-verify`; if
a hook is unavailable, install gitleaks or run the manual scan after fixing the
environment.

## Manual scan and local deny-list

Run the staged/config scanner explicitly with:

```sh
bash "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/hooks/manual-scan.sh"
```

Inside a repository it blocks on staged findings; outside one it runs a
warning-only config scan. `GITLEAKS_BIN` and `GITLEAKS_CONFIG` can point at
local installations without editing the scripts.

Repository checks (`tools/check-sanitized.sh`) reject personal paths, private
hostnames/IPs, backup filenames, non-example emails, and gitleaks findings. They
never embed a personal deny-list. To add local terms for a run, pass them
through `HARNESS_BANNED_TERMS` in your shell only:

```sh
HARNESS_BANNED_TERMS="term-one,term-two" bash tools/check-sanitized.sh
```

Do not write personal terms or secrets into the repository, tests, or check
scripts. Offline audit helpers write lists and reports under
`$XDG_STATE_HOME/opencode-ors-harness/audit` (default under
`~/.local/state/opencode-ors-harness/audit`) with mode `700` directories and
mode `600` files, and use `GIT_NO_LAZY_FETCH=1` / `GIT_TERMINAL_PROMPT=0` for
offline operation.
