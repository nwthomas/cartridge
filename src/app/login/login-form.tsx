"use client";

import * as stylex from "@stylexjs/stylex";
import { useActionState } from "react";
import { colors, fonts, radii, space } from "../../styles/tokens.stylex";
import { login, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null });

  return (
    <main {...stylex.props(styles.page)}>
      <form action={action} {...stylex.props(styles.card)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/favicon.svg" alt="" width={56} height={56} />
        <h1 {...stylex.props(styles.title)}>Gamekid</h1>
        <input type="hidden" name="next" value={next} />
        <input
          name="code"
          type="password"
          autoComplete="current-password"
          placeholder="Login code"
          aria-label="Login code"
          required
          autoFocus
          {...stylex.props(styles.input)}
        />
        <button type="submit" disabled={pending} {...stylex.props(styles.button)}>
          {pending ? "Checking…" : "Sign in"}
        </button>
        {state.error && (
          <p role="alert" {...stylex.props(styles.error)}>
            {state.error}
          </p>
        )}
      </form>
    </main>
  );
}

const styles = stylex.create({
  page: {
    minHeight: "100dvh",
    display: "grid",
    placeItems: "center",
    padding: space.lg,
    backgroundColor: colors.bg,
    color: colors.text,
    fontFamily: fonts.body,
  },
  card: {
    display: "grid",
    justifyItems: "center",
    gap: space.md,
    width: "min(320px, 100%)",
    padding: space.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  title: {
    margin: 0,
    fontSize: "22px",
  },
  input: {
    width: "100%",
    paddingBlock: space.sm,
    paddingInline: space.md,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.textMuted,
    borderRadius: radii.sm,
    backgroundColor: colors.bg,
    color: colors.text,
    fontSize: "16px",
  },
  button: {
    width: "100%",
    paddingBlock: space.sm,
    borderWidth: 0,
    borderRadius: radii.sm,
    backgroundColor: colors.ok,
    color: colors.bg,
    fontSize: "16px",
    fontWeight: 700,
    cursor: "pointer",
  },
  error: {
    margin: 0,
    color: colors.error,
    fontSize: "14px",
  },
});
