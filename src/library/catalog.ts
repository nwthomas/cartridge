// The game list the menu shows: ROMs in the bucket merged with ROMs downloaded to this
// device. Pure, so it's unit-tested; the I/O lives in local.ts and remote.ts.
import type { System } from "../core/types";
import { displayTitle, systemForName } from "./names";

/** A ROM as listed by the server (GET /api/roms). */
export interface RemoteRom {
  name: string;
  size: number;
  uploadedAt: string | null;
}

/** A ROM stored on this device (metadata only; bytes are stored separately). */
export interface LocalRom {
  name: string;
  size: number;
  savedAt: number;
  lastPlayedAt: number | null;
}

export interface CatalogEntry {
  name: string;
  title: string;
  system: System;
  size: number;
  /** Downloaded to this device: playable offline. */
  local: boolean;
  /** In the bucket (null when the bucket couldn't be reached). */
  remote: boolean | null;
  lastPlayedAt: number | null;
}

/**
 * Merges both lists by name. `remote` is null when offline or the server failed, in
 * which case local ROMs are shown with `remote: null`. Recently played games come
 * first, then the rest alphabetically.
 */
export function mergeCatalog(remote: readonly RemoteRom[] | null, local: readonly LocalRom[]): CatalogEntry[] {
  const entries = new Map<string, CatalogEntry>();
  for (const rom of remote ?? []) {
    const system = systemForName(rom.name);
    if (!system) continue;
    entries.set(rom.name, {
      name: rom.name,
      title: displayTitle(rom.name),
      system,
      size: rom.size,
      local: false,
      remote: true,
      lastPlayedAt: null,
    });
  }
  for (const rom of local) {
    const system = systemForName(rom.name);
    if (!system) continue;
    const existing = entries.get(rom.name);
    entries.set(rom.name, {
      name: rom.name,
      title: displayTitle(rom.name),
      system,
      size: existing?.size ?? rom.size,
      local: true,
      remote: remote === null ? null : existing !== undefined,
      lastPlayedAt: rom.lastPlayedAt,
    });
  }
  return [...entries.values()].sort((a, b) => {
    if (a.lastPlayedAt !== b.lastPlayedAt) return (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0);
    return a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
  });
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
