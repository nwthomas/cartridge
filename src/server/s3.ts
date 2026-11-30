// ROM and save storage in an S3-compatible bucket. The server never handles the bytes: it
// lists the bucket and hands the browser short-lived presigned URLs (serverless functions
// cap request bodies at a few MB; GBA ROMs are up to 32 MB). The bucket needs CORS for the
// app's origins: `make s3-cors`.
import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { RemoteRom } from "../library/catalog";
import { accountPrefix, DEFAULT_LIBRARY_PREFIX, keyForName, nameForKey, romPrefix } from "../library/names";
import { saveKeyForName } from "../library/saves";
import { createStorage, type Storage } from "./s3-client";

const URL_TTL_S = 15 * 60;

let storage: Storage | null = null;
const getStorage = () => (storage ??= createStorage());

/** An account's ROMs. Every function here is scoped to one account's folder. */
export async function listRoms(accountId: string): Promise<RemoteRom[]> {
  const { client, bucket } = getStorage();
  const roms: RemoteRom[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: romPrefix(accountId), ContinuationToken: token }),
    );
    for (const object of page.Contents ?? []) {
      const name = object.Key ? nameForKey(accountId, object.Key) : null;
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

export const presignRomUpload = (accountId: string, name: string, size: number) =>
  presignPut(keyForName(accountId, name), size);
export const presignRomDownload = (accountId: string, name: string) => presignGet(keyForName(accountId, name));
export const presignSaveUpload = (accountId: string, romName: string, size: number) =>
  presignPut(saveKeyForName(accountId, romName), size);

/** Permanently removes a ROM. Its save stays, so re-uploading the game keeps progress. */
export async function deleteRom(accountId: string, name: string): Promise<void> {
  const { client, bucket } = getStorage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: keyForName(accountId, name) }));
}

export interface RemoteSave {
  etag: string | null;
  lastModified: number;
  url: string;
}

/** The bucket's copy of a game's save, with a download URL, or null if there's none. */
export async function findSave(accountId: string, romName: string): Promise<RemoteSave | null> {
  const { client, bucket } = getStorage();
  const Key = saveKeyForName(accountId, romName);
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key }));
    return { etag: head.ETag ?? null, lastModified: head.LastModified?.getTime() ?? 0, url: await presignGet(Key) };
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

/**
 * Copies the default library into a new account's folder. The copies are the account's
 * own, so deleting or replacing them never touches the default. Server-side copies: the
 * bytes never pass through this server.
 */
export async function seedDefaultLibrary(accountId: string): Promise<number> {
  const { client, bucket } = getStorage();
  const target = accountPrefix(accountId);
  let copied = 0;
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: DEFAULT_LIBRARY_PREFIX, ContinuationToken: token }),
    );
    const keys = (page.Contents ?? []).map((object) => object.Key).filter((key) => key && !key.endsWith("/"));
    await Promise.all(
      keys.map((key) =>
        client.send(
          new CopyObjectCommand({
            Bucket: bucket,
            CopySource: `${bucket}/${encodeURIComponent(key!).replaceAll("%2F", "/")}`,
            Key: target + key!.slice(DEFAULT_LIBRARY_PREFIX.length),
          }),
        ),
      ),
    );
    copied += keys.length;
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return copied;
}
