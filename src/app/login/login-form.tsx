"use client";

import * as stylex from "@stylexjs/stylex";
import { useActionState, useRef } from "react";
import { fonts } from "../../styles/tokens.stylex";
import { login, type LoginState } from "./actions";
import { CodeInput } from "./code-input";

interface Props {
  next: string;
  setupProblem: string | null;
}

export function LoginForm({ next, setupProblem }: Props) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {
    step: "email",
    email: "",
    error: setupProblem,
  });
  const codeStep = state.step === "code";
  const verify = useRef<HTMLButtonElement>(null);

  return (
    <div {...stylex.props(styles.page)}>
      <header {...stylex.props(styles.brand)}>
        <img src="/favicon.svg" alt="" width={16} height={16} />
        <span>Cartridge</span>
      </header>

      <main {...stylex.props(styles.main)}>
        <form action={action} {...stylex.props(styles.form)}>
          <h1 {...stylex.props(styles.title)}>{codeStep ? "Check your email" : "Log in to Cartridge"}</h1>
          {codeStep && (
            <p {...stylex.props(styles.lede)}>
              If {state.email} can sign in, a 6-digit code is on its way. It expires in 10 minutes.
            </p>
          )}

          <input type="hidden" name="next" value={next} />
          {codeStep ? (
            <>
              <input type="hidden" name="email" value={state.email} />
              {/* Auto-submit goes through this, so Enter and requestSubmit both send intent=verify. */}
              <button type="submit" name="intent" value="verify" hidden ref={verify} />
              <CodeInput
                resetKey={state}
                busy={pending}
                onComplete={(form) => verify.current && form.requestSubmit(verify.current)}
              />
              {pending && (
                <p {...stylex.props(styles.footnote, styles.checking)}>
                  Checking
                  <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.spinner)}>
                    <circle
                      cx="8"
                      cy="8"
                      r="6"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.25"
                      strokeWidth="2"
                    />
                    <path
                      d="M8 2a6 6 0 0 1 6 6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </p>
              )}
            </>
          ) : (
            <>
              <label {...stylex.props(styles.field)}>
                <span {...stylex.props(styles.label)}>Email</span>
                <input
                  key="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="Your email address"
                  defaultValue={state.email}
                  required
                  autoFocus
                  disabled={setupProblem !== null}
                  {...stylex.props(styles.input)}
                />
              </label>
              <button
                type="submit"
                name="intent"
                value="send"
                disabled={pending || setupProblem !== null}
                {...stylex.props(styles.primary)}
              >
                {pending ? "Sending…" : "Continue with email"}
              </button>
            </>
          )}

          {state.error && (
            <p role="alert" {...stylex.props(styles.error)}>
              {state.error}
            </p>
          )}

          {codeStep ? (
            <p {...stylex.props(styles.footnote)}>
              <button type="submit" name="intent" value="back" formNoValidate {...stylex.props(styles.link)}>
                <svg viewBox="0 0 8 12" aria-hidden="true" {...stylex.props(styles.chevron)}>
                  <path
                    d="M6.5 1 1.5 6l5 5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Use a different email
              </button>
            </p>
          ) : (
            <p {...stylex.props(styles.footnote)}>Site in private beta</p>
          )}
        </form>
      </main>
    </div>
  );
}

const styles = stylex.create({
  page: {
    minHeight: "100dvh",
    display: "flex",
    flexDirection: "column",
    backgroundColor: "#000",
    color: "#ededed",
    fontFamily: fonts.body,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    paddingBlock: "max(20px, env(safe-area-inset-top))",
    paddingInline: "24px",
    fontSize: "15px",
    fontWeight: 500,
  },
  main: {
    flexGrow: 1,
    display: "grid",
    placeItems: "center",
    paddingInline: "24px",
    paddingBottom: "12vh",
  },
  form: {
    display: "grid",
    gap: "16px",
    width: "min(420px, 100%)",
  },
  title: {
    margin: 0,
    marginBottom: "8px",
    textAlign: "center",
    fontSize: "28px",
    fontWeight: 500,
    letterSpacing: "-0.01em",
  },
  lede: {
    margin: 0,
    marginTop: "-8px",
    textAlign: "center",
    color: "#a1a1a1",
    fontSize: "14px",
    lineHeight: 1.5,
    overflowWrap: "anywhere",
  },
  field: {
    display: "grid",
    gap: "8px",
  },
  label: {
    color: "#8f8f8f",
    fontSize: "13px",
    fontWeight: 500,
  },
  input: {
    height: "44px",
    paddingInline: "14px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: "#2e2e2e", ":focus": "#5a5a5a" },
    borderRadius: "8px",
    outline: "none",
    backgroundColor: "#101010",
    color: "#ededed",
    fontFamily: "inherit",
    fontSize: "15px",
    "::placeholder": { color: "#5c5c5c" },
  },
  primary: {
    height: "44px",
    borderWidth: 0,
    borderRadius: "8px",
    backgroundColor: { default: "#ededed", ":hover": "#ffffff", ":disabled": "#6b6b6b" },
    color: "#0a0a0a",
    fontFamily: "inherit",
    fontSize: "15px",
    fontWeight: 500,
    cursor: { default: "pointer", ":disabled": "default" },
  },
  error: {
    margin: 0,
    textAlign: "center",
    color: "#ff8a80",
    fontSize: "14px",
    lineHeight: 1.5,
  },
  footnote: {
    margin: 0,
    textAlign: "center",
    color: "#a1a1a1",
    fontSize: "14px",
  },
  link: {
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: { default: "#ededed", ":hover": "#ffffff" },
    fontFamily: "inherit",
    fontSize: "inherit",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "baseline",
    gap: "6px",
  },
  // Cap height, sat on the baseline, so it lines up with the letters rather than the line box.
  checking: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "8px",
  },
  spinner: {
    width: "1em",
    height: "1em",
    flexShrink: 0,
    animationName: stylex.keyframes({ to: { transform: "rotate(360deg)" } }),
    animationDuration: "0.8s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
  chevron: {
    flexShrink: 0,
    width: "0.48em",
    height: "0.72em",
    overflow: "visible",
  },
});
