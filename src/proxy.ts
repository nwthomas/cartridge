// Login gate (only when LOGIN_CODE is set). Pages redirect to /login; API routes get a
// 401. What a PWA needs to install and start offline stays public: the manifest, icons,
// service worker, worklet, fonts and Next's static assets. None of them contain ROMs or secrets.
import { NextResponse, type NextRequest } from "next/server";
import { isValidSession, loginCode, SESSION_COOKIE } from "./server/session";

export async function proxy(request: NextRequest) {
  const code = loginCode();
  if (!code) return NextResponse.next();
  if (await isValidSession(request.cookies.get(SESSION_COOKIE)?.value, code)) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/((?!login|_next/static|_next/image|favicon\\.svg|icons/|fonts/|manifest\\.webmanifest|sw\\.js|audio-worklet\\.js|robots\\.txt).*)",
  ],
};
