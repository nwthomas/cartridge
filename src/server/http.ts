import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { findSession, type SessionAccount } from "./accounts";
import { SESSION_COOKIE } from "./session";
import { cleanRomName } from "../library/names";
import { StorageNotConfiguredError } from "./s3-client";

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Turns a storage failure into a JSON error the on-screen menu can show. */
export function storageError(error: unknown): NextResponse {
  if (error instanceof StorageNotConfiguredError) return json({ error: error.message }, 503);
  console.error("cartridge: storage request failed", error);
  return json({ error: `Storage request failed (${error instanceof Error ? error.name : "unknown error"})` }, 502);
}

/** A ROM name from a request, accepted only if it's already in its clean form. */
export function parseRomName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  return cleanRomName(raw) === raw ? raw : null;
}

/** A byte size from a request body, within (0, max]. */
export function parseSize(raw: unknown, max: number): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 && raw <= max ? raw : null;
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

/**
 * The signed-in account, or the error response to return. The proxy already gates /api;
 * routes check again (and need the account id to scope every bucket key to it).
 */
export async function requireAccount(): Promise<SessionAccount | NextResponse> {
  try {
    const session = await findSession((await cookies()).get(SESSION_COOKIE)?.value);
    return session ?? json({ error: "Not signed in" }, 401);
  } catch {
    return json({ error: "Sign-in is unavailable" }, 503);
  }
}
