---
description: Explain how part of the codebase works now, read-only
---

<!-- Pinned from cursor/plugins pstack/skills/how/SKILL.md at bf0c7cd80abdbf7fe47b634978a7d1b4071f71a7. -->

Answer a "how does this work?" question at the level a senior engineer
onboarding to the area needs. Do not modify any files.

Topic: $ARGUMENTS

If Topic is empty, infer the subsystem or change from the most recent work in
this conversation and state the assumed scope in one sentence before starting.

Read the code yourself with read, grep, and glob. Cite file paths and line
numbers for every claim. Cover:

1. What the thing is and what it is for, in a few plain sentences.
2. The runtime flow step by step, naming key types, functions, and boundaries.
3. Ownership and layering: which module owns what, and where new code belongs.
4. Non-obvious parts: invariants, ordering constraints, edge cases.

Match detail to the size of the question.
