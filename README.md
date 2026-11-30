# Cartridge

Play Game Boy, Game Boy Color, and Game Boy Advance games on the go with full browser-based emulation.

<table>
  <tr>
    <td><img src="assets/grape.png" alt="Grape Shell" width="200"></td>
    <td><img src="assets/kiwi.png" alt="Kiwi Shell" width="200"></td>
    <td><img src="assets/berry.png" alt="Berry Shell" width="200"></td>
    <td><img src="assets/dandelion.png" alt="Dandelion Shell" width="200"></td>
  </tr>
</table>

## Table of Contents

- [Quickstart](#quickstart)
- [Development Setup](#development-setup)

## Quickstart

If you want to get up and running with your own deployment of this repository, do the following:

1. Fork the repo
2. Wire up a deployment in a service such as [Vercel](https://vercel.com)
3. Input environment variables for and S3-compatible bucket, Postgres, and Resend (see further below for setting these up)

Once deployed, you should be able to upload and play any ROM you want.

The compiled C emulator core in `src/core/wasm/` is committed, so the entire app builds without you needing to install and set up
[Emscripten](https://emscripten.org).

You can run `make help` to list every command available in this repository.

## Development Setup

You'll need [bun](https://bun.sh), a Postgres database, and an S3-compatible bucket.

Once you've installed Bun, run the following commands:

```bash
make install
```

```bash
cp .env.example .env
```

Fill in `.env`, then create the tables, and allow the app's origins on the bucket by running:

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

