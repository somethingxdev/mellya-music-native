#!/bin/sh
set -eu

js="$SRCROOT/$TARGET_NAME/JavaScript"
if [ "${CONFIGURATION:-}" = "Debug" ] && [ -s "$js/app.js" ] && { [ -n "${SVELTE_SOURCE:-}" ] || [ -s "$js/dev-server.json" ]; }; then
  exit 0
fi

cd "$SRCROOT/.."

has_node() {
  command -v node >/dev/null 2>&1
}

use_first() {
  for dir in "$@"; do
    if [ -x "$dir/node" ]; then
      PATH="$dir:$PATH"
      return 0
    fi
  done
  return 1
}

if ! has_node; then
  login_path="$("${SHELL:-/bin/zsh}" -lc 'printf "%s" "$PATH"' </dev/null 2>/dev/null || true)"
  if [ -n "$login_path" ]; then
    PATH="$login_path:$PATH"
  fi
fi

if ! has_node; then
  use_first \
    "${VOLTA_HOME:-$HOME/.volta}/bin" \
    "$HOME/.vite-plus/bin" \
    "${FNM_DIR:-$HOME/.local/share/fnm}/aliases/default/bin" \
    "$HOME/Library/Application Support/fnm/aliases/default/bin" \
    "$HOME/.local/share/mise/shims" \
    "$HOME/.asdf/shims" || true
fi

nvm_script="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
if ! has_node && [ -s "$nvm_script" ]; then
  set +eu
  . "$nvm_script" --no-use
  nvm use --silent >/dev/null 2>&1 || nvm use --silent default >/dev/null 2>&1
  set -eu
fi

if ! has_node; then
  use_first /opt/homebrew/bin /usr/local/bin || true
fi

if ! has_node; then
  echo "error: Couldn't find Node.js, which builds the app's JavaScript. Install Node.js 22 or later, or add the folder that holds node to PATH in ~/.zprofile, and build again." >&2
  exit 1
fi

runner=npm
folder="$PWD"
while :; do
  if [ -f "$folder/pnpm-lock.yaml" ]; then
    runner=pnpm
    break
  fi
  if [ -f "$folder/yarn.lock" ]; then
    runner=yarn
    break
  fi
  if [ -f "$folder/bun.lock" ] || [ -f "$folder/bun.lockb" ]; then
    runner=bun
    break
  fi
  if [ -f "$folder/package-lock.json" ] || [ "$folder" = / ]; then
    break
  fi
  folder="$(dirname "$folder")"
done

if ! command -v "$runner" >/dev/null 2>&1; then
  echo "error: The app's lockfile calls for $runner, but Xcode can't find it. Install $runner, or add the folder that holds it to PATH in ~/.zprofile, and build again." >&2
  exit 1
fi

exec "$runner" run build
