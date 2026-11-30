#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/test-roms"
OUT="$ROOT/test-roms/build"
TMP="$ROOT/build/test-roms"
mkdir -p "$OUT" "$TMP"

LLVM_BIN="${LLVM_BIN:-$(brew --prefix llvm 2>/dev/null)/bin}"
for tool in rgbasm rgblink rgbfix; do
  command -v "$tool" >/dev/null || { echo "$tool not found: brew install rgbds" >&2; exit 1; }
done
[[ -x "$LLVM_BIN/llvm-mc" ]] || { echo "llvm-mc not found: brew install llvm (or set LLVM_BIN)" >&2; exit 1; }

rgbasm -o "$TMP/gb.o" "$SRC/gb/input-test.asm"
rgblink -o "$OUT/input-test.gb" "$TMP/gb.o"
rgblink -o "$OUT/input-test.gbc" "$TMP/gb.o"
rgbfix -v -p 0xFF -t GKINPUT -m 0x03 -r 0x02 "$OUT/input-test.gb"
rgbfix -v -p 0xFF -t GKINPUT -m 0x03 -r 0x02 -C "$OUT/input-test.gbc"

"$LLVM_BIN/llvm-mc" -triple=armv4t-none-eabi -filetype=obj -o "$TMP/gba.o" "$SRC/gba/input-test.s"
"$LLVM_BIN/llvm-objcopy" -O binary --only-section=.text "$TMP/gba.o" "$OUT/input-test.gba"

ls -l "$OUT"
