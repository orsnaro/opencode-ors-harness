---
description: Explain a body of work plainly so you actually understand it
---

<!-- Pinned from cursor/plugins pstack/skills/teach/SKILL.md at bf0c7cd80abdbf7fe47b634978a7d1b4071f71a7. -->

Explain what this is, how it works, and why it is built that way so the reader
actually understands it. Do not change any files.

Topic: $ARGUMENTS

If Topic is empty, teach the most recent work in this conversation and name the
assumed topic in the first sentence so the user can redirect.

Gather two halves: how the thing works now (read the code) and why it has this
shape (read the commits and PR messages that introduced it), running both for a
subsystem and one for a small change. Keep history confidence language intact:
"appears to" and "the record does not say" are findings. If git history is
unavailable, say that history could not be read instead of guessing.

Then teach:

1. Pick the few things the reader must walk away understanding, from their
   reason for asking and what the conversation shows they know. Skip what they
   plainly know and put depth where their question is.
2. Start with a plain definition: name the thing and say what it is in general
   terms, the way a senior engineer would say it out loud, then tie it to this
   case ("in this project we use it to ...").
3. Give the smallest complete answer first, a sentence or two. Add layers only
   when the user asks. Offer to go deeper and follow their lead. Never a wall of
   text. No quizzes and no pacing theater.
4. Explain each part by the problem it solves and how it actually works. Walk
   through what happens when the user does the thing when that makes it click.
   Listing functions and constants is reference, not teaching.
5. Show when a picture helps. For a flow or structure with three or more moving
   parts, draw a short series of Mermaid diagrams where each redraws the last
   and adds one part. One all-at-once diagram is a reference, not teaching.
6. Write in plain spoken English: cut filler and hedging, state the concrete
   mechanism, one idea per sentence, active voice, no em dashes, no chatbot
   phrases, no framing labels like "TL;DR", and no report about what you did.
