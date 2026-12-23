# Project Conventions

This file is a generic template for project-local instructions. Copy it into a
project and replace the placeholders with that project's real conventions.

## Build and test

- Build: `<add the project build command>`
- Test: `<add the project test command>`
- Format: `<add the project formatter command>`

## Working agreements

- Read this file together with the global harness `AGENTS.md`; project rules
  layer on top of global rules for work in this directory.
- Keep edits small, explain non-obvious decisions in code comments, and add
  tests for new behavior.
- Never commit credentials, local key files, or environment values. Use
  environment variables, local files, or a credential manager.

## Contract freeze (optional)

If the project declares a freeze policy in `.opencode/freeze-policy.json`, read
it before editing and ask before changing a protected path or guarantee.
Otherwise normal review and testing rules apply.
