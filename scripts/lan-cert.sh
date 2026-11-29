#!/usr/bin/env bash
# Issues a locally trusted HTTPS certificate for testing on a phone over the LAN.
# Output: .certs/lan.pem + .certs/lan-key.pem, valid for localhost, this Mac's
# current LAN IP and its Bonjour name (<LocalHostName>.local). Re-run when the IP changes
# (`make dev-lan` does this automatically).
#
# The phone must trust mkcert's root CA once (see "Phone setup" in PLAN.md):
#   open "$(mkcert -CAROOT)"   → AirDrop rootCA.pem to the iPhone, install the profile,
#   then Settings → General → About → Certificate Trust Settings → enable it.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/.certs"
command -v mkcert >/dev/null || {
  echo "mkcert not found: brew install mkcert" >&2
  exit 1
}

IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
NAME="$(scutil --get LocalHostName 2>/dev/null || hostname -s)"
HOSTS=(localhost 127.0.0.1 ::1 "$NAME.local")
[[ -n "$IP" ]] && HOSTS+=("$IP")

mkdir -p "$OUT"
mkcert -cert-file "$OUT/lan.pem" -key-file "$OUT/lan-key.pem" "${HOSTS[@]}" 2>&1 | grep -vE '^$|Created a new|install' || true
echo "lan-cert: https://${IP:-<no LAN IP>}:5173  https://$NAME.local:5173"
