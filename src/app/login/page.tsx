import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findSession } from "../../server/accounts";
import { allowedEmails, SESSION_COOKIE } from "../../server/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Log in to Cartridge" };

/** Problems an operator must fix before anyone can sign in (shown on the page). */
function setupProblem(): string | null {
  if (!process.env.DATABASE_URL?.trim()) return "Sign-in isn't set up yet: DATABASE_URL is missing.";
  if (allowedEmails().size === 0) return "Sign-in isn't set up yet: no addresses in ALLOWED_EMAILS.";
  return null;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/" } = await searchParams;
  const problem = setupProblem();
  if (!problem) {
    const session = await findSession((await cookies()).get(SESSION_COOKIE)?.value).catch(() => null);
    if (session) redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
  }
  return <LoginForm next={next} setupProblem={problem} />;
}
