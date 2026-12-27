# Backup reliability implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> superpowers:subagent-driven-development or superpowers:executing-plans. Track
> steps below.

**Goal:** Fix the nine repository audit findings without changing the installed
harness.

**Architecture:** Extend existing shell checks in place. Prefer exact link
targets over a new ownership database, and Git’s trailer parser over custom
parsing.

**Tech Stack:** Bash, Git, existing Unix tools and jq.

**Spec:** Approved audit in this conversation: minimal changes, preserve
unmanaged files and recovery state, no harness edits.

## Global constraints

No new dependencies, live configuration changes, or edits to backed-up
components. Use temporary homes and isolated Git configuration for tests.

## Review focus

Source aliases must not move files; unrelated broken links must survive; failed
Git operations must preserve recovery state; incomplete scans must fail without
revealing contents; partial names and body text must not satisfy verification.

### Task 1: Installer safety

- [x] In `tests/install.test.sh`, exercise an aliased parent, stale and foreign
      links, failed Git reads and locked config writes. Assert failure before
      mutation, `[[ -L "$foreign" ]]` and
      `[[ -f "$STATE_DIR/hooks-path.previous" ]]` after errors.
- [x] Run `bash tests/install.test.sh` to reproduce. In `install.sh`, check
      aliases in preflight, handle only exact dangling targets in managed slots,
      distinguish missing settings from errors, and restore Git configuration
      before unlinking. Document behavior in `docs/setup.md`.
- [x] Rerun for `all install checks passed`; commit with `gc`.

### Task 2: Private, complete scans

- [x] In `tests/sanitize.test.sh`, simulate failed discovery and matching lines
      containing a harmless marker. Require nonzero status and
      `[[ "$output" != *MARKER* ]]`.
- [x] Reproduce with `bash tests/sanitize.test.sh`; update
      `tools/check-sanitized.sh` to check enumeration and read errors, reporting
      locations rather than content.
- [x] Rerun for `all sanitize checks passed`; commit with `gc`.

### Task 3: Verification accuracy

- [x] Add a body-only version line to a fixture in `tests/version.test.sh`;
      require `[[ $STATUS -eq 1 ]]`. Check that a fixture with only `plan++`
      cannot satisfy `plan+` or `plan`, and that description text cannot satisfy
      names.
- [x] Reproduce with `bash tests/version.test.sh` and local smoke fixtures. Use
      Git trailer output in `tools/check-version-trailer.sh` and exact
      registration names in `tests/docker-smoke.sh`. List jq in `docs/setup.md`.
- [x] Verify both fixtures and `bash tests/run.sh`
      (`all repository checks passed`); commit with `gc`. Report live Docker
      coverage separately.

<!-- final-implementation-review: status=REVISE at=2026-12-27T23:16:22Z -->
