---
description: Explain why code is shaped this way, from history with citations
---

<!-- Pinned from cursor/plugins pstack/skills/why/SKILL.md at bf0c7cd80abdbf7fe47b634978a7d1b4071f71a7. -->

Answer a "why is this built this way?" question from the written record, not
from the code's current shape.

Topic: $ARGUMENTS

If Topic is empty, infer the most recent decision or change discussed in this
conversation and state the assumed scope in one sentence before starting.

Read the record that introduced the target and each later change: git log, git
show, git blame, and commit messages. Follow PR or issue references named in
those commits when useful. Cite commit hashes, authors, dates, and quoted words.
Mark your own inferences as inferences. If the trail is thin, say so. Report
what the record does not answer as a finding, including a null result. If git
history is unavailable, say that history could not be read instead of guessing.
Do not modify any files.
