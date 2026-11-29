#!/usr/bin/env bash
# Writes compile_commands.json for native/*.c so editors (VS Code C/C++, clangd) find
# Emscripten's and mGBA's headers and use the same defines as the real build. Paths are
# machine-specific, so the file is gitignored; `make core` regenerates it.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MGBA="$ROOT/vendor/mgba"
BUILD="$ROOT/build/mgba-wasm"
# shellcheck source=scripts/emsdk-env.sh
source "$ROOT/scripts/emsdk-env.sh"

if [[ ! -f "$BUILD/build.ninja" ]]; then
  echo "compile-db: $BUILD is not configured. Run \`make core\` first." >&2
  exit 1
fi

CLANG="$(em-config LLVM_ROOT)/clang"
SYSROOT="$(em-config CACHE)/sysroot"
read -r -a LIB_DEFINES <<<"$(grep -m1 -E '^ *DEFINES = ' "$BUILD/build.ninja" | sed -E 's/^ *DEFINES = //')"
ARGS=(
  "$CLANG" --target=wasm32-unknown-emscripten "--sysroot=$SYSROOT" -isystem "$SYSROOT/include"
  -D__EMSCRIPTEN__ -std=c17 -isystem "$MGBA/include" -isystem "$BUILD/include" -D_GNU_SOURCE "${LIB_DEFINES[@]}"
)

{
  echo "["
  first=1
  for source in "$ROOT"/native/*.c; do
    [[ $first == 1 ]] || echo ","
    first=0
    printf '  {"directory": %s, "file": %s, "arguments": [' "\"$ROOT\"" "\"$source\""
    for arg in "${ARGS[@]}" -c "$source"; do printf '%s, ' "\"$arg\""; done | sed 's/, $//'
    printf ']}'
  done
  echo
  echo "]"
} >"$ROOT/compile_commands.json"

echo "compile-db: wrote compile_commands.json"
