// ROM and save storage in an S3-compatible bucket. The server never handles the bytes: it
// lists the bucket and hands the browser short-lived presigned URLs (serverless functions
// cap request bodies at a few MB; GBA ROMs are up to 32 MB). The bucket needs CORS for the
// app's origins: `make s3-cors`.
import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { RemoteRom } from "../library/catalog";
import { keyForName, nameForKey, ROM_PREFIX } from "../library/names";
import { saveKeyForName } from "../library/saves";
import { createStorage, type Storage } from "./s3-client";

const URL_TTL_S = 15 * 60;

let storage: Storage | null = null;
const getStorage = () => (storage ??= createStorage());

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

/**
 * A PUT URL for exactly `size` bytes: the length is part of the signature, so storage
 * rejects an upload of any other size (the client-side limit can't be bypassed).
 */
function presignPut(key: string, size: number): Promise<string> {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentLength: size, ContentType: "application/octet-stream" }),
    { expiresIn: URL_TTL_S, signableHeaders: new Set(["content-length", "content-type"]) },
  );
}

function presignGet(key: string): Promise<string> {
  const { client, bucket } = getStorage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: URL_TTL_S });
}

export const presignRomUpload = (name: string, size: number) => presignPut(keyForName(name), size);
export const presignRomDownload = (name: string) => presignGet(keyForName(name));
export const presignSaveUpload = (romName: string, size: number) => presignPut(saveKeyForName(romName), size);

/** Permanently removes a ROM. Its save stays, so re-uploading the game keeps progress. */
export async function deleteRom(name: string): Promise<void> {
  const { client, bucket } = getStorage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: keyForName(name) }));
}

export interface RemoteSave {
  etag: string | null;
  lastModified: number;
  url: string;
}

/** The bucket's copy of a game's save, with a download URL, or null if there's none. */
export async function findSave(romName: string): Promise<RemoteSave | null> {
  const { client, bucket } = getStorage();
  const Key = saveKeyForName(romName);
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key }));
    return { etag: head.ETag ?? null, lastModified: head.LastModified?.getTime() ?? 0, url: await presignGet(Key) };
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}
