# Project-local example

The global harness defines how agents work. This starter shows what one project
adds: local checks, decisions, handoffs, and release rules.

## Follow one change

Start with **E1 — Add a status column to CSV exports** in the
[roadmap](docs/project/ROADMAP.md). The design is approved, but nobody has
verified the change yet. The [decision index](docs/project/DECISIONS.md) points
to the [contract](docs/CONTRACT.md): an existing importer depends on column
order. Appending `status` preserves that guarantee. Inserting it between `id`
and `name` requires explicit approval.

[AGENTS.md](AGENTS.md) explains who updates those records.
[CONTRIBUTING.md](CONTRIBUTING.md) covers review and release.

## Try it in a disposable project

From the harness root, create a separate Git repository so the freeze checks use
the example's own `.opencode/` policy:

```sh
project=$(mktemp -d) &&
  cp -R examples/project-local/. "$project/" &&
  git init -q "$project" &&
  cd "$project"
```

Open OpenCode there and ask, “What’s the next step for E1, and which change
would need approval?” No application or importer is included.

## Adapt it to an existing project

- Merge relevant instructions instead of overwriting existing files. Replace the
  example records, build commands, and release flow with your own.
- Adopt the [freeze policy](.opencode/freeze-policy.json), contract, and
  matching instructions together only with owner approval. Reuse equivalent
  protections if present. The policy guides agents; it does not block tools.
- The [guardrail override](.opencode/global-guardrails.json) uses Deno to check
  Markdown and limits linting to one command. Adapt it to your tools. It does
  not relax secret or destructive-command protections.
- For stricter review, a project can require a separate yes or no before each
  premium final review, in addition to the normal permission prompt.
