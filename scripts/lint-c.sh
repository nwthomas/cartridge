#!/usr/bin/env bash
# Needs the configured mGBA build from `make core` for its headers and defines.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MGBA="$ROOT/vendor/mgba"
BUILD="$ROOT/build/mgba-wasm"
# shellcheck source=scripts/emsdk-env.sh
source "$ROOT/scripts/emsdk-env.sh"

if [[ ! -f "$BUILD/build.ninja" ]]; then
  echo "lint-c: $BUILD is not configured. Run \`make core\` first." >&2
  exit 1
fi

# clang-tidy isn't in Xcode or emsdk: brew install llvm
CLANG_TIDY="${CLANG_TIDY:-$(command -v /opt/homebrew/opt/llvm/bin/clang-tidy clang-tidy | head -n1)}"
[[ -n "$CLANG_TIDY" ]] || {
  echo "lint-c: clang-tidy not found: brew install llvm" >&2
  exit 1
}

read -r -a LIB_DEFINES <<<"$(grep -m1 -E '^ *DEFINES = ' "$BUILD/build.ninja" | sed -E 's/^ *DEFINES = //')"
FLAGS=(-std=c17 -isystem "$MGBA/include" -isystem "$BUILD/include" -D_GNU_SOURCE "${LIB_DEFINES[@]}")
SOURCES=("$ROOT"/native/*.c)

emcc "${FLAGS[@]}" -Wall -Wextra -Wpedantic -Werror -fsyntax-only "${SOURCES[@]}"
"$CLANG_TIDY" --quiet "${SOURCES[@]}" -- \
  --target=wasm32-unknown-emscripten --sysroot="$(em-config CACHE)/sysroot" "${FLAGS[@]}"
