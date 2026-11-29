// ROM storage in an S3-compatible bucket. The server never handles ROM bytes: it lists
// the bucket and hands the browser short-lived presigned URLs, so uploads and downloads
// go straight to storage (serverless functions cap request bodies at a few MB, and GBA
// ROMs are up to 32 MB). The bucket needs CORS for the app's origin: `make s3-cors`.
import "server-only";
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { RemoteRom } from "../library/catalog";
import { keyForName, nameForKey, ROM_PREFIX } from "../library/names";

const URL_TTL_S = 15 * 60;

export class StorageNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`Storage isn't configured: set ${missing.join(", ")}`);
    this.name = "StorageNotConfiguredError";
  }
}

interface Storage {
  client: S3Client;
  bucket: string;
}

let storage: Storage | null = null;

function getStorage(): Storage {
  if (storage) return storage;
  const env = {
    S3_ENDPOINT: process.env.S3_ENDPOINT?.trim(),
    S3_BUCKET: process.env.S3_BUCKET?.trim(),
    S3_REGION: process.env.S3_REGION?.trim(),
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID?.trim(),
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY?.trim(),
  };
  const missing = Object.entries(env)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missing.length > 0) throw new StorageNotConfiguredError(missing);

  storage = {
    bucket: env.S3_BUCKET!,
    client: new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
      // Path-style (endpoint/bucket/key) works with every S3-compatible provider
      // (R2, MinIO, B2, AWS). Set S3_FORCE_PATH_STYLE=false for virtual-hosted style.
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE?.trim().toLowerCase() !== "false",
      // Presigned URLs can't carry checksums computed in the browser.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
  return storage;
}

export async function listRoms(): Promise<RemoteRom[]> {
  const { client, bucket } = getStorage();
  const roms: RemoteRom[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: ROM_PREFIX, ContinuationToken: token }),
    );
    for (const object of page.Contents ?? []) {
      const name = object.Key ? nameForKey(object.Key) : null;
      if (name) roms.push({ name, size: object.Size ?? 0, uploadedAt: object.LastModified?.toISOString() ?? null });
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return roms.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export async function presignUpload(name: string): Promise<string> {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucket, Key: keyForName(name), ContentType: "application/octet-stream" }),
    { expiresIn: URL_TTL_S },
  );
}

export async function presignDownload(name: string): Promise<string> {
  const { client, bucket } = getStorage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: keyForName(name) }), {
    expiresIn: URL_TTL_S,
  });
}
