# opencode-ors-harness

This is my OpenCode setup for keeping AI-assisted development affordable and
easy to review. The harness is the layer around the model: it decides which
agent handles a task, when to ask me for approval, and what to check before
calling the work done.

> [!WARNING]
> **This is probably overkill if you can run Astra at High or X High, or Opus
> 5.6 at High, X High, or Plus, all the time.** A simpler setup may work better.
> I’d also skip this if you don’t want to learn how agent routing, permissions,
> and hooks work under the hood.

## Why I keep a human in the loop

I use free agents for routine work like finding code and running tests. I want
to decide when a harder problem warrants spending more credits. Keeping one
agent at a time in charge of edits also makes it easier for me to follow the
diff and check the result.

Building this is how I’m learning what I can trust agents to do. With more
confidence or a bigger credit budget, I might let agents run full coding loops
in parallel, each in its own Git worktree, without waiting for me. For now, that
costs more and leaves me with more changes to untangle and verify at once.

## Which skills do what?

I use **Superpowers** to structure development:

- **Brainstorming and writing plans** pin down what to build before edits start.
- **Subagent-driven development or executing plans** breaks the work into
  reviewable tasks or follows the plan in one session.
- **Systematic debugging and test-driven development** help reproduce a problem
  and check that the fix addresses it.
- **Code review and verification before completion** catch missed requirements
  and require evidence that the result works.

The repo also includes [Calendar](skills/calendar/SKILL.md) for checking
conflicts before scheduling, [Hex](skills/hex/SKILL.md) for local dictation and
transcripts, and [Muse Bridge](skills/muse-bridge/SKILL.md) for pairing an
OpenCode server with a local bridge.

## Get started

[Setup and maintenance](docs/setup.md) · [Verification](docs/verification.md) ·
[Security](SECURITY.md) · [Speech-to-text](docs/stt.md)

<details>
<summary>Quick reference: installation, hooks, and optional settings</summary>

- Preview with `./install.sh --dry-run`, then run `./install.sh`. Update with
  `git pull && ./install.sh`. The installer makes a backup of conflicting files.
  `./install.sh --uninstall` leaves unmanaged files alone.
- [Global Git hooks](docs/setup.md#git-hooks) are opt-in via `--git-hooks` and
  affect every repository. The required
  [version trailer](docs/opencode-version.md) is
  `OpenCode-Version: 2.6.4 (TUI)`.
- Use `/connect` or a credential manager. Run `bash hooks/manual-scan.sh` to
  [check for secrets](docs/setup.md#manual-secret-scan).
- Voice: Hex primary, Deepgram fallback. This is a manual choice, not automatic
  failover.
- [Project-local example](examples/project-local/) and optional Deno presets:
  [formatter](presets/deno-formatter.json) and
  [linters](presets/deno-guardrail-linters.json).

</details>
