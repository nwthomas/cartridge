// Sign-in gate: every page and API request needs a live session (sessions table). Pages
// redirect to /login; API routes get a 401. What a PWA needs to install and start offline
// stays public: the manifest, icons, service worker, worklet, fonts and Next's static
// assets. None of them contain ROMs or secrets.
import { NextResponse, type NextRequest } from "next/server";
import { findSession } from "./server/accounts";
import { SESSION_COOKIE } from "./server/session";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const api = pathname.startsWith("/api/");

  let signedIn = false;
  try {
    signedIn = (await findSession(request.cookies.get(SESSION_COOKIE)?.value)) !== null;
  } catch (error) {
    // No database (or it's down): fail closed. The login page explains what's missing.
    console.error("cartridge: session check failed", error);
    if (api) return NextResponse.json({ error: "Sign-in is unavailable" }, { status: 503, headers: noStore });
  }
  if (signedIn) return NextResponse.next();

  if (api) return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: noStore });
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

const noStore = { "Cache-Control": "no-store" };

export const config = {
  matcher: [
    "/((?!login|_next/static|_next/image|favicon\\.svg|icons/|fonts/|manifest\\.webmanifest|sw\\.js|audio-worklet\\.js|robots\\.txt).*)",
  ],
};
