// ROM file names and storage keys. Shared by the server (validating uploads) and the
// client (deciding what can be uploaded), so both agree on what's allowed.
import type { System } from "../core/types";

/** Largest cartridge: GBA ROMs top out at 32 MiB. */
export const MAX_ROM_BYTES = 32 * 1024 * 1024;

/** Every ROM lives under this prefix in the bucket. */
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Every account's files live under users/<account id>/ in the bucket. The id comes from
 * the server-side session (a UUID), never from the request.
 */
export function accountPrefix(accountId: string): string {
  if (!ACCOUNT_ID.test(accountId)) throw new Error("Invalid account id");
  return `users/${accountId}/`;
}

/**
 * The library every new account starts with (copied in on first sign-in). It sits outside
 * users/, so no account can reach it through the API; its layout mirrors an account's
 * folder (roms/, saves/). Managed with `make default-library`.
 */
export const DEFAULT_LIBRARY_PREFIX = "default-library/";

/** Where an account's ROMs live. */
export function romPrefix(accountId: string): string {
  return `${accountPrefix(accountId)}roms/`;
}

const EXTENSIONS: Readonly<Record<string, System>> = {
  ".gb": "gb",
  ".gbc": "gbc",
  ".gba": "gba",
};

/** The system a file name implies, or null if it isn't a ROM we accept. */
export function systemForName(name: string): System | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return EXTENSIONS[name.slice(dot).toLowerCase()] ?? null;
}

/**
 * Normalizes an uploaded file name into a safe, stable name: no paths, no control or
 * reserved characters, collapsed whitespace, lowercase extension. Returns null when
 * nothing usable is left or the extension isn't a ROM.
 */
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

/** The ROM name for a bucket key, or null for keys outside the ROM prefix or not ROMs. */
export function nameForKey(accountId: string, key: string): string | null {
  const prefix = romPrefix(accountId);
  if (!key.startsWith(prefix)) return null;
  const name = key.slice(prefix.length);
  return cleanRomName(name) === name ? name : null;
}

/** The title shown in menus: the file name without its extension. */
export function displayTitle(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}
