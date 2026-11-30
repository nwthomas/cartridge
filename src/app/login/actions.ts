"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createLoginCode, redeemLoginCode } from "../../server/accounts";
import { sendLoginCode } from "../../server/email";
import { seedDefaultLibrary } from "../../server/s3";
import { AttemptLimiter } from "../../server/rate-limit";
import { allowedEmails, normalizeCode, normalizeEmail, SESSION_COOKIE, SESSION_MAX_AGE_S } from "../../server/session";

export interface LoginState {
  step: "email" | "code";
  email: string;
  error: string | null;
}

// Per instance, in memory: they stop rapid abuse, the database limits are the backstop.
const sends = new AttemptLimiter(10, 10 * 60 * 1000);
const guesses = new AttemptLimiter(10, 10 * 60 * 1000);

/** Only same-site paths, so the login form can't be used as an open redirect. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));
const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong");

export async function login(previous: LoginState, form: FormData): Promise<LoginState> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const intent = form.get("intent");

  if (intent === "back") return { step: "email", email: previous.email, error: null };

  if (intent === "verify") {
    const email = normalizeEmail(form.get("email")) ?? "";
    const code = normalizeCode(form.get("code"));
    const wait = guesses.retryAfter(ip);
    if (wait > 0) return { step: "code", email, error: `Too many tries. Wait ${minutes(wait)} min.` };
    if (!email || !code) return { step: "code", email, error: "Enter the 6-digit code from the email." };

    let redeemed: Awaited<ReturnType<typeof redeemLoginCode>>;
    try {
      redeemed = await redeemLoginCode(email, code);
    } catch (error) {
      return { step: "code", email, error: message(error) };
    }
    if (!redeemed) {
      guesses.fail(ip);
      return { step: "code", email, error: "That code didn't work. Check the email and try again." };
    }
    guesses.succeed(ip);
    if (redeemed.created) {
      // A failed copy shouldn't block sign-in: the account just starts empty.
      try {
        await seedDefaultLibrary(redeemed.accountId);
      } catch (error) {
        console.error("Couldn't copy the default library for a new account", error);
      }
    }
    (await cookies()).set(SESSION_COOKIE, redeemed.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_S,
    });
    redirect(safeNext(form.get("next")));
  }

  // intent === "send"
  const raw = String(form.get("email") ?? "");
  const email = normalizeEmail(raw);
  if (!email) return { step: "email", email: raw, error: "Enter a valid email address." };
  const wait = sends.retryAfter(ip);
  if (wait > 0) return { step: "email", email, error: `Too many requests. Wait ${minutes(wait)} min.` };
  sends.fail(ip);

  // Only allowed addresses get a code, but the answer is the same either way, so the
  // page doesn't reveal who can sign in.
  if (allowedEmails().has(email)) {
    try {
      const code = await createLoginCode(email);
      if (code === "rate-limited") {
        return { step: "email", email, error: "Too many codes sent to this address. Wait a few minutes." };
      }
      await sendLoginCode(email, code);
    } catch (error) {
      return { step: "email", email, error: message(error) };
    }
  }
  return { step: "code", email, error: null };
}
