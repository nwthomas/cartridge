#!/usr/bin/env bash
# Builds the mGBA core (GB + GBC + GBA) to WebAssembly with a thin C glue layer.
# Output: src/core/wasm/mgba.{js,wasm} (imported by the app so Vite fingerprints them).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MGBA="$ROOT/vendor/mgba"
BUILD="$ROOT/build/mgba-wasm"
OUT="$ROOT/src/core/wasm"
MODE="${1:-release}" # release | debug

# Find Emscripten: already on PATH, $EMSDK, or ~/Developer/emsdk.
if ! command -v emcc >/dev/null 2>&1; then
  for dir in "${EMSDK:-}" "$HOME/Developer/emsdk" "$HOME/emsdk"; do
    if [[ -n "$dir" && -f "$dir/emsdk_env.sh" ]]; then
      # shellcheck disable=SC1091
      source "$dir/emsdk_env.sh" >/dev/null 2>&1
      break
    fi
  done
fi
command -v emcc >/dev/null 2>&1 || { echo "emcc not found: install emsdk or set EMSDK" >&2; exit 1; }

if [[ ! -f "$MGBA/CMakeLists.txt" ]]; then
  git -C "$ROOT" submodule update --init vendor/mgba
fi

if [[ "$MODE" == "debug" ]]; then
  OPT=(-O1 -g -sASSERTIONS=2)
  CMAKE_TYPE=Debug
else
  OPT=(-O3 -flto)
  CMAKE_TYPE=Release
fi

# 1. libmgba as a static library: cores only, no frontends, no optional deps,
#    no threads (the whole core runs inside our own Web Worker).
emcmake cmake -S "$MGBA" -B "$BUILD" -G Ninja \
  -DCMAKE_BUILD_TYPE="$CMAKE_TYPE" \
  -DBUILD_STATIC=ON -DBUILD_SHARED=OFF \
  -DBUILD_QT=OFF -DBUILD_SDL=OFF -DBUILD_LIBRETRO=OFF -DBUILD_HEADLESS=OFF \
  -DBUILD_PERF=OFF -DBUILD_TEST=OFF -DBUILD_SUITE=OFF -DBUILD_CINEMA=OFF \
  -DBUILD_EXAMPLE=OFF -DBUILD_PYTHON=OFF -DBUILD_DOCGEN=OFF -DBUILD_MAINTAINER_TOOLS=OFF \
  -DBUILD_GL=OFF -DBUILD_GLES2=OFF -DBUILD_GLES3=OFF -DUSE_EPOXY=OFF \
  -DM_CORE_GB=ON -DM_CORE_GBA=ON \
  -DENABLE_DEBUGGERS=OFF -DENABLE_GDB_STUB=OFF -DENABLE_SCRIPTING=OFF \
  -DUSE_FFMPEG=OFF -DUSE_ZLIB=OFF -DUSE_MINIZIP=OFF -DUSE_PNG=OFF -DUSE_LIBZIP=OFF \
  -DUSE_SQLITE3=OFF -DUSE_ELF=OFF -DUSE_LUA=OFF -DUSE_JSON_C=OFF -DUSE_FREETYPE=OFF \
  -DUSE_LZMA=OFF -DUSE_DISCORD_RPC=OFF -DUSE_EDITLINE=OFF \
  -DDISABLE_DEPS=ON -DBUILD_LTO=OFF \
  -DHAVE_PTHREAD_H=OFF \
  -DCMAKE_C_FLAGS="${OPT[*]} -D_GNU_SOURCE" >/dev/null
cmake --build "$BUILD" --target mgba

# 2. Link the glue + libmgba into an ES module usable from a worker.
#    The glue must see exactly the defines libmgba was compiled with, or struct
#    layouts (e.g. struct mCore) differ between the two sides.
read -r -a LIB_DEFINES <<<"$(grep -m1 -E '^ *DEFINES = ' "$BUILD/build.ninja" | sed -E 's/^ *DEFINES = //')"
mkdir -p "$OUT"
EXPORTS='["_malloc","_free"'
for fn in $(grep -oE 'EMSCRIPTEN_KEEPALIVE[^(]*\b(gk_[a-z_]+)\(' "$ROOT/native/glue.c" | grep -oE 'gk_[a-z_]+'); do
  EXPORTS+=",\"_$fn\""
done
EXPORTS+=']'

emcc "${OPT[@]}" \
  -I"$MGBA/include" -D_GNU_SOURCE "${LIB_DEFINES[@]}" \
  "$ROOT/native/glue.c" "$BUILD/libmgba.a" \
  -o "$OUT/mgba.js" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createMgba \
  -sENVIRONMENT=web,worker \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB \
  -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS="$EXPORTS" \
  -sEXPORTED_RUNTIME_METHODS='["HEAPU8","HEAPU32","UTF8ToString"]' \
  -msimd128 \
  --emit-tsd mgba.d.ts

ls -lh "$OUT"
