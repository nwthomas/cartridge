// Which copy of a game's save to start from: this device's or the bucket's.
import { accountPrefix } from "./names";

export interface LocalSaveInfo {
  /** When this device last wrote the save (ms). */
  updatedAt: number;
  /** Changed on this device since it was last uploaded. */
  dirty: boolean;
  /** ETag of the bucket copy this device last uploaded or downloaded, if known. */
  syncedEtag: string | null;
}

export interface RemoteSaveInfo {
  etag: string | null;
  /** Upload time (ms). */
  lastModified: number;
}

export type SaveChoice = "local" | "remote" | "none";

/**
 * Progress made on this device that hasn't reached the bucket always wins. Otherwise
 * the bucket's copy wins when it isn't the one this device last synced, i.e. another
 * device saved since. Without ETags, the newer timestamp wins.
 */
export function chooseSave(local: LocalSaveInfo | null, remote: RemoteSaveInfo | null): SaveChoice {
  if (!local && !remote) return "none";
  if (!remote) return "local";
  if (!local) return "remote";
  if (local.dirty) return "local";
  if (local.syncedEtag && remote.etag) return local.syncedEtag === remote.etag ? "local" : "remote";
  return remote.lastModified > local.updatedAt ? "remote" : "local";
}

/** Bucket key for a ROM's save. */
export function saveKeyForName(accountId: string, romName: string): string {
  return `${accountPrefix(accountId)}saves/${romName}.sav`;
}

/** Cartridge saves top out at 128 KB (GBA Flash 1M; GB MBC5); allow headroom. */
export const MAX_SAVE_BYTES = 1024 * 1024;
