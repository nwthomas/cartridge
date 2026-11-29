import type { CatalogEntry } from "../library/catalog";

export type GameAction = "remove-download" | "delete";

export interface GameOption {
  action: GameAction;
  label: string;
}

/**
 * What SELECT offers for a game: removing the copy on this device, and deleting it from
 * the bucket for good (only when the bucket is reachable and has it).
 */
export function gameOptions(entry: Pick<CatalogEntry, "local" | "remote">): GameOption[] {
  const options: GameOption[] = [];
  if (entry.local) options.push({ action: "remove-download", label: "Remove download" });
  if (entry.remote) options.push({ action: "delete", label: "Delete from library" });
  return options;
}
