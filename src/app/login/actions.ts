"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createLoginCode, redeemLoginCode } from "../../server/accounts";
import { sendLoginCode } from "../../server/email";
import { clearLimit, consumeLimit, GUESS_LIMIT, SEND_LIMIT } from "../../server/rate-limit";
import { seedDefaultLibrary } from "../../server/s3";
import {
  allowedEmails,
  normalizeCode,
  normalizeEmail,
  safeRedirectPath,
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
} from "../../server/session";

export interface LoginState {
  step: "email" | "code";
  email: string;
  error: string | null;
}

const UNAVAILABLE = "Sign-in is unavailable. Try again in a moment.";

const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export async function login(previous: LoginState, form: FormData): Promise<LoginState> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const intent = form.get("intent");

  if (intent === "back") return { step: "email", email: previous.email, error: null };

  if (intent === "verify") {
    const email = normalizeEmail(form.get("email")) ?? "";
    const code = normalizeCode(form.get("code"));
    if (!email || !code) return { step: "code", email, error: "Enter the 6-digit code from the email." };

    let redeemed: Awaited<ReturnType<typeof redeemLoginCode>>;
    try {
      const wait = await consumeLimit(GUESS_LIMIT, ip);
      if (wait > 0) return { step: "code", email, error: `Too many tries. Wait ${minutes(wait)} min.` };
      redeemed = await redeemLoginCode(email, code);
    } catch (error) {
      console.error("cartridge: sign-in check failed", error);
      return { step: "code", email, error: UNAVAILABLE };
    }
    if (!redeemed) return { step: "code", email, error: "That code didn't work. Check the email and try again." };
    await clearLimit(GUESS_LIMIT, ip).catch(() => {});
    if (redeemed.created) {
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
    redirect(safeRedirectPath(form.get("next")));
  }

  const raw = String(form.get("email") ?? "");
  const email = normalizeEmail(raw);
  if (!email) return { step: "email", email: raw, error: "Enter a valid email address." };
  try {
    const wait = await consumeLimit(SEND_LIMIT, ip);
    if (wait > 0) return { step: "email", email, error: `Too many requests. Wait ${minutes(wait)} min.` };
  } catch (error) {
    console.error("cartridge: sign-in check failed", error);
    return { step: "email", email, error: UNAVAILABLE };
  }

  // Same answer either way, so the page doesn't reveal who can sign in.
  if (allowedEmails().has(email)) {
    after(async () => {
      try {
        const code = await createLoginCode(email);
        if (code !== "rate-limited") await sendLoginCode(email, code);
      } catch (error) {
        console.error("cartridge: couldn't send a sign-in code", error);
      }
    });
  }
  return { step: "code", email, error: null };
}
