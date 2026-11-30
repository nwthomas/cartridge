// Manages the default library: the ROMs (and optional saves) copied into every new
// account on its first sign-in. Accounts get their own copies, so changing it here only
// affects accounts created afterwards.
//
//   bun scripts/default-library.ts            list what's in it
//   bun scripts/default-library.ts ./starter  make it match ./starter
//   make default-library DIR=./starter
//
// The folder holds ROM files (.gb, .gbc, .gba) and, optionally, a starting save for any
// of them named after the ROM plus .sav (Game.gba.sav). Anything in the default library
// that isn't in the folder is removed. Reads the S3_* variables from .env.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { cleanRomName, DEFAULT_LIBRARY_PREFIX, MAX_ROM_BYTES } from "../src/library/names";
import { MAX_SAVE_BYTES } from "../src/library/saves";
import { createStorage, type Storage } from "../src/server/s3-client";

const fail = (message: string): never => {
  console.error(`default-library: ${message}`);
  process.exit(1);
};

let storage: Storage;
try {
  storage = createStorage();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
const { client, bucket } = storage!;

async function listKeys(): Promise<Map<string, number>> {
  const keys = new Map<string, number>();
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: DEFAULT_LIBRARY_PREFIX, ContinuationToken: token }),
    );
    for (const object of page.Contents ?? []) if (object.Key) keys.set(object.Key, object.Size ?? 0);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

const dir = process.argv[2];
if (!dir) {
  const keys = await listKeys();
  if (keys.size === 0) console.log(`default-library: empty (s3://${bucket}/${DEFAULT_LIBRARY_PREFIX})`);
  for (const [key, size] of keys) console.log(`${key.slice(DEFAULT_LIBRARY_PREFIX.length)}  (${size} bytes)`);
  process.exit(0);
}

// Work out every upload before touching the bucket, so a bad file changes nothing.
const uploads = new Map<string, { path: string; size: number }>();
const files = await readdir(dir, { withFileTypes: true }).catch(() => fail(`can't read ${dir}`));
const romNames = new Set<string>();
for (const file of files) {
  if (!file.isFile() || file.name.startsWith(".")) continue;
  const path = join(dir, file.name);
  const size = Bun.file(path).size;
  if (file.name.toLowerCase().endsWith(".sav")) continue;
  const name = cleanRomName(file.name);
  if (!name) fail(`${file.name} isn't a .gb, .gbc or .gba file`);
  if (name !== file.name) fail(`rename ${file.name} to ${name} (the name the app would give it)`);
  if (size === 0 || size > MAX_ROM_BYTES) fail(`${file.name} must be between 1 byte and 32 MB`);
  romNames.add(name!);
  uploads.set(`${DEFAULT_LIBRARY_PREFIX}roms/${name}`, { path, size });
}
for (const file of files) {
  if (!file.isFile() || !file.name.toLowerCase().endsWith(".sav")) continue;
  const rom = file.name.slice(0, -4);
  if (!romNames.has(rom)) fail(`${file.name} doesn't match a ROM in ${dir} (name it <rom file name>.sav)`);
  const path = join(dir, file.name);
  const size = Bun.file(path).size;
  if (size === 0 || size > MAX_SAVE_BYTES) fail(`${file.name} must be between 1 byte and 1 MB`);
  uploads.set(`${DEFAULT_LIBRARY_PREFIX}saves/${rom}.sav`, { path, size });
}
if (uploads.size === 0) fail(`no ROMs in ${dir}`);

const existing = await listKeys();
for (const [key, { path, size }] of uploads) {
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: new Uint8Array(await Bun.file(path).arrayBuffer()),
      ContentLength: size,
      ContentType: "application/octet-stream",
    }),
  );
  console.log(`uploaded ${key.slice(DEFAULT_LIBRARY_PREFIX.length)}`);
}
for (const key of existing.keys()) {
  if (uploads.has(key)) continue;
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  console.log(`removed  ${key.slice(DEFAULT_LIBRARY_PREFIX.length)}`);
}
console.log(`default-library: ${uploads.size} file(s) in s3://${bucket}/${DEFAULT_LIBRARY_PREFIX}`);
