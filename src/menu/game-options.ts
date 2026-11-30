import type { CatalogEntry } from "../library/catalog";

export type GameAction = "remove-download" | "delete";

export interface GameOption {
  action: GameAction;
  label: string;
}

export function gameOptions(entry: Pick<CatalogEntry, "local" | "remote">): GameOption[] {
  const options: GameOption[] = [];
  if (entry.local) options.push({ action: "remove-download", label: "Remove download" });
  if (entry.remote) options.push({ action: "delete", label: "Delete from library" });
  return options;
}
