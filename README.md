# opencode-ors-harness

Public, sanitized, installable backup of an OpenCode harness: agents, workflows,
routing, permissions, skills, commands, plugins, templates, hooks, and TUI
preferences, with no personal data, credentials, private endpoints, or
machine-specific paths.

## Design

Release 1 targets OpenCode only. The repository is designed to be installed with
`./install.sh`, updated with `git pull && ./install.sh`, and managed item by
item with backups rather than wholesale directory replacement. Credentials are
never committed; they come from environment variables, local user files, or
`/connect`. See `.env.example` for the expected environment variable names.

## Version stamp

The verified OpenCode version and interface are recorded in
[docs/opencode-version.md](docs/opencode-version.md). Every commit carries the
`OpenCode-Version: 2.6.4 (TUI)` trailer.

## Status

Initial bootstrap; complete documentation is added as the repository grows.
