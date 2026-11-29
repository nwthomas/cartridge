# shellcheck shell=bash
# Puts Emscripten on PATH: already there, $EMSDK, or ~/Developer/emsdk. Source it.
if ! command -v emcc >/dev/null 2>&1; then
  for dir in "${EMSDK:-}" "$HOME/Developer/emsdk" "$HOME/emsdk"; do
    if [[ -n "$dir" && -f "$dir/emsdk_env.sh" ]]; then
      # shellcheck disable=SC1091
      source "$dir/emsdk_env.sh" >/dev/null 2>&1
      break
    fi
  done
fi
command -v emcc >/dev/null 2>&1 || {
  echo "emcc not found: install emsdk or set EMSDK" >&2
  exit 1
}
