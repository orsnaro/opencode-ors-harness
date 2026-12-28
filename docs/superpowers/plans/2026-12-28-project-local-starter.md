# Project-local starter implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> superpowers:subagent-driven-development or superpowers:executing-plans. Track
> steps below.

**Goal:** Make the anonymous example demonstrate how a project complements the
global harness.

**Architecture:** Use one fictional export feature across short linked Markdown
documents. Reuse the existing version 1 freeze template without adding a policy
at the repository root.

**Tech Stack:** Markdown and JSON.

**Spec:** Approved project-local comparison in this conversation. Use
`DECISIONS.md` throughout.

## Global constraints

Keep changes under `examples/project-local/` except for the root README
correction and this plan. No private details, harness edits, or changes to the
existing linter override.

## Review focus

Check anonymous content, relative links after copying, missing-policy handling,
project-only scope, and the distinction between approval and delivery.

### Task 1: Project records

- [x] In `examples/project-local/docs/project/`, add `ROADMAP.md` as the only
      progress tracker and `DECISIONS.md` as a link index. Show one approved but
      unverified export change with a next step and verification criteria.
      Correct `README.md` to use the plural.
- [x] Verify `git grep -n 'DECISION\.md' -- README.md examples/project-local`
      returns no matches.

### Task 2: Local protections

- [x] In `examples/project-local/`, mirror `templates/freeze-policy.json` at
      `.opencode/freeze-policy.json` and add `docs/CONTRACT.md` showing an
      example guarantee, consumers, and check. Clarify these are illustrative,
      not real project approvals.
- [x] Verify
      `diff -w templates/freeze-policy.json examples/project-local/.opencode/freeze-policy.json`
      is empty.

### Task 3: Handoff and adoption

- [x] Update `examples/project-local/AGENTS.md` and add
      `examples/project-local/CONTRIBUTING.md` for ownership, skill discovery,
      optional stricter approval, verification, freeze scope, and
      project-specific release rules. Update `examples/project-local/README.md`
      with safe adoption instructions.
- [x] Check local Markdown links and sample anonymity. Run
      `node --test tests/config.test.mjs` and `bash tools/check-sanitized.sh`
      expecting zero failures. Commit reviewed changes with `gc`.
