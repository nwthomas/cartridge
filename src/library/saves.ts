import { accountPrefix } from "./names";

export interface LocalSaveInfo {
  updatedAt: number;
  dirty: boolean;
  syncedEtag: string | null;
}

export interface RemoteSaveInfo {
  etag: string | null;
  lastModified: number;
}

export interface RemoteSave extends RemoteSaveInfo {
  url: string;
}

export type SaveChoice = "local" | "remote" | "none";

export function chooseSave(local: LocalSaveInfo | null, remote: RemoteSaveInfo | null): SaveChoice {
  if (!local && !remote) return "none";
  if (!remote) return "local";
  if (!local) return "remote";
  if (local.dirty) return "local";
  if (local.syncedEtag && remote.etag) return local.syncedEtag === remote.etag ? "local" : "remote";
  return remote.lastModified > local.updatedAt ? "remote" : "local";
}

export function saveKeyForName(accountId: string, romName: string): string {
  return `${accountPrefix(accountId)}saves/${romName}.sav`;
}

export const MAX_SAVE_BYTES = 1024 * 1024;
