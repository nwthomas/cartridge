# artridge

Play Game Boy, Game Boy Color, and Game Boy Advance games on the go with full browser-based emulation.

<table>
  <tr>
    <td><img src="assets/berry.png" alt="Berry" width="200"></td>
    <td><img src="assets/dandelion.png" alt="Dandelion" width="200"></td>
    <td><img src="assets/grape.png" alt="Grape" width="200"></td>
    <td><img src="assets/kiwi.png" alt="Kiwi" width="200"></td>
  </tr>
</table>

## Development Setup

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

## Deployment

## Development

`make help` lists every command. `make check` runs what CI runs: formatting, lint, type
check, tests and a production build.

The compiled core in `src/core/wasm/` is committed, so the app builds without
Emscripten. After changing `native/` or the mGBA submodule, rebuild it with `make core`
(needs [emsdk](https://emscripten.org) and `brew install llvm ninja`) and commit the
result; CI checks that it matches the source.

`make default-library DIR=…` sets the ROMs and saves every new account starts with.
