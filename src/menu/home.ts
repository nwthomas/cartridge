export type HomeAction = "resume" | "play" | "upload" | "colors" | "system" | "logout";

export interface HomeItem {
  action: HomeAction;
  label: string;
}

export function homeItems(pausedGameTitle: string | null): HomeItem[] {
  const items: HomeItem[] = [];
  if (pausedGameTitle) items.push({ action: "resume", label: `Resume ${pausedGameTitle}` });
  items.push(
    { action: "play", label: "Library" },
    { action: "upload", label: "Upload" },
    { action: "colors", label: "Shell Color" },
    { action: "system", label: "System Info" },
    { action: "logout", label: "Logout" },
  );
  return items;
}
