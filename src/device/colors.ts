// Flat shell colours, after the Game Boy Color's lineup; `ink` is the colour for printed
// labels on that shell. Buttons are the same light gray plastic on every shell, like a GBA.
export interface ShellColor {
  name: string;
  shell: string;
  ink: string;
}

export const BUTTON_GRAY = { face: "#b8b9bf", pressed: "#97989f", text: "#5d5e66" } as const;

export const SHELL_COLORS = {
  grape: { name: "Grape", shell: "#6b4fd8", ink: "#ded6ff" },
  lavender: { name: "Lavender", shell: "#8784ee", ink: "#eeedff" },
  berry: { name: "Berry", shell: "#e0245e", ink: "#ffd3df" },
  dandelion: { name: "Dandelion", shell: "#f5c21b", ink: "#7a5c00" },
  kiwi: { name: "Kiwi", shell: "#9ccc2b", ink: "#3f5600" },
  teal: { name: "Teal", shell: "#12a9bd", ink: "#d4f6fa" },
  atomic: { name: "Atomic Purple", shell: "#5a4c86", ink: "#d6cff0" },
  black: { name: "Black", shell: "#26262b", ink: "#a6a6b0" },
  white: { name: "White", shell: "#e9e9ec", ink: "#7d7d86" },
} as const satisfies Record<string, ShellColor>;

export type ShellColorId = keyof typeof SHELL_COLORS;

export const SHELL_COLOR_IDS = Object.keys(SHELL_COLORS) as ShellColorId[];

export const DEFAULT_SHELL: ShellColorId = "grape";

const STORAGE_KEY = "gamekid.shell";

export function loadShellColor(): ShellColorId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved in SHELL_COLORS) return saved as ShellColorId;
  } catch {
    // Storage unavailable (private mode): fall back to the default.
  }
  return DEFAULT_SHELL;
}

export function saveShellColor(id: ShellColorId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Not persisted; the choice still applies for this session.
  }
}
