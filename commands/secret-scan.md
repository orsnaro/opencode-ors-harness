---
description: Manual offline gitleaks scan (redacted) for the current repo + config dir
---

Manual offline secret scan (gitleaks, values redacted). Never use
`git commit --no-verify` or `git push --no-verify`: the global gitleaks hooks
are the gate.

!`bash "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/hooks/manual-scan.sh" 2>&1`

Rules: findings inside the current repository block — stop and ask me before
committing or pushing. Findings under `~/.config/opencode` are warnings only. If
the scan reports `BLOCKED` or `FINDINGS`, do not commit, push, or work around
the hook.
