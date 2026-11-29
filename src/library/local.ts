// ROMs downloaded to this device, in IndexedDB, so games play offline (installed PWA).
// Metadata and bytes live in separate stores so listing never loads 32 MB ROMs.
// (IndexedDB rather than OPFS: OPFS writes from the main thread need Safari 17+.)
import type { LocalRom } from "./catalog";
import type { LocalSaveInfo } from "./saves";

const DB_NAME = "gamekid";
const DB_VERSION = 2;
const META = "roms";
const DATA = "romData";
const SAVES = "saves";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "name" });
      if (!db.objectStoreNames.contains(DATA)) db.createObjectStore(DATA);
      if (!db.objectStoreNames.contains(SAVES)) db.createObjectStore(SAVES, { keyPath: "name" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The ROM database is open in an older tab; close it and retry."));
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listLocalRoms(): Promise<LocalRom[]> {
  const db = await openDb();
  return result(db.transaction(META).objectStore(META).getAll() as IDBRequest<LocalRom[]>);
}

export async function readLocalRom(name: string): Promise<Uint8Array | null> {
  const db = await openDb();
  const bytes = await result(db.transaction(DATA).objectStore(DATA).get(name) as IDBRequest<ArrayBuffer | undefined>);
  return bytes ? new Uint8Array(bytes) : null;
}

export async function saveLocalRom(name: string, bytes: Uint8Array): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, DATA], "readwrite");
  const previous = await result(tx.objectStore(META).get(name) as IDBRequest<LocalRom | undefined>);
  const copy = bytes.slice().buffer; // own the bytes: callers may transfer theirs to the worker
  tx.objectStore(DATA).put(copy, name);
  const meta: LocalRom = {
    name,
    size: bytes.byteLength,
    savedAt: Date.now(),
    lastPlayedAt: previous?.lastPlayedAt ?? null,
  };
  tx.objectStore(META).put(meta);
  await done(tx);
}

export async function markPlayed(name: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(META, "readwrite");
  const meta = await result(tx.objectStore(META).get(name) as IDBRequest<LocalRom | undefined>);
  if (meta) tx.objectStore(META).put({ ...meta, lastPlayedAt: Date.now() });
  await done(tx);
}

export async function deleteLocalRom(name: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, DATA], "readwrite");
  tx.objectStore(META).delete(name);
  tx.objectStore(DATA).delete(name);
  await done(tx);
}

// --- Saves -----------------------------------------------------------------------
// One cartridge save per ROM. `dirty` marks progress not yet uploaded to the bucket.

export interface LocalSave extends LocalSaveInfo {
  name: string;
  bytes: ArrayBuffer;
}

export async function readLocalSave(name: string): Promise<LocalSave | null> {
  const db = await openDb();
  return (
    (await result(db.transaction(SAVES).objectStore(SAVES).get(name) as IDBRequest<LocalSave | undefined>)) ?? null
  );
}

/** Stores a save written by the game on this device (not yet uploaded). */
export async function writeLocalSave(name: string, bytes: Uint8Array): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVES, "readwrite");
  const previous = await result(tx.objectStore(SAVES).get(name) as IDBRequest<LocalSave | undefined>);
  const save: LocalSave = {
    name,
    bytes: bytes.slice().buffer,
    updatedAt: Date.now(),
    dirty: true,
    syncedEtag: previous?.syncedEtag ?? null,
  };
  tx.objectStore(SAVES).put(save);
  await done(tx);
}

/** Stores a save downloaded from the bucket: in sync by definition. */
export async function storeSyncedSave(name: string, bytes: Uint8Array, etag: string | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVES, "readwrite");
  const save: LocalSave = { name, bytes: bytes.slice().buffer, updatedAt: Date.now(), dirty: false, syncedEtag: etag };
  tx.objectStore(SAVES).put(save);
  await done(tx);
}

/** Marks the uploaded version synced, unless the game wrote a newer one meanwhile. */
export async function markSaveSynced(name: string, uploadedVersion: number, etag: string | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVES, "readwrite");
  const save = await result(tx.objectStore(SAVES).get(name) as IDBRequest<LocalSave | undefined>);
  if (save && save.updatedAt === uploadedVersion)
    tx.objectStore(SAVES).put({ ...save, dirty: false, syncedEtag: etag });
  await done(tx);
}

/** Asks the browser not to evict downloaded ROMs under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) || ((await navigator.storage?.persist?.()) ?? false);
  } catch {
    return false;
  }
}
