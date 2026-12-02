> This repository is a work in progress. The UI and data persistence processes are still being refined post-MVP.

# Cartridge

Play Game Boy, Game Boy Color, and Game Boy Advance games on the go with full browser-based emulation.

<table>
  <tr>
    <td><img src="assets/grape.png" alt="Grape Shell" width="200"></td>
    <td><img src="assets/kiwi.png" alt="Kiwi Shell" width="200"></td>
    <td><img src="assets/dandelion.png" alt="Dandelion Shell" width="200"></td>
    <td><img src="assets/berry.png" alt="Berry Shell" width="200"></td>
  </tr>
</table>

## Table of Contents

- [Quickstart](#quickstart)
- [Development Setup](#development-setup)
- [Acknowledgements](#acknowledgements)

## Quickstart

If you want to get up and running with your own deployment of this repository, do the following:

1. Fork the repo
2. Wire up a deployment in a service such as [Vercel](https://vercel.com)
3. Input environment variables for and S3-compatible bucket, Postgres, and Resend (see further below in [Development Setup](#development-setup) for setting these up)

Once deployed, you should be able to upload and play any ROM you want.

If you have a directory with ROMS you want for every user to have as their default library, you can upload those via this command (once your environment variables for an S3-compatible API are set in your `.env`):

```bash
make default-library DIR="./path/to/roms/directory"
```

The compiled C emulator core in `src/core/wasm/` is committed, so the entire app builds without you needing to install and set up
[Emscripten](https://emscripten.org).

You can run `make help` to list every command available in this repository.

## Development Setup

You'll need [Bun](https://bun.sh), a Postgres database, and an S3-compatible bucket.

Once you've installed Bun at the link above, run the following commands:

```bash
make install
```

```bash
cp .env.example .env
```

Fill in `.env`. While not sponsored, I'd recommend you use the following to setup email sign-in, Postgres, and S3 (all of which have a generous free tier and should not cost you money for personal use):

- [Resend](https://resend.com)
- [Supabase](https://supabase.com)
- [Cloudflare R2](https://www.cloudflare.com)

Once your environment variables are set

```bash
make migrate
```

Finally, allow the app's origin in the CORS policy on the bucket by setting (or adapting) the following for your S3-compatible bucket (Cloudflare R2 has this in its settings page):

```json
[
  {
    "AllowedOrigins": [
      "<your domain name here>"
      "http://localhost:3000"
    ],
    "AllowedMethods": [
      "GET",
      "HEAD",
      "PUT"
    ],
    "AllowedHeaders": [
      "content-type"
    ],
    "ExposeHeaders": [
      "ETag",
      "Content-Length"
    ],
    "MaxAgeSeconds": 3600
  }
]
```

You can also run this command per-origin:

```bash
make s3-cors ORIGINS="http://localhost:3000"
```

Start the dev server on `http://localhost:3000`:

```bash
make dev
```

Without `RESEND_API_KEY`, sign-in codes
are printed to the server log.

## Acknowledgements

- Thanks to my parents for always fostering a sense of creativity at a young age in everything I do
