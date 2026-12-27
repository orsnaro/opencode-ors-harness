#!/usr/bin/env bash
# Install or remove this harness by linking individual files into the OpenCode
# config locations. Unmanaged files are left untouched; conflicts are backed up.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/opencode-ors-harness"
BIN_DIR="$HOME/.local/bin"
HOOKS_DIR="$CONFIG_DIR/hooks"
BACKUP_ROOT="$STATE_DIR/backups"
HOOK_STATE="$STATE_DIR/hooks-path.previous"

DRY_RUN=0
UNINSTALL=0
GIT_HOOKS=0

usage() {
  cat <<'EOF'
Usage: ./install.sh [--dry-run] [--uninstall] [--git-hooks] [--help]

Links this repository's harness files individually into the OpenCode config
directory, backing up any conflicting destination first. Unmanaged files are
left alone; no shell profiles are edited.

  --dry-run     Show planned actions without changing anything.
  --uninstall   Remove only symlinks owned by this repository.
  --git-hooks   Also set global git core.hooksPath to the installed hooks dir.
  --help        Show this help.
EOF
}

die() { echo "install: $*" >&2; exit 1; }

while (( $# > 0 )); do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --git-hooks) GIT_HOOKS=1 ;;
    --help|-h) usage; exit 0 ;;
    *) echo "install: unknown flag: $1" >&2; exit 2 ;;
  esac
  shift
done

if (( UNINSTALL && GIT_HOOKS )); then
  echo "install: --uninstall and --git-hooks cannot be combined" >&2
  exit 2
fi

SRCS=()
DESTS=()
add_item() {
  SRCS+=("$1")
  DESTS+=("$2")
}

discover() {
  shopt -s nullglob
  local f d
  for f in opencode.json cli.json AGENTS.md global-guardrails.json; do
    [[ -f "$ROOT/$f" ]] && add_item "$ROOT/$f" "$CONFIG_DIR/$f"
  done
  for f in "$ROOT"/agents/*.md; do
    [[ -f "$f" ]] && add_item "$f" "$CONFIG_DIR/agents/$(basename "$f")"
  done
  for f in "$ROOT"/commands/*.md; do
    [[ -f "$f" ]] && add_item "$f" "$CONFIG_DIR/commands/$(basename "$f")"
  done
  for d in "$ROOT"/skills/*/; do
    d=${d%/}
    [[ -d "$d" ]] && add_item "$d" "$CONFIG_DIR/skills/$(basename "$d")"
  done
  for d in "$ROOT"/plugins/*/; do
    d=${d%/}
    [[ -d "$d" ]] && add_item "$d" "$CONFIG_DIR/plugins/$(basename "$d")"
  done
  for f in "$ROOT"/templates/*; do
    [[ -f "$f" ]] && add_item "$f" "$CONFIG_DIR/templates/$(basename "$f")"
  done
  for f in "$ROOT"/scripts/*.sh; do
    [[ -f "$f" ]] && add_item "$f" "$CONFIG_DIR/scripts/$(basename "$f")"
  done
  for f in "$ROOT"/hooks/*; do
    [[ -f "$f" ]] && add_item "$f" "$CONFIG_DIR/hooks/$(basename "$f")"
  done
  if [[ -f "$ROOT/bin/gc" ]]; then
    add_item "$ROOT/bin/gc" "$BIN_DIR/gc"
  fi
}

physical_dir() {
  local p=$1 rest=""
  while [[ "$p" != "/" && "$p" != "." && ! -e "$p" ]]; do
    rest="/$(basename "$p")$rest"
    p=$(dirname "$p")
  done
  [[ -d "$p" ]] || die "destination parent is not a directory: $p"
  local real
  real=$(cd -- "$p" && pwd -P)
  if [[ "$real" == "/" ]]; then
    printf '/%s' "${rest#/}"
  else
    printf '%s%s' "$real" "$rest"
  fi
}

check_parent() {
  physical_dir "$1" >/dev/null
}

HOOKS_CURRENT_SET=0
HOOKS_CURRENT=""
read_hooks_path() {
  local status=0 raw
  raw=$(git config --global --get core.hooksPath 2>/dev/null && printf x) || status=$?
  case "$status" in
    0)
      raw=${raw%x}
      raw=${raw%$'\n'}
      if [[ "$raw" == *$'\n' ]]; then
        die "global core.hooksPath ends with a newline"
      fi
      HOOKS_CURRENT=$raw
      HOOKS_CURRENT_SET=1
      ;;
    1) HOOKS_CURRENT=""; HOOKS_CURRENT_SET=0 ;;
    *) die "failed to read global core.hooksPath (git exit $status)" ;;
  esac
}

HOOKS_SAVED=""
hooks_state_value() {
  [[ -f "$HOOK_STATE" ]] || return 1
  local raw
  raw=$(cat -- "$HOOK_STATE" && printf x) || die "failed to read hooks state: $HOOK_STATE"
  raw=${raw%x}
  raw=${raw%$'\n'}
  if [[ "$raw" == *$'\n' ]]; then
    die "saved core.hooksPath ends with a newline: $HOOK_STATE"
  fi
  HOOKS_SAVED=$raw
}

check_pending_hooks_state() {
  if [[ "$HOOKS_CURRENT_SET" == 1 && "$HOOKS_CURRENT" == "$HOOKS_DIR" ]]; then
    return 0
  fi
  hooks_state_value || return 0
  local desired
  if [[ "$HOOKS_CURRENT_SET" == 1 ]]; then
    desired=$HOOKS_CURRENT
  else
    desired=unset
  fi
  [[ "$HOOKS_SAVED" == "$desired" ]] ||
    die "refusing to overwrite pending core.hooksPath state: $HOOK_STATE"
}

preflight() {
  (( ${#SRCS[@]} > 0 )) || die "no managed items found in $ROOT"
  local i src dest parent_real dest_real
  local root_real
  root_real=$(cd "$ROOT" && pwd -P)
  for i in "${!SRCS[@]}"; do
    src=${SRCS[$i]}
    dest=${DESTS[$i]}
    [[ -e "$src" ]] || die "missing source: $src"
    if [[ "$(dirname "$dest")" -ef "$(dirname "$src")" &&
          "$(basename "$dest")" == "$(basename "$src")" ]]; then
      die "destination aliases source: $dest"
    fi
    parent_real=$(physical_dir "$(dirname "$dest")")
    if [[ "$parent_real" == "$root_real" || "$parent_real" == "$root_real"/* ]]; then
      die "destination parent is inside checkout: $dest"
    fi
    if [[ "$parent_real" == "/" ]]; then
      dest_real="/$(basename "$dest")"
    else
      dest_real="$parent_real/$(basename "$dest")"
    fi
    if [[ "$dest_real" == "$root_real" || "$root_real" == "$dest_real"/* ]]; then
      die "destination overlaps checkout: $dest"
    fi
  done
  if (( GIT_HOOKS )); then
    command -v git >/dev/null 2>&1 || die "git is required for --git-hooks"
    read_hooks_path
    if [[ "$HOOKS_CURRENT_SET" == 1 && "$HOOKS_CURRENT" == "unset" ]]; then
      die "global core.hooksPath value 'unset' conflicts with saved-state sentinel"
    fi
    check_pending_hooks_state
    check_parent "$(dirname "$STATE_DIR")"
  fi
  if (( UNINSTALL )) && [[ -f "$HOOK_STATE" ]]; then
    command -v git >/dev/null 2>&1 || die "git is required to restore core.hooksPath"
    read_hooks_path
  fi
}

same_symlink() {
  local raw target
  [[ -L "$1" ]] || return 1
  raw=$(readlink -- "$1" 2>/dev/null && printf x) || return 1
  target=${raw%x}
  target=${target%$'\n'}
  [[ "$target" == "$2" ]]
}

timestamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_dir="$BACKUP_ROOT/$timestamp"
n=1
while [[ -e "$backup_dir" ]]; do
  backup_dir="$BACKUP_ROOT/$timestamp-$n"
  n=$((n + 1))
done

ensure_backup_dir() {
  mkdir -p "$backup_dir"
  chmod 700 "$backup_dir"
}

backup_path_for() {
  local dest=$1
  printf '%s/%s\n' "$backup_dir" "${dest#/}"
}

install_items() {
  local i src dest backup
  for i in "${!SRCS[@]}"; do
    src=${SRCS[$i]}
    dest=${DESTS[$i]}
    if same_symlink "$dest" "$src"; then
      echo "SKIP $dest"
      continue
    fi
    if [[ -e "$dest" || -L "$dest" ]]; then
      backup=$(backup_path_for "$dest")
      if (( DRY_RUN )); then
        echo "BACKUP $dest -> $backup"
        echo "LINK $src -> $dest"
      else
        ensure_backup_dir
        mkdir -p "$(dirname "$backup")"
        mv -- "$dest" "$backup"
        mkdir -p "$(dirname "$dest")"
        ln -s -- "$src" "$dest"
        echo "BACKUP $dest -> $backup"
        echo "LINK $src -> $dest"
      fi
    else
      if (( DRY_RUN )); then
        echo "LINK $src -> $dest"
      else
        mkdir -p "$(dirname "$dest")"
        ln -s -- "$src" "$dest"
        echo "LINK $src -> $dest"
      fi
    fi
  done
}

uninstall_items() {
  local i src dest
  for i in "${!SRCS[@]}"; do
    src=${SRCS[$i]}
    dest=${DESTS[$i]}
    if same_symlink "$dest" "$src"; then
      if (( DRY_RUN )); then
        echo "UNLINK $dest"
      else
        rm -- "$dest"
        echo "UNLINK $dest"
      fi
    elif [[ -e "$dest" || -L "$dest" ]]; then
      echo "SKIP $dest"
    fi
  done
}

unlink_stale_link() {
  local link=$1
  if (( DRY_RUN )); then
    echo "UNLINK $link"
  else
    rm -- "$link"
    echo "UNLINK $link"
  fi
}

cleanup_stale_links() {
  local link expected rel
  local links=(
    "$CONFIG_DIR/opencode.json"
    "$CONFIG_DIR/cli.json"
    "$CONFIG_DIR/AGENTS.md"
    "$CONFIG_DIR/global-guardrails.json"
    "$CONFIG_DIR/agents/"*.md
    "$CONFIG_DIR/commands/"*.md
    "$CONFIG_DIR/skills/"*
    "$CONFIG_DIR/plugins/"*
    "$CONFIG_DIR/templates/"*
    "$CONFIG_DIR/scripts/"*.sh
    "$CONFIG_DIR/hooks/"*
    "$BIN_DIR/gc"
  )
  for link in "${links[@]}"; do
    [[ -L "$link" && ! -e "$link" ]] || continue
    if [[ "$link" == "$BIN_DIR/gc" ]]; then
      expected="$ROOT/bin/gc"
    else
      rel=${link#"$CONFIG_DIR"/}
      expected="$ROOT/$rel"
    fi
    if same_symlink "$link" "$expected"; then
      unlink_stale_link "$link"
    fi
  done
}

git_hooks_install() {
  if (( DRY_RUN )); then
    echo "HOOKSPATH $HOOKS_DIR"
    return
  fi
  mkdir -p "$STATE_DIR"
  chmod 700 "$STATE_DIR"
  if [[ "$HOOKS_CURRENT_SET" == 1 && "$HOOKS_CURRENT" == "$HOOKS_DIR" ]]; then
    return
  fi
  if [[ "$HOOKS_CURRENT_SET" == 1 ]]; then
    printf '%s\n' "$HOOKS_CURRENT" > "$HOOK_STATE"
  else
    printf 'unset\n' > "$HOOK_STATE"
  fi
  chmod 600 "$HOOK_STATE"
  git config --global core.hooksPath "$HOOKS_DIR" ||
    die "failed to set global core.hooksPath"
}

git_hooks_uninstall() {
  [[ -f "$HOOK_STATE" ]] || return 0
  hooks_state_value || return 0
  local previous=$HOOKS_SAVED
  if [[ "$HOOKS_CURRENT_SET" == 1 && "$HOOKS_CURRENT" == "$HOOKS_DIR" ]]; then
    if (( DRY_RUN )); then
      echo "RESTORE $previous"
    else
      if [[ "$previous" == "unset" ]]; then
        git config --global --unset core.hooksPath ||
          die "failed to restore global core.hooksPath"
      else
        git config --global core.hooksPath "$previous" ||
          die "failed to restore global core.hooksPath"
      fi
      rm -f "$HOOK_STATE"
      echo "RESTORE $previous"
    fi
  else
    echo "SKIP core.hooksPath (current: ${HOOKS_CURRENT:-unset})"
    (( DRY_RUN )) || rm -f "$HOOK_STATE"
  fi
}

discover
preflight

if (( UNINSTALL )); then
  git_hooks_uninstall
  uninstall_items
  cleanup_stale_links
else
  install_items
  cleanup_stale_links
  if (( GIT_HOOKS )); then git_hooks_install; fi
fi
