# Project-local example

This directory is a fully anonymous example of project-local configuration for
the harness. It demonstrates two layers that OpenCode resolves for a project:

1. `AGENTS.md` adds project conventions on top of the global harness
   instructions.
2. `.opencode/global-guardrails.json` overrides guardrail settings for this
   project only. Here it replaces the markdown linter command and lowers
   `maxLintCommands` to `1`; it does not loosen secret or destructive-command
   protections.

## Try it in a disposable project

Copy the example into a new project directory, then edit the placeholders in
`AGENTS.md` for that project:

```sh
mkdir -p example-project
cp -R examples/project-local/. example-project/
```

Open OpenCode from that directory and confirm that both the global and project
instructions apply. The example contains no real project name, endpoint, account
identifier, domain, path, or attribution; replace the placeholders with your own
project details.
