# Project Conventions

These instructions complement the global harness. They grant no additional
permissions. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for review and release.

## Progress and handoff

- Before substantive work, read [ROADMAP.md](docs/project/ROADMAP.md) for the
  current item and follow [DECISIONS.md](docs/project/DECISIONS.md) to the
  relevant design or contract. Refer to the item by ID and title.
- Planners hand the approved plan, proposed changes, and open questions to
  `build`. Subagents report to their primary. Only `build` publishes changes to
  the shared project records after re-reading them and resolving conflicts with
  the owner.
- Update the roadmap when status, blockers, or next steps change. Record
  verification evidence at handoff. Link new decisions in the index without
  duplicating progress there. If blocked, report what remains unsaved.

## Build and test

- Build: `<add the project build command>`
- Test: `<add the project test command>`
- Format: `<add the project formatter command>`

## Working agreements

- Check for a relevant project skill before starting specialized work. For
  example, use the project's accessibility skill for a new form. Finding a
  candidate skill is not permission to install it.
- Keep edits small, explain non-obvious decisions in code comments, and add
  tests for new behavior.
- Never commit credentials, local key files, or environment values. Use
  environment variables, local files, or a credential manager.

## Contract freeze

Before editing or delegating, read
[.opencode/freeze-policy.json](.opencode/freeze-policy.json) and
[the contract](docs/CONTRACT.md) from the active worktree root. If either is
missing, unreadable, invalid, or unsupported, pause affected work and report the
problem. Continue unrelated authorized work.

Ask the owner before editing, deleting, or renaming a protected path, breaking a
guarantee, or weakening its checks. Check both sides of a rename. Name the
contract, paths, and reason. Pass only the approved scope to coders. Ask again
for a new request or wider scope. Approval does not waive other protections.
