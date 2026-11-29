import "server-only";
import { NextResponse } from "next/server";
import { StorageNotConfiguredError } from "../../../server/s3";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Turns a storage failure into a JSON error the on-screen menu can show. */
export function storageError(error: unknown): NextResponse {
  if (error instanceof StorageNotConfiguredError) return json({ error: error.message }, 503);
  console.error("gamekid: storage request failed", error);
  const detail = error instanceof Error ? error.name : "unknown error";
  return json({ error: `Storage request failed (${detail})` }, 502);
}
