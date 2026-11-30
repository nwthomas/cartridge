# Cartridge

Play Game Boy, Game Boy Color and Game Boy Advance games on the go. An installable web
app: the [mGBA](https://mgba.io) core compiled to WebAssembly, a ROM library in an
S3-compatible bucket, cloud saves, and email-code sign-in.

## Setup

Needs [bun](https://bun.sh), a Postgres database and an S3-compatible bucket.

```bash
make install
```

```bash
cp .env.example .env.local
```

Fill in `.env.local`, then create the tables and allow the app's origins on the bucket:

```bash
make migrate
```

```bash
make s3-cors ORIGINS="http://localhost:3000"
```

Start the dev server on http://localhost:3000. Without `RESEND_API_KEY`, sign-in codes
are printed to the server log.

```bash
make dev
```

## Development

`make help` lists every command. `make check` runs what CI runs: formatting, lint, type
check, tests and a production build.

The compiled core in `src/core/wasm/` is committed, so the app builds without
Emscripten. After changing `native/` or the mGBA submodule, rebuild it with `make core`
(needs [emsdk](https://emscripten.org) and `brew install llvm ninja`) and commit the
result; CI checks that it matches the source.

`make default-library DIR=…` sets the ROMs and saves every new account starts with.
