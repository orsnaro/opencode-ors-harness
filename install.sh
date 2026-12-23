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

check_parent() {
  local p=$1
  while [[ "$p" != "/" && "$p" != "." && ! -e "$p" ]]; do
    p=$(dirname "$p")
  done
  [[ -d "$p" ]] || die "destination parent is not a directory: $p"
}

preflight() {
  (( ${#SRCS[@]} > 0 )) || die "no managed items found in $ROOT"
  local i src dest
  for i in "${!SRCS[@]}"; do
    src=${SRCS[$i]}
    dest=${DESTS[$i]}
    [[ -e "$src" ]] || die "missing source: $src"
    check_parent "$(dirname "$dest")"
  done
  if (( GIT_HOOKS )); then
    command -v git >/dev/null 2>&1 || die "git is required for --git-hooks"
    check_parent "$(dirname "$STATE_DIR")"
  fi
}

same_symlink() {
  local dest=$1 src=$2 target resolved_dest resolved_src
  [[ -L "$dest" ]] || return 1
  target=$(readlink "$dest" 2>/dev/null || true)
  [[ "$target" == "$src" ]] && return 0
  resolved_dest=$(readlink -f -- "$dest" 2>/dev/null || true)
  resolved_src=$(readlink -f -- "$src" 2>/dev/null || true)
  [[ -n "$resolved_dest" && "$resolved_dest" == "$resolved_src" ]]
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

git_hooks_install() {
  if (( DRY_RUN )); then
    echo "HOOKSPATH $HOOKS_DIR"
    return
  fi
  mkdir -p "$STATE_DIR"
  chmod 700 "$STATE_DIR"
  local current
  current=$(git config --global --get core.hooksPath 2>/dev/null || true)
  if [[ "$current" != "$HOOKS_DIR" ]]; then
    if [[ -n "$current" ]]; then
      printf '%s\n' "$current" > "$HOOK_STATE"
    else
      printf 'unset\n' > "$HOOK_STATE"
    fi
    chmod 600 "$HOOK_STATE"
    git config --global core.hooksPath "$HOOKS_DIR"
  fi
}

git_hooks_uninstall() {
  [[ -f "$HOOK_STATE" ]] || return 0
  local current previous
  current=$(git config --global --get core.hooksPath 2>/dev/null || true)
  previous=$(cat "$HOOK_STATE")
  if [[ "$current" == "$HOOKS_DIR" ]]; then
    if (( DRY_RUN )); then
      echo "RESTORE $previous"
    else
      if [[ "$previous" == "unset" ]]; then
        git config --global --unset core.hooksPath 2>/dev/null || true
      else
        git config --global core.hooksPath "$previous"
      fi
      rm -f "$HOOK_STATE"
      echo "RESTORE $previous"
    fi
  else
    echo "SKIP core.hooksPath (current: ${current:-unset})"
    (( DRY_RUN )) || rm -f "$HOOK_STATE"
  fi
}

discover
preflight

if (( UNINSTALL )); then
  uninstall_items
  git_hooks_uninstall
else
  install_items
  if (( GIT_HOOKS )); then git_hooks_install; fi
fi
