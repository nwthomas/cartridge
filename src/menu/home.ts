export type HomeAction = "resume" | "play" | "upload" | "colors" | "controls" | "system";

export interface HomeItem {
  action: HomeAction;
  label: string;
}

/** The main menu. "Resume" leads when a game is paused, so A goes straight back to it. */
export function homeItems(pausedGameTitle: string | null): HomeItem[] {
  const items: HomeItem[] = [];
  if (pausedGameTitle) items.push({ action: "resume", label: `Resume ${pausedGameTitle}` });
  items.push(
    { action: "play", label: "Play a game" },
    { action: "upload", label: "Upload a game" },
    { action: "colors", label: "Shell color" },
    { action: "controls", label: "Controls" },
    { action: "system", label: "System info" },
  );
  return items;
}
