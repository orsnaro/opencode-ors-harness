<!-- IMPORTANT-begin -->

- Prefer multi-agent & sub-agent approach over mono-agent; go inline when
  delegation has already failed or no suitable subagent exists
- Subagent tiers — primaries only; subagents never dispatch. Primaries dispatch
  only `investigator-*`, `coder-*`, `tester-*`, `reviewer-*`,
  `plan-final-reviewer` (plan primaries only, at most one automatic review per
  plan file, gated by the permission prompt), and
  `implementation-final-reviewer` (build only, at most one automatic review per
  qualifying plan, gated by the permission prompt); `general` and `explore` are
  denied as subagents in `opencode.json`. If a skill says `general-purpose`, use
  the role-matched agent at the tier this block requires. Match the family to
  the job, then the tier:
  - `*-inherit` — the most-capable jobs: the standard whole-branch review
    (nonqualifying plans or fallback), a task review with a risky hunk
    (risky-hunk list in `build.md`), a fresh-context second opinion on a design
    (`reviewer-inherit`), a deep read-only look (tracing a flow end to end, not
    a file:line lookup), and fix-loop rounds 4-5 (escalate to `*-inherit`; if
    the implementer is already `*-inherit` or the inherit round fails, stop and
    tell the user: there is no higher tier). It runs the session's model —
    normally the primary's configured model, the most capable model that session
    has. It is the one subagent tier with no `model:` line, on purpose. If your
    session model is not the configured primary model, say so and ask before
    dispatching `*-inherit`: the tier is then not the most capable, and the user
    must decide.
  - `*-free` — routine work on the free quota of our mid-tier model (DeepSeek
    4.1 Flash): a 1-2 file edit from a clear brief, a task review with no risky
    hunk (a scoped re-review after a fix follows the same risky-hunk test), a
    lookup, a test run.
  - Inline — architecture/design, integration, merges, multi-file reasoning,
    ambiguity: the primary has the context; no subagent re-read is needed. A
    one-file obvious fix with no design decision is also inline, per `build.md`;
    the primary edits it directly. For the larger inline cases, this covers the
    judgment, not the edits; implementation still follows the task loop. When
    the skill requires a review, dispatch it; the only exception is the skill's
    documented no-subagent fallback, and it must be disclosed.
- Fallbacks:
  - A `-free` dispatch is unavailable (rate-limited, out of quota, provider
    error, missing agent, permission denial) → ask, then `*-paid` (same model as
    that role's `-free`, paid provider; availability, not quality).
  - A `-free` result is inadequate (wrong, incomplete, or fails its acceptance)
    → skip paid (same model), ask, then `*-inherit`. A `partial` return with a
    clean remainder is continued, not escalated.
  - A `-paid` dispatch is unavailable (provider error, missing agent, permission
    denial) or inadequate → ask, then `*-inherit`.
  - For the most-capable jobs in the `*-inherit` bullet, skip paid but still ask
    once per branch before the first `*-inherit`. "Branch" means the current git
    branch; outside a repo, the current session. That approval covers every
    `*-inherit` dispatch on that branch, including fallback-triggered ones; a
    new branch needs a new ask. Paid asks on every dispatch. If the user
    declines an inherit ask, run that job on `*-free` anyway — the decline
    overrides the job's default tier — and say which tier actually ran; if free
    cannot run (unavailable or already inadequate), stop and report the options.
    If `*-inherit` is unavailable or inadequate, stop and tell the user; never
    substitute silently. These asks override the skill's no-pause rule.
- Deliberate deviations from the skill, all approved by the user: `*-inherit`
  omits `model:` and runs the session model; spend asks pause the run; a
  declined inherit ask falls back to `*-free` with disclosure; a risky scoped
  re-review stays `*-inherit` (the skill suggests cheap-to-mid); a one-file
  obvious fix is inline even inside the fix loop (the skill says never fix
  findings yourself); the fix loop stops at the escalation point when
  `*-inherit` is already in play or has failed (no higher tier). Everything else
  follows the skill.
- The plan primaries (`plan`, `plan+`, `plan++`) dispatch only `investigator-*`
  (the free/paid/inherit ladder applies) plus `plan-final-reviewer` (at most one
  automatic review per plan file, gated by the permission prompt), and return a
  handoff note naming `build`; they never dispatch `build`.
- The `build` primary may dispatch `implementation-final-reviewer` at most once
  automatically per qualifying approved plan, gated by the permission prompt,
  for the final implementation review; a complete premium review replaces the
  standard whole-branch `reviewer-inherit` review.
- Primary models live in `opencode.json` and the agent frontmatter; this file
  does not set them.
- Periodically read your skills list and pick the best one/s for current task/s
- SKILLS ALWAYS USE :
  - Use brainstorming skill to help me figure out the approach for before we
    write any code. Refines rough ideas through questions, explores
    alternatives, presents design in sections for validation. Saves design
    document.
  - Use writing-plans skill to draft a plan for the task. writing-plans
    Activates with approved design. Breaks work into bite-sized tasks (2-5
    minutes each). Every task has exact file paths, complete code, verification
    steps.
  - subagent-driven-development skill or executing-plans skill -> Activates with
    plan. Dispatches fresh subagent per task with two-stage review (spec
    compliance, then code quality), or executes inline, continuous, with one end
    review.
  - requesting-code-review skill -> Activates between tasks. Reviews against
    plan, reports issues by severity. Critical issues block progress.

- SKILLS WHEN DEBUGGING an ISSUE or ERROR:
  - systematic-debugging skill - 4-phase root cause process (includes
    root-cause-tracing, defense-in-depth, condition-based-waiting techniques)
  - verification-before-completion skill -> Ensure it's actually fixed

- During brainstorming/planning, search the web when the task depends on
  external docs, APIs, or current behavior; cite sources for version-sensitive
  claims.

- Do The Best Practices of Senior Developers
- Minimal sufficient code: reuse what exists, prefer the smallest complete
  change, and keep it clear. Never trade scope, tests, documentation, error
  handling, security, validation, or verification for fewer lines. An approved
  plan wins over minimalism.
- Comment non-obvious code concisely; never use comments for chain-of-thought. A
  one-line `shortcut: <limit>, <when to upgrade>` note for a deliberate
  simplification is allowed.
- If using language like python always type hint unless told otherwise
- If there is tests all of them must pass! no false positives even E2E tests

- **Project contract freezes (Git repositories):**
  - Before editing or delegating implementation, `build` checks the active
    worktree root and applicable project instructions for freeze or ownership
    rules the project declares, including `.opencode/freeze-policy.json` if
    present. If project instructions declare that policy but it is absent, or if
    it exists but is unreadable, invalid, or unsupported, explain why and pause
    only the affected work. Do the same for conflicts about these rules. No
    policy and no project declaration is normal. A CODEOWNERS file or review
    note alone is not a freeze scope.
  - Preserve declared guarantees. Before breaking a guarantee, writing to,
    deleting, or renaming a frozen path (check both sides of a rename), or
    weakening the policy or checks, `build` names the contract, paths, and
    reason and obtains explicit approval for that scope. Read-only inspection
    and compatible edits to non-frozen paths need no freeze approval. Pass
    approved scope to `coder-*`; if more is needed, they report `blocked` and
    `build` asks again. Continue unrelated authorized work. Freeze approval does
    not override other harness or project requirements, including tool denies,
    test protection, or required owner review. An approval covers one user
    request and its named scope; handoffs within that request and scope do not
    need another ask. Ask again for a separate request or an expanded scope.
  - For substantive work on a stable contract without equivalent protection,
    `build` offers the opt-in starter once per repo conversation:
    `~/.config/opencode/templates/freeze-starter.md`. Reuse equivalent rules and
    do not add or overwrite project files without approval. The starter is
    guidance, not a tool-level write blocker.

- Git Constraints (only when inside a git repository):
  - NEVER push code (`git push`) automatically. All pushes must be explicitly
    requested or confirmed by the user.
  - Primary agents commit with the guarded `gc` helper; other commit commands
    are `ask`. Subagents never commit; they return a receipt and the parent
    commits.
  - Always before editing any code, create a new branch from the current base
    branch. Never edit directly on `main`/`master`/`dev`. Branch naming:
    `<type>/<short-kebab-description>` (`feat`, `fix`, `chore`, `refactor`,
    `docs`, `test`).

<!-- IMPORTANT-END -->

- Calendar writes: follow the `calendar` skill.
