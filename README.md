# opencode-ors-harness

This is my OpenCode setup for keeping AI-assisted development affordable and
easy to review. The harness is the layer around the model: it decides which
agent handles a task, when to ask me for approval, and what to check before
calling the work done. 

> note: I might Switch from OpenCode  to any better
_not-bound-to-specific-llm_ tool at anytime! guess what this backup repo will 
still help me too!

I’m still refining this workflow. It’s one approach that works for me, not the
only right way to use OpenCode. Take what fits your projects.

I use this **general-purpose harness across projects**. It leans a little toward
backend and full-stack engineering, but only the shared workflow lives in my
global setup. I keep specialized skills and agent instructions in the projects
that need them. For example, a frontend project can add skills for its design
system and accessibility checks without loading them into every backend task.

**The local/per-project harness should complement the global one, not compete
with it.** It should define when agents read and update project documents and
who approves changes. In the [project-local example](examples/project-local/),
`DECISIONS.md` points to the reasons behind decisions, while `ROADMAP.md` tracks
priorities, progress, and what comes next.

> [!WARNING]
> **If you can afford to run a flagship model all the time to do all the work,
> this harness is probably overkill.** A simpler setup may work better
> _(although some might call this a fairly simple setup)_.
>
> **Start gradually if you can.** Do the work manually first. Then let an agent
> handle one step at a time, with your approval. As you learn how routing,
> permissions, and hooks work, move to checking only at key points. Eventually,
> you might let the whole workflow run and review the result at the end.

An automatic transmission shifts gears for you. It doesn’t decide where to go or
when to brake. That’s how I think about coding agents, too.

**You run the AI, not the other way around.** Whether you stay in the loop at
every step or review the work at the end, you still set the goal, check the
result, and decide what ships.

## How I choose models

Astra is my current default, but it isn’t always the best. The lead changes
often. I’m usually happy with the latest flagship from Kimi, Astra, Fable, Opus,
or Gemini (Neon or higher). I choose based on what’s working best on my tasks,
which model I prefer working with, and **cost per successful task**, including
retries. Time per task is my last tie-breaker.

I spend more reasoning effort on **deciding what to build and reviewing the
result**. Once the plan is clear, a faster, cheaper model can often write the
code just as well. In my experience, **DeepSeek 4.1 Flash at Max** is a strong
implementer _-currently at early 2027-_. It costs very little, sometimes nothing. I wouldn’t rely on it to
design the solution, plan the work, or give the final sign-off/review.

## Why I keep a human in the loop

I keep one agent editing at a time so I can follow the diff and check the
result.

Building this is how I’m learning what I can trust agents to do. With more
confidence or a bigger credit budget, I might let agents run full coding loops
in parallel, each in its own Git worktree, without waiting for me. For now, that
costs more and leaves me with more changes to untangle and verify at once.

## Who does what?

**Primary agents** are the ones I talk to:

| Agent              | Job                                                                               |
| ------------------ | --------------------------------------------------------------------------------- |
| `chatter`          | Researches and answers questions without editing files.                           |
| `plan`             | Explores the code and writes a plan using Astra at High.                          |
| `plan+` / `plan++` | Same planning role, using Astra at X High or Max, respectively.                   |
| `build`            | Splits up the work, delegates edits, integrates changes, and verifies the result. |

**Subagents** get a narrower job. An `investigator` traces code, a `coder` edits
one or two files, a `tester` runs existing tests, and a `reviewer` checks the
diff. For risky changes, I use the stronger session model for review. Two
optional specialists, `plan-final-reviewer` and `implementation-final-reviewer`,
check the finished plan or implementation with my approval.
[Agent definitions](agents/)

## How the handoff works

1. **Plan.** I agree on the approach with a planning agent, then take the
   approved plan to `build`. The planner doesn’t start coding.
2. **Delegate.** `build` gives each subagent one job, the files it can touch,
   how to check the result, and when to stop. Subagents report back to `build`
   rather than assigning work to each other.
3. **Return a structured report.** Each role has a required format. Here’s an
   example [coder receipt](agents/coder-free.md#output-receipt):

   ```text
   status: done
   install.sh:118-121 — Reject destinations that alias source files
   check: bash tests/install.test.sh → all install checks passed
   next: review
   ```

   Investigators report locations and search scope. Testers list the
   environment, commands, counts, blockers, and verdict. Reviewers return
   severity-ranked findings and a verdict. **`done` means the assignment
   finished**, not that tests passed or a reviewer approved the change.
4. **[Validate and repeat](agents/build.md#validating-returns).** For `partial`,
   `build` delegates only the remaining work. For `blocked`, it resolves the
   missing input first. A code change with `check: none` goes to a tester.
   `build` asks once for a corrected report if the format is wrong, then checks
   the combined result before reporting back to me.

## What gets checked, and when?

**The harness doesn’t sandbox agents.** Hooks and permissions limit what agents
can do, but they don’t isolate them from your machine. I may add sandboxing
later.

- **[OpenCode hooks](plugins/global-guardrails/README.md)** redact likely
  secrets in prompts, block protected file access, and ask before destructive
  shell commands by default. After edits, they report configured lint failures.
- **[Git hooks](docs/setup.md#git-hooks)** are opt-in but apply globally across
  repositories. `pre-commit` scans staged changes and `pre-push` scans outgoing
  history and can block direct pushes to `main`. If a required scan fails or
  can’t run, the hook blocks the commit or push. `commit-msg` checks the version
  trailer.
- **[Guarded commits](SECURITY.md#fail-closed-repository-gates)** use `gc`,
  which refuses commits on `main`, `master`, and `dev` and rejects protected
  files such as private keys.
- **[Secret handling](SECURITY.md#secret-handling)** starts with keeping
  credentials out of the repository. I recommend a secrets manager such as
  Bitwarden Secrets Manager. It’s optional and isn’t bundled with the harness.
  Redaction and scanning are a safety net, not a substitute for secure storage.
- **[Contract freeze](templates/freeze-starter.md)** is a project rule, not a
  hook. Before editing a frozen path or breaking a declared guarantee, `build`
  must name the contract, affected files, and reason, then get my explicit
  approval. It can still inspect the code and work on unrelated files.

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
conflicts before scheduling and [Hex](skills/hex/SKILL.md) for local dictation
and transcripts.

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

> [!NOTE]
> This README covers the main approach and a few key decisions. It’s not a
> complete guide to everything in the harness.
