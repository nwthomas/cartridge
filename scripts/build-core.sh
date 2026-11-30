#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MGBA="$ROOT/vendor/mgba"
BUILD="$ROOT/build/mgba-wasm"
OUT="$ROOT/src/core/wasm"
MODE="${1:-release}" # release | debug

# shellcheck source=scripts/emsdk-env.sh
source "$ROOT/scripts/emsdk-env.sh"
export PATH="$ROOT/scripts/bin:$PATH"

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

# No threads: the whole core runs inside our own worker.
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

# mGBA's version.c reads the submodule's git state, which differs in CI's shallow checkout.
# Build it from the pinned commit instead so every checkout produces the same bytes.
MGBA_COMMIT="$(git -C "$ROOT" rev-parse HEAD:vendor/mgba)"
cat >"$BUILD/cartridge-version.c" <<EOF
#include <mgba/core/version.h>

MGBA_EXPORT const char* const gitCommit = "$MGBA_COMMIT";
MGBA_EXPORT const char* const gitCommitShort = "${MGBA_COMMIT:0:9}";
MGBA_EXPORT const char* const gitBranch = "master";
MGBA_EXPORT const int gitRevision = -1;
MGBA_EXPORT const char* const binaryName = "mgba";
MGBA_EXPORT const char* const projectName = "mGBA";
MGBA_EXPORT const char* const projectVersion = "0.11-${MGBA_COMMIT:0:9}";
EOF
emar d "$BUILD/libmgba.a" version.c.o

# The glue must see the defines libmgba was compiled with, or struct layouts differ.
read -r -a LIB_DEFINES <<<"$(grep -m1 -E '^ *DEFINES = ' "$BUILD/build.ninja" | sed -E 's/^ *DEFINES = //')"
mkdir -p "$OUT"
EXPORTS='["_malloc","_free"'
for fn in $(grep -oE 'EMSCRIPTEN_KEEPALIVE[^(]*\b(gk_[a-z_]+)\(' "$ROOT/native/glue.c" | grep -oE 'gk_[a-z_]+'); do
  EXPORTS+=",\"_$fn\""
done
EXPORTS+=']'

emcc "${OPT[@]}" \
  -I"$MGBA/include" -D_GNU_SOURCE "${LIB_DEFINES[@]}" \
  "$ROOT/native/glue.c" "$BUILD/cartridge-version.c" "$BUILD/libmgba.a" \
  -o "$OUT/mgba.js" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createMgba \
  -sENVIRONMENT=web,worker \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB \
  -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS="$EXPORTS" \
  -sEXPORTED_RUNTIME_METHODS='["HEAPU8","HEAPU32","HEAPF32","UTF8ToString"]' \
  -msimd128 \
  --emit-tsd mgba.d.ts

ls -lh "$OUT"

# Editor support: compile_commands.json for native/ (gitignored, machine-specific).
"$ROOT/scripts/compile-db.sh"
