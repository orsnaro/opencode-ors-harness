# harness.global-guardrails

V2 OpenCode server plugin for global safety guardrails. It auto-loads from the
global `~/.config/opencode/plugins/` directory; no `plugins` entry is needed in
`opencode.json`.

## Hooks registered

- `session.prompt`: redacts secret-looking text before it becomes canonical user
  input. Attachments are preserved; `mention` offsets are dropped when the text
  changes because any length change makes them stale, and guessing new offsets
  could attach a mention to the wrong file.
- `session.context`, `session.compaction`, `session.generate`: inject one marked
  policy block into each outgoing model request. The marker
  `<harness-global-guardrails>` prevents duplicates and keeps the block distinct
  from Superpowers' bootstrap injection.
- `permission.evaluate`: denies protected-path reads/edits/writes and escalates
  destructive shell commands to `ask`. Optional model-backed review is available
  but disabled by default. Explicit configured `deny` decisions are final and
  are not reviewed by the hook.
- `shell.create.before`: if destructive command policy is changed from `ask` to
  `deny`, replaces a matching command with a safe failing command as defense in
  depth.
- `tool.execute.after`: after successful `edit`/`write`/`multiedit`/`patch`
  calls, runs configured lint commands and appends failures to the tool result
  instead of throwing.

Native OpenCode formatters handle formatting; the plugin intentionally does not
reformat files.

## Files

- `index.ts`: V2 `Plugin.define` setup and hook registration.
- `config.ts`: defaults, deep merge, and config loading.
- `rules.ts`: pure testable rule functions.
- `test/rules.test.ts`: Deno tests for all rule behavior.
- `~/.config/opencode/global-guardrails.json`: global configuration.
- `<project>/.opencode/global-guardrails.json`: optional project override,
  deep-merged over global. Treat this file as trusted code: its `linters` and
  `permissionReview` settings can name executables/models that run locally.

## Configuration

Global config is loaded at plugin setup. Edit it, then run `/reload` in
OpenCode.

Key settings:

- `promptRedaction.enabled` and `promptRedaction.rules`: ordered regex
  replacements. Each rule has `name`, JS-compatible `pattern`, optional `flags`,
  and literal `replacement`.
- `protectedPaths.enabled`, `patterns`, `exceptions`: path regexes applied to
  `read`, `edit`, and `write` permission checks. Exceptions win before denies.
- `permissionReview.enabled`: when `true`, `allow`/`ask` decisions for
  configured `actions` are reviewed by `providerID`/`modelID`. The reviewer must
  return `{"effect":"allow|ask|deny","reason":"..."}`. Invalid output is
  ignored.
- `destructiveCommands.enabled`, `effect`, `patterns`: shell regexes. Default
  `effect` is `ask`; set it to `deny` to hard-block matching commands and
  activate the shell-hook replacement.
- `linters`: extension-to-command-array map. `$FILE` is replaced with the edited
  file's path. Defaults to an empty map; `presets/deno-guardrail-linters.json`
  holds optional Deno-era defaults.
- `maxLintCommands`: per-edit ceiling on spawned lint commands.

Array settings (`patterns`, `rules`, `linters`, etc.) are replaced, not
appended, when overridden. To add one entry, repeat the existing entries you
want to keep.

## Optional Deno formatter and lint presets

The core `opencode.json` does not configure a formatter. Apply
`presets/deno-formatter.json` to enable `deno fmt $FILE` for `.ts`, `.tsx`,
`.js`, `.jsx`, `.mjs`, `.cjs`, `.mts`, `.cts`, `.json`, `.jsonc`, and `.md`
while disabling built-in Prettier, oxfmt, Biome, Ruff, and uv. `command` is an
argv array, not a shell string. OpenCode substitutes `$FILE` with the absolute
path and runs from the active project directory, keeping formatting
deterministic where `deno` is available.

Plugin lint commands are separate because OpenCode's native formatter API only
formats. The default `linters` map is empty. Merge
`presets/deno-guardrail-linters.json` into `global-guardrails.json` to enable
`deno lint` for TypeScript/JavaScript, `jq empty` for JSON syntax, and
`python3 -m py_compile` for Python syntax. With those linters, the lint runner
needs shell permission for `deno`, `jq`, and `python3`. Lint failures are
reported to the model in the tool result and also logged by the spawned
command's stderr.

## Verification

```sh
deno test --allow-read ~/.config/opencode/plugins/global-guardrails/test/rules.test.ts
deno lint ~/.config/opencode/plugins/global-guardrails
jq empty ~/.config/opencode/global-guardrails.json
jq empty ~/.config/opencode/opencode.json
jq empty ~/.config/opencode/cli.json
```

After `/reload`, check `~/.local/share/opencode/log/opencode.log` for
`[harness.global-guardrails]` errors. Expected startup is silent on success.
