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
import { saveKeyForName, type RemoteSave } from "../library/saves";
import { createStorage, type Storage } from "./s3-client";

const URL_TTL_S = 15 * 60;
const LIST_CACHE_TTL_MS = 30_000;

let storage: Storage | null = null;
const getStorage = () => (storage ??= createStorage());

// Listing an account's ROMs pages through storage; a short-lived per-account
// cache keeps menu navigation from re-listing every time. Uploads and deletes
// invalidate it, and `?fresh=1` bypasses it.
const listCache = new Map<string, { at: number; roms: RemoteRom[] }>();

export function invalidateRomList(accountId: string): void {
  listCache.delete(accountId);
}

export async function listRoms(accountId: string, fresh = false): Promise<RemoteRom[]> {
  if (!fresh) {
    const hit = listCache.get(accountId);
    if (hit && Date.now() - hit.at < LIST_CACHE_TTL_MS) return hit.roms;
  }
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
  // The client sorts the merged catalog; sorting here only costs CPU.
  if (listCache.size >= 500) listCache.clear();
  listCache.set(accountId, { at: Date.now(), roms });
  return roms;
}

/** The length is signed, so storage rejects an upload of any other size. */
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

export async function deleteRom(accountId: string, name: string): Promise<void> {
  const { client, bucket } = getStorage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: keyForName(accountId, name) }));
  invalidateRomList(accountId);
}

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
