import type { System } from "../core/types";

export const MAX_ROM_BYTES = 32 * 1024 * 1024;

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function accountPrefix(accountId: string): string {
  if (!ACCOUNT_ID.test(accountId)) throw new Error("Invalid account id");
  return `users/${accountId}/`;
}

export const DEFAULT_LIBRARY_PREFIX = "default-library/";

export function romPrefix(accountId: string): string {
  return `${accountPrefix(accountId)}roms/`;
}

const EXTENSIONS: Readonly<Record<string, System>> = {
  ".gb": "gb",
  ".gbc": "gbc",
  ".gba": "gba",
};

export function systemForName(name: string): System | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return EXTENSIONS[name.slice(dot).toLowerCase()] ?? null;
}

export function cleanRomName(input: string): string | null {
  const base = input.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFC")
    .replace(/\s+/g, " ")
    // oxlint-disable-next-line no-control-regex -- stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .trim();
  const dot = cleaned.lastIndexOf(".");
  if (dot <= 0) return null;
  const stem = cleaned.slice(0, dot).trim().slice(0, 120);
  const ext = cleaned.slice(dot).toLowerCase();
  if (!stem || stem.startsWith(".") || !(ext in EXTENSIONS)) return null;
  return stem + ext;
}

export function keyForName(accountId: string, name: string): string {
  return romPrefix(accountId) + name;
}

export function nameForKey(accountId: string, key: string): string | null {
  const prefix = romPrefix(accountId);
  if (!key.startsWith(prefix)) return null;
  const name = key.slice(prefix.length);
  return cleanRomName(name) === name ? name : null;
}

export function displayTitle(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}
