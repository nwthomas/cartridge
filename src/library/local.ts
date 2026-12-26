import type { LocalRom } from "./catalog";
import type { LocalSaveInfo } from "./saves";

const DB_VERSION = 2;
const ACCOUNT_KEY = "cartridge.account";
const META = "roms";
const DATA = "romData";
const SAVES = "saves";

let dbPromise: Promise<IDBDatabase> | null = null;
let accountPromise: Promise<string | null> | null = null;

function currentAccount(): Promise<string | null> {
  accountPromise ??= (async () => {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (response.ok) {
        const { accountId } = (await response.json()) as { accountId: string };
        localStorage.setItem(ACCOUNT_KEY, accountId);
        return accountId;
      }
      if (response.status === 401) localStorage.removeItem(ACCOUNT_KEY);
    } catch {
      // Offline: use the account last signed in on this device.
    }
    return localStorage.getItem(ACCOUNT_KEY);
  })();
  return accountPromise;
}

export function forgetAccount(): void {
  localStorage.removeItem(ACCOUNT_KEY);
  accountPromise = null;
  void dbPromise?.then((db) => db.close()).catch(() => {});
  dbPromise = null;
}

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= currentAccount().then((accountId) => {
    if (!accountId) throw new Error("Not signed in on this device. Connect and sign in first.");
    return openAccountDb(`cartridge:${accountId}`);
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function openAccountDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, DB_VERSION);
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

export class StorageFullError extends Error {
  constructor() {
    super("This device is out of storage space.");
    this.name = "StorageFullError";
  }
}

/** Wait for a write transaction, turning a quota failure into something the app can show. */
async function commit(tx: IDBTransaction): Promise<void> {
  try {
    await done(tx);
  } catch (error) {
    // Safari reports quota exhaustion as NotAllowedError in some private modes.
    if (error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NotAllowedError"))
      throw new StorageFullError();
    throw error;
  }
}

export async function listLocalRoms(): Promise<LocalRom[]> {
  const db = await openDb();
  return result(db.transaction(META).objectStore(META).getAll() as IDBRequest<LocalRom[]>);
}

export async function readLocalRom(name: string): Promise<Uint8Array | null> {
  const db = await openDb();
  const stored = await result(
    db.transaction(DATA).objectStore(DATA).get(name) as IDBRequest<ArrayBuffer | Blob | undefined>,
  );
  if (!stored) return null;
  // A stored Blob may no longer be readable (its file moved or was deleted);
  // callers treat that as a missing download and re-fetch from storage.
  return stored instanceof Blob ? new Uint8Array(await stored.arrayBuffer()) : new Uint8Array(stored);
}

export async function saveLocalRom(name: string, bytes: Uint8Array | Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, DATA], "readwrite");
  const previous = await result(tx.objectStore(META).get(name) as IDBRequest<LocalRom | undefined>);
  // A Blob goes in as-is: the browser keeps it out of line on disk, so a big
  // ROM isn't copied into memory. A Uint8Array caller may hand the same
  // buffer to the worker next, so own it first.
  const stored = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes;
  const size = bytes instanceof Uint8Array ? bytes.byteLength : bytes.size;
  tx.objectStore(DATA).put(stored, name);
  const meta: LocalRom = {
    name,
    size,
    savedAt: Date.now(),
    lastPlayedAt: previous?.lastPlayedAt ?? null,
  };
  tx.objectStore(META).put(meta);
  await commit(tx);
}

export async function markPlayed(name: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(META, "readwrite");
  const meta = await result(tx.objectStore(META).get(name) as IDBRequest<LocalRom | undefined>);
  if (meta) tx.objectStore(META).put({ ...meta, lastPlayedAt: Date.now() });
  await commit(tx);
}

export async function deleteLocalRom(name: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, DATA], "readwrite");
  tx.objectStore(META).delete(name);
  tx.objectStore(DATA).delete(name);
  await commit(tx);
}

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
  await commit(tx);
}

export async function storeSyncedSave(name: string, bytes: Uint8Array, etag: string | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVES, "readwrite");
  const save: LocalSave = { name, bytes: bytes.slice().buffer, updatedAt: Date.now(), dirty: false, syncedEtag: etag };
  tx.objectStore(SAVES).put(save);
  await commit(tx);
}

export async function markSaveSynced(name: string, uploadedVersion: number, etag: string | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVES, "readwrite");
  const save = await result(tx.objectStore(SAVES).get(name) as IDBRequest<LocalSave | undefined>);
  if (save && save.updatedAt === uploadedVersion)
    tx.objectStore(SAVES).put({ ...save, dirty: false, syncedEtag: etag });
  await commit(tx);
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) || ((await navigator.storage?.persist?.()) ?? false);
  } catch {
    return false;
  }
}

export async function estimateStorage(): Promise<{ usage: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return estimate?.usage != null && estimate.quota != null ? { usage: estimate.usage, quota: estimate.quota } : null;
  } catch {
    return null;
  }
}
