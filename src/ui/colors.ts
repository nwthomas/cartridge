// Flat shell colours, after the Game Boy Color's lineup. `control` tints the buttons on
// that shell (light on dark shells, dark on light ones, for contrast), `pressed` is their
// held state, `ink` the colour for printed labels.
export interface ShellColor {
  name: string;
  shell: string;
  control: string;
  pressed: string;
  ink: string;
}

export const SHELL_COLORS = {
  grape: { name: "Grape", shell: "#6b4fd8", control: "#d6cdfc", pressed: "#ab9cf2", ink: "#f1edff" },
  lavender: { name: "Lavender", shell: "#8784ee", control: "#e6e5fe", pressed: "#bdbbf8", ink: "#ffffff" },
  berry: { name: "Berry", shell: "#e0245e", control: "#fcc9d7", pressed: "#f28aa7", ink: "#fff1f5" },
  dandelion: { name: "Dandelion", shell: "#f5c21b", control: "#6e5510", pressed: "#4c3a08", ink: "#5a4400" },
  kiwi: { name: "Kiwi", shell: "#9ccc2b", control: "#4b6512", pressed: "#34470b", ink: "#2f4100" },
  teal: { name: "Teal", shell: "#12a9bd", control: "#c9f0f5", pressed: "#86d9e4", ink: "#f0fcfd" },
  atomic: { name: "Atomic Purple", shell: "#5a4c86", control: "#d3ccec", pressed: "#a99fd3", ink: "#efeafc" },
  black: { name: "Black", shell: "#26262b", control: "#9a9aa4", pressed: "#74747d", ink: "#d0d0d8" },
  white: { name: "White", shell: "#e9e9ec", control: "#5f5f68", pressed: "#45454c", ink: "#55555d" },
} as const satisfies Record<string, ShellColor>;

export type ShellColorId = keyof typeof SHELL_COLORS;

export const SHELL_COLOR_IDS = Object.keys(SHELL_COLORS) as ShellColorId[];

export const DEFAULT_SHELL: ShellColorId = "grape";

const STORAGE_KEY = "cartridge.shell";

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
