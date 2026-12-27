#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
expect_status() {
  local want=$1 label=$2; shift 2
  local got=0
  "$@" >/dev/null 2>&1 || got=$?
  [[ $got -eq $want ]] || fail "$label: expected $want, got $got"
}

export GIT_CONFIG_GLOBAL="$tmp/gitconfig"
export GIT_CONFIG_NOSYSTEM=1
: > "$GIT_CONFIG_GLOBAL"

setup_env() {
  local name=$1
  export HOME="$tmp/$name"
  mkdir -p "$HOME"
  : > "$GIT_CONFIG_GLOBAL"
  unset XDG_CONFIG_HOME XDG_STATE_HOME
  CONFIG_DIR="$HOME/.config/opencode"
  STATE_DIR="$HOME/.local/state/opencode-ors-harness"
  BIN_DIR="$HOME/.local/bin"
  HOOKS_DIR="$CONFIG_DIR/hooks"
}

# Bad flags / help.
setup_env "flags"
expect_status 2 "unknown flag" bash "$ROOT/install.sh" --bogus
expect_status 2 "uninstall + git-hooks" bash "$ROOT/install.sh" --uninstall --git-hooks
bash "$ROOT/install.sh" --help | grep -q '^Usage:' || fail "help output"

# Dry-run creates nothing and shows planned links.
setup_env "dry run home"
out=$(bash "$ROOT/install.sh" --dry-run)
[[ ! -e "$CONFIG_DIR" ]] || fail "dry-run created config dir"
[[ ! -e "$STATE_DIR" ]] || fail "dry-run created state dir"
[[ ! -e "$BIN_DIR" ]] || fail "dry-run created bin dir"
grep -q '^LINK ' <<< "$out" || fail "dry-run LINK line"
grep -q "$HOME/.config/opencode/opencode.json" <<< "$out" || fail "dry-run target"

# Fresh install with space in HOME; unmanaged files survive; rerun is idempotent.
setup_env "fresh home"
mkdir -p "$CONFIG_DIR/agents" "$CONFIG_DIR/commands" "$CONFIG_DIR/skills/unmanaged" "$CONFIG_DIR/plugins/unmanaged"
printf 'keep\n' > "$CONFIG_DIR/agents/unmanaged.md"
printf 'keep\n' > "$CONFIG_DIR/commands/unmanaged.md"
printf 'keep\n' > "$CONFIG_DIR/skills/unmanaged/SKILL.md"
printf 'keep\n' > "$CONFIG_DIR/plugins/unmanaged/file.txt"
printf 'profile\n' > "$HOME/.bashrc"
bash "$ROOT/install.sh" >/dev/null
for p in \
  "$CONFIG_DIR/opencode.json" \
  "$CONFIG_DIR/cli.json" \
  "$CONFIG_DIR/AGENTS.md" \
  "$CONFIG_DIR/global-guardrails.json" \
  "$CONFIG_DIR/agents/build.md" \
  "$CONFIG_DIR/commands/bro.md" \
  "$CONFIG_DIR/skills/calendar" \
  "$CONFIG_DIR/plugins/deepgram-flux-voice" \
  "$CONFIG_DIR/templates/freeze-policy.json" \
  "$CONFIG_DIR/scripts/brainstorm-start.sh" \
  "$CONFIG_DIR/hooks/pre-commit" \
  "$BIN_DIR/gc"; do
  [[ -L "$p" ]] || fail "missing symlink $p"
done
[[ -x "$BIN_DIR/gc" ]] || fail "gc not executable"
[[ "$(cat "$CONFIG_DIR/agents/unmanaged.md")" == keep ]] || fail "unmanaged agent lost"
[[ "$(cat "$CONFIG_DIR/commands/unmanaged.md")" == keep ]] || fail "unmanaged command lost"
[[ "$(cat "$CONFIG_DIR/skills/unmanaged/SKILL.md")" == keep ]] || fail "unmanaged skill lost"
[[ "$(cat "$CONFIG_DIR/plugins/unmanaged/file.txt")" == keep ]] || fail "unmanaged plugin lost"
[[ "$(cat "$HOME/.bashrc")" == profile ]] || fail "shell profile edited"
[[ ! -e "$HOME/.profile" && ! -e "$HOME/.zshrc" ]] || fail "shell profile created"
before_backups=$(find "$STATE_DIR/backups" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l || true)
out2=$(bash "$ROOT/install.sh")
grep -q '^SKIP ' <<< "$out2" || fail "rerun SKIP"
after_backups=$(find "$STATE_DIR/backups" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l || true)
[[ "$before_backups" == "$after_backups" ]] || fail "rerun created backup"

# Dry-run uninstall leaves links in place.
out=$(bash "$ROOT/install.sh" --uninstall --dry-run)
grep -q '^UNLINK ' <<< "$out" || fail "uninstall dry-run UNLINK"
[[ -L "$CONFIG_DIR/opencode.json" ]] || fail "uninstall dry-run removed link"

# Conflict backup preserves content and dir mode 700.
setup_env "conflict home"
mkdir -p "$CONFIG_DIR"
printf 'existing config\n' > "$CONFIG_DIR/opencode.json"
printf 'keep\n' > "$CONFIG_DIR/agents-unmanaged"
bash "$ROOT/install.sh" >/dev/null
[[ -L "$CONFIG_DIR/opencode.json" ]] || fail "conflict not relinked"
backup_file=$(find "$STATE_DIR/backups" -type f -name opencode.json | head -1)
[[ -n "$backup_file" ]] || fail "conflict backup missing"
[[ "$(cat "$backup_file")" == "existing config" ]] || fail "conflict backup content"
backup_dir=$(find "$STATE_DIR/backups" -mindepth 1 -maxdepth 1 -type d | head -1)
[[ $(stat -c '%a' "$backup_dir") == 700 ]] || fail "backup mode"
[[ "$(cat "$CONFIG_DIR/agents-unmanaged")" == keep ]] || fail "unmanaged sibling"

# XDG overrides.
export XDG_CONFIG_HOME="$tmp/xdg config"
export XDG_STATE_HOME="$tmp/xdg state"
CONFIG_DIR="$XDG_CONFIG_HOME/opencode"
STATE_DIR="$XDG_STATE_HOME/opencode-ors-harness"
BIN_DIR="$HOME/.local/bin"
out=$(bash "$ROOT/install.sh" --dry-run)
grep -Fq "$CONFIG_DIR/opencode.json" <<< "$out" || fail "XDG dry-run target"
unset XDG_CONFIG_HOME XDG_STATE_HOME

# --git-hooks saves/restores a previous path, uninstall removes only owned links.
setup_env "hooks home"
prev="/tmp/custom hooks"
git config --global core.hooksPath "$prev"
mkdir -p "$CONFIG_DIR/agents"
printf 'keep\n' > "$CONFIG_DIR/agents/mine.md"
bash "$ROOT/install.sh" --git-hooks >/dev/null
[[ "$(git config --global --get core.hooksPath)" == "$CONFIG_DIR/hooks" ]] || fail "hooksPath set"
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == "$prev" ]] || fail "hooksPath previous saved"
rm -f "$CONFIG_DIR/agents/build.md"
printf 'mine\n' > "$CONFIG_DIR/agents/build.md"
out=$(bash "$ROOT/install.sh" --uninstall)
grep -q '^SKIP ' <<< "$out" || fail "uninstall non-owned SKIP"
[[ "$(cat "$CONFIG_DIR/agents/build.md")" == mine ]] || fail "uninstall removed non-owned file"
[[ "$(cat "$CONFIG_DIR/agents/mine.md")" == keep ]] || fail "uninstall lost unmanaged"
[[ -L "$CONFIG_DIR/opencode.json" ]] && fail "uninstall left owned link"
[[ ! -e "$STATE_DIR/hooks-path.previous" ]] || fail "uninstall left hooks state"
[[ "$(git config --global --get core.hooksPath)" == "$prev" ]] || fail "hooksPath not restored"
[[ -d "$STATE_DIR/backups" ]] || true

# Previously unset hooksPath restores to unset.
setup_env "unset hooks"
bash "$ROOT/install.sh" --git-hooks >/dev/null
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == unset ]] || fail "unset previous saved"
bash "$ROOT/install.sh" --uninstall >/dev/null
if git config --global --get core.hooksPath >/dev/null 2>&1; then fail "hooksPath not unset"; fi

# User-changed hooksPath is not overwritten.
setup_env "changed hooks"
bash "$ROOT/install.sh" --git-hooks >/dev/null
git config --global core.hooksPath /user/changed
out=$(bash "$ROOT/install.sh" --uninstall)
grep -q '^SKIP core.hooksPath' <<< "$out" || fail "changed hooksPath not reported"
[[ "$(git config --global --get core.hooksPath)" == /user/changed ]] || fail "changed hooksPath overwritten"
[[ ! -L "$CONFIG_DIR/opencode.json" ]] || fail "changed-hooks uninstall left link"

# Aliased destination parent must fail before moving source files.
setup_env "alias home"
alias_root="$tmp/alias-repo"
mkdir -p "$alias_root"
cp "$ROOT/install.sh" "$alias_root/install.sh"
printf '{"alias":1}\n' > "$alias_root/opencode.json"
mkdir -p "$HOME/.config"
ln -s "$alias_root" "$CONFIG_DIR"
expect_status 1 "aliased parent" bash "$alias_root/install.sh"
[[ -f "$alias_root/opencode.json" && ! -L "$alias_root/opencode.json" ]] || fail "alias install moved source"
[[ "$(cat "$alias_root/opencode.json")" == '{"alias":1}' ]] || fail "alias install changed source"
[[ ! -e "$STATE_DIR" ]] || fail "alias install created state"

# Destination equal to, inside, or containing the checkout is rejected before mutation.
setup_env "equals checkout"
overlap_parent="$tmp/overlap-parent"
overlap_checkout="$overlap_parent/calendar"
mkdir -p "$overlap_checkout/skills/calendar" "$CONFIG_DIR"
printf 'x\n' > "$overlap_checkout/skills/calendar/SKILL.md"
cp "$ROOT/install.sh" "$overlap_checkout/install.sh"
ln -s "$overlap_parent" "$CONFIG_DIR/skills"
expect_status 1 "destination equals checkout" bash "$overlap_checkout/install.sh"
[[ -d "$overlap_checkout" && -f "$overlap_checkout/skills/calendar/SKILL.md" ]] ||
  fail "equals destination mutated checkout"
[[ ! -e "$STATE_DIR" ]] || fail "equals destination created state"

setup_env "parent inside checkout"
inside_checkout="$tmp/inside-checkout"
mkdir -p "$inside_checkout/skills/demo" "$inside_checkout/skills/other" "$CONFIG_DIR"
printf 'x\n' > "$inside_checkout/skills/demo/SKILL.md"
cp "$ROOT/install.sh" "$inside_checkout/install.sh"
ln -s "$inside_checkout/skills/other" "$CONFIG_DIR/skills"
expect_status 1 "destination parent inside checkout" bash "$inside_checkout/install.sh"
[[ ! -e "$inside_checkout/skills/other/demo" ]] || fail "inside parent created link"
[[ ! -e "$STATE_DIR" ]] || fail "inside parent created state"

setup_env "ancestor checkout"
ancestor_parent="$tmp/ancestor-parent"
ancestor_checkout="$ancestor_parent/calendar/nested"
mkdir -p "$ancestor_checkout/skills/calendar" "$CONFIG_DIR"
printf 'x\n' > "$ancestor_checkout/skills/calendar/SKILL.md"
cp "$ROOT/install.sh" "$ancestor_checkout/install.sh"
ln -s "$ancestor_parent" "$CONFIG_DIR/skills"
expect_status 1 "destination contains checkout" bash "$ancestor_checkout/install.sh"
[[ -d "$ancestor_checkout" && -f "$ancestor_checkout/skills/calendar/SKILL.md" ]] ||
  fail "ancestor destination mutated checkout"

# Stale owned links clean up in dry-run and real runs; foreign and inexact links survive.
setup_env "links home"
mkdir -p "$CONFIG_DIR/hooks" "$CONFIG_DIR/agents" "$BIN_DIR"
stale="$CONFIG_DIR/hooks/removed-hook"
foreign="$CONFIG_DIR/hooks/foreign"
newline_target="$CONFIG_DIR/hooks/newline"
inexact="$CONFIG_DIR/hooks/inexact"
wrong_slot="$CONFIG_DIR/agents/wrong-slot"
ln -s "$ROOT/hooks/removed-hook" "$stale"
ln -s "$tmp/missing-foreign" "$foreign"
ln -s "$ROOT/hooks/newline"$'\n' "$newline_target"
ln -s "$ROOT/hooks/./inexact" "$inexact"
ln -s "$ROOT/hooks/wrong-slot" "$wrong_slot"
out=$(bash "$ROOT/install.sh" --dry-run)
grep -Fq "UNLINK $stale" <<< "$out" || fail "dry-run stale UNLINK"
[[ -L "$stale" ]] || fail "dry-run removed stale link"
bash "$ROOT/install.sh" >/dev/null
[[ ! -e "$stale" && ! -L "$stale" ]] || fail "stale link not removed"
[[ -L "$foreign" ]] || fail "foreign broken link removed"
[[ -L "$newline_target" ]] || fail "newline-target link removed"
[[ -L "$inexact" ]] || fail "inexact target link removed"
[[ -L "$wrong_slot" ]] || fail "wrong-slot link removed"

# Uninstall removes owned stale links but keeps foreign and non-managed links.
setup_env "stale uninstall"
mkdir -p "$CONFIG_DIR/agents" "$CONFIG_DIR/hooks" "$BIN_DIR"
foreign_gc="$BIN_DIR/gc"
foreign_agent="$CONFIG_DIR/agents/keep.txt"
stale="$CONFIG_DIR/hooks/removed-hook"
ln -s "$tmp/missing-gc" "$foreign_gc"
ln -s "$ROOT/agents/keep.txt" "$foreign_agent"
ln -s "$ROOT/hooks/removed-hook" "$stale"
expect_status 0 "uninstall stale globs" bash "$ROOT/install.sh" --uninstall
[[ ! -e "$stale" && ! -L "$stale" ]] || fail "owned stale link not removed"
[[ -L "$foreign_gc" ]] || fail "foreign dangling gc removed"
[[ -L "$foreign_agent" ]] || fail "non-managed agent link removed"

# Symlink to an external hardlink is not treated as owned.
setup_env "hardlink symlink"
hard_repo="$tmp/hardlink-repo"
mkdir -p "$hard_repo" "$CONFIG_DIR"
cp "$ROOT/install.sh" "$hard_repo/install.sh"
printf '{"hard":1}\n' > "$hard_repo/opencode.json"
ln "$hard_repo/opencode.json" "$tmp/external-opencode.json"
ln -s "$tmp/external-opencode.json" "$CONFIG_DIR/opencode.json"
out=$(bash "$hard_repo/install.sh" --uninstall)
grep -q '^SKIP ' <<< "$out" || fail "hardlink symlink uninstall SKIP"
[[ -L "$CONFIG_DIR/opencode.json" ]] || fail "hardlink symlink removed"

# Git read errors fail before mutation and preserve state and foreign links.
setup_env "read error"
mkdir -p "$CONFIG_DIR/hooks"
foreign="$CONFIG_DIR/hooks/foreign"
ln -s "$tmp/missing-foreign" "$foreign"
printf '[broken\n' > "$GIT_CONFIG_GLOBAL"
expect_status 1 "install git read error" bash "$ROOT/install.sh" --git-hooks
[[ -L "$foreign" ]] || fail "foreign link lost on git read error"
[[ ! -e "$CONFIG_DIR/opencode.json" && ! -L "$CONFIG_DIR/opencode.json" ]] || fail "install mutated before git read error"
[[ ! -e "$STATE_DIR/hooks-path.previous" ]] || fail "state written on git read error"
mkdir -p "$STATE_DIR"
printf 'unset\n' > "$STATE_DIR/hooks-path.previous"
ln -s "$ROOT/opencode.json" "$CONFIG_DIR/opencode.json"
expect_status 1 "uninstall git read error" bash "$ROOT/install.sh" --uninstall
[[ -L "$CONFIG_DIR/opencode.json" ]] || fail "uninstall mutated before git read error"
[[ -f "$STATE_DIR/hooks-path.previous" ]] || fail "state lost on git read error"
[[ -L "$foreign" ]] || fail "foreign link lost on uninstall read error"

# Literal unset hooksPath is rejected before saving ambiguous state.
setup_env "literal unset"
git config --global core.hooksPath unset
expect_status 1 "literal unset hooksPath" bash "$ROOT/install.sh" --git-hooks
[[ "$(git config --global --get core.hooksPath)" == unset ]] || fail "literal unset hooksPath changed"
[[ ! -e "$STATE_DIR/hooks-path.previous" ]] || fail "literal unset state written"
[[ ! -e "$CONFIG_DIR/opencode.json" && ! -L "$CONFIG_DIR/opencode.json" ]] || fail "literal unset mutated links"

# Pending hooks recovery state is preserved when the config home changes.
setup_env "pending hooks state"
export XDG_CONFIG_HOME="$tmp/pending-xdg-a"
export XDG_STATE_HOME="$tmp/pending-xdg-state"
CONFIG_DIR="$XDG_CONFIG_HOME/opencode"
STATE_DIR="$XDG_STATE_HOME/opencode-ors-harness"
HOOKS_DIR="$CONFIG_DIR/hooks"
BIN_DIR="$HOME/.local/bin"
bash "$ROOT/install.sh" --git-hooks >/dev/null
pending_old_hooks="$CONFIG_DIR/hooks"
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == unset ]] || fail "pending unset state missing"
export XDG_CONFIG_HOME="$tmp/pending-xdg-b"
CONFIG_DIR="$XDG_CONFIG_HOME/opencode"
HOOKS_DIR="$CONFIG_DIR/hooks"
mkdir "$GIT_CONFIG_GLOBAL.lock"
expect_status 1 "XDG change pending hooks state" bash "$ROOT/install.sh" --git-hooks
rmdir "$GIT_CONFIG_GLOBAL.lock"
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == unset ]] || fail "pending hooks state overwritten"
[[ "$(git config --global --get core.hooksPath)" == "$pending_old_hooks" ]] ||
  fail "hooksPath changed despite pending state"

# Trailing newline hooksPath is rejected, not silently changed.
setup_env "newline hooks path"
newline_hooks="/tmp/hooks"$'\n'
git config --global core.hooksPath "$newline_hooks"
expect_status 1 "trailing newline hooksPath" bash "$ROOT/install.sh" --git-hooks
[[ "$(git config --global --get core.hooksPath; printf x)" == "${newline_hooks}"$'\nx' ]] ||
  fail "trailing newline hooksPath changed"
[[ ! -e "$STATE_DIR/hooks-path.previous" ]] || fail "trailing newline hooks state written"
[[ ! -e "$CONFIG_DIR/opencode.json" && ! -L "$CONFIG_DIR/opencode.json" ]] ||
  fail "trailing newline hooksPath mutated links"

# Locked config writes preserve recovery state, links, and foreign links.
setup_env "locked restore"
mkdir -p "$CONFIG_DIR/hooks"
foreign="$CONFIG_DIR/hooks/foreign"
ln -s "$tmp/missing-foreign" "$foreign"
bash "$ROOT/install.sh" --git-hooks >/dev/null
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == unset ]] || fail "unset state missing"
mkdir "$GIT_CONFIG_GLOBAL.lock"
expect_status 1 "locked restore" bash "$ROOT/install.sh" --uninstall
[[ -f "$STATE_DIR/hooks-path.previous" ]] || fail "state removed on failed restore"
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == unset ]] || fail "state changed on failed restore"
[[ -L "$CONFIG_DIR/opencode.json" ]] || fail "uninstall mutated before failed restore"
[[ -L "$foreign" ]] || fail "foreign link lost on failed restore"
[[ "$(git config --global --get core.hooksPath)" == "$CONFIG_DIR/hooks" ]] || fail "hooksPath changed on failed restore"
rmdir "$GIT_CONFIG_GLOBAL.lock"

setup_env "locked install"
mkdir -p "$CONFIG_DIR/hooks"
foreign="$CONFIG_DIR/hooks/foreign"
ln -s "$tmp/missing-foreign" "$foreign"
mkdir "$GIT_CONFIG_GLOBAL.lock"
expect_status 1 "locked install" bash "$ROOT/install.sh" --git-hooks
[[ -f "$STATE_DIR/hooks-path.previous" ]] || fail "state missing on locked install"
[[ "$(cat "$STATE_DIR/hooks-path.previous")" == unset ]] || fail "state wrong on locked install"
[[ -L "$foreign" ]] || fail "foreign link lost on locked install"

echo "all install checks passed"
