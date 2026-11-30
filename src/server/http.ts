import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { cleanRomName } from "../library/names";
import { findSession, type SessionAccount } from "./accounts";
import { StorageNotConfiguredError } from "./s3-client";
import { SESSION_COOKIE } from "./session";

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function storageError(error: unknown): NextResponse {
  if (error instanceof StorageNotConfiguredError) return json({ error: error.message }, 503);
  console.error("cartridge: storage request failed", error);
  return json({ error: `Storage request failed (${error instanceof Error ? error.name : "unknown error"})` }, 502);
}

export function parseRomName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  return cleanRomName(raw) === raw ? raw : null;
}

export function parseSize(raw: unknown, max: number): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 && raw <= max ? raw : null;
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export const nameParam = (request: Request) => parseRomName(new URL(request.url).searchParams.get("name"));

export function withAccount(
  handler: (account: SessionAccount, request: Request) => Promise<NextResponse>,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    let account: SessionAccount | null;
    try {
      account = await findSession((await cookies()).get(SESSION_COOKIE)?.value);
    } catch {
      return json({ error: "Sign-in is unavailable" }, 503);
    }
    if (!account) return json({ error: "Not signed in" }, 401);
    try {
      return await handler(account, request);
    } catch (error) {
      return storageError(error);
    }
  };
}
