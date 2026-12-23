# Contract freeze starter

An advisory starter for protecting a repository's stable contracts. Applying it
is opt-in and needs explicit owner approval. It is agent guidance, not
enforcement: it does not intercept tool calls and it does not replace project
checks or owner review. It can be applied before the owner has chosen a real
contract; the starter itself declares no product guarantees.

The templates stay in `~/.config/opencode/templates/`. Copy only the policy and
the indicated sections into the project.

## Copy destinations

| Template                  | Project destination            |
| ------------------------- | ------------------------------ |
| `freeze-policy.json`      | `.opencode/freeze-policy.json` |
| `Contract freeze` section | project `AGENTS.md`            |
| `Contract` document       | `docs/CONTRACT.md`             |

Apply the policy and the section together. If the policy is missing, report it
and pause edits whose scope cannot be verified until the policy is restored.

## Policy format

Version 1 is a JSON object with `version: 1` and a `protected_paths` array:
unique, literal, normalized, repository-relative file paths. No globs,
directory-wide patterns, executables, absolute paths, backslashes, `.` or `..`
segments, or empty segments. Both sides of a rename count. List the active
policy file and the contract document themselves so neither can be edited
silently. Resolve paths from the root of the active Git worktree, not from a
current subdirectory or another checkout.

If a declared policy is missing, unreadable, invalid, or uses an unsupported
version, report it and pause the affected work; do not treat it as an empty
policy. A repository with no policy and no opt-in is not an error.

## Copy-ready project `AGENTS.md` section

```markdown
## Contract freeze

Before editing or delegating, read `.opencode/freeze-policy.json` and
`docs/CONTRACT.md` from the active Git worktree root. If the policy is missing,
unreadable, invalid, or unsupported, report it and pause edits whose scope
cannot be verified. Preserve declared guarantees. Check both sides of a rename.
Stop and ask before breaking one, writing to, deleting, or renaming a frozen
path, or weakening this policy or its checks. Continue unrelated authorized
work. Pass approved scope to coders; if more is needed they report `blocked` and
the lead asks again. Freeze approval does not override tool denies, test
protection, or required owner review. Approval covers one user request and its
named scope, including coder handoffs within that scope. Ask again for a
separate request or expanded scope.
```

## Copy-ready `docs/CONTRACT.md`

```markdown
# Contract

No product contracts are declared yet.
```

When the owner chooses a real contract, add the guarantee, its consumers, and
its verification in the same change. Verification belongs in the project's
existing test suite or CI so a merge-time break is caught without relying on
agent memory.

## Safe adoption

1. Apply only with explicit owner approval; doing nothing is always valid.
2. Keep existing policy, contract documents, and instructions. Append the
   `Contract freeze` section only if no equivalent rule exists; when an
   equivalent exists, reuse it and skip this starter.
3. If the project already has a contract document at another path, replace the
   default `docs/CONTRACT.md` entry in the copied policy and its reference in
   `AGENTS.md` with that path.
4. Treat conflicts as an onboarding question for the owner, not as a reason to
   replace or delete existing files.
5. Apply once per repository. Repeating the application is a no-op.

Until real checks are configured and verified, describe the repository as
advisory: the policy and documents guide agents, while existing project checks
and owner review provide enforcement.
