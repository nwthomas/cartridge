import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import stylex from '@stylexjs/unplugin/vite'

// SharedArrayBuffer (frame + audio buffers shared with the emulator worker)
// requires cross-origin isolation. Every response must carry these headers.
// Private site: also tell crawlers not to index anything (matches vercel.json).
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet, noimageindex',
}

// `make dev-lan`: serve HTTPS on the local network so a phone gets a secure context
// (needed for SharedArrayBuffer and AudioWorklet). Certs come from scripts/lan-cert.sh.
const lan = process.env.GAMEKID_LAN === '1'
const cert = '.certs/lan.pem'
const key = '.certs/lan-key.pem'
if (lan && !(existsSync(cert) && existsSync(key))) {
  throw new Error('GAMEKID_LAN=1 needs .certs/: run scripts/lan-cert.sh (or `make dev-lan`)')
}
const https = lan ? { cert: readFileSync(cert), key: readFileSync(key) } : undefined
const host = lan ? true : undefined

export default defineConfig({
  plugins: [stylex({ useCSSLayers: true }), react()],
  server: { headers, https, host },
  preview: { headers, https, host },
  worker: { format: 'es' },
  build: { target: 'es2023' },
})
