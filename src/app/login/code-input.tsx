"use client";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";

const LENGTH = 6;
const empty = () => Array<string>(LENGTH).fill("");

interface Props {
  /** Submits the form; called once all six digits are in. */
  onComplete: (form: HTMLFormElement) => void;
  /** Clears the boxes and refocuses the first whenever this changes (e.g. a wrong code). */
  resetKey: unknown;
  busy: boolean;
}

export function CodeInput({ onComplete, resetKey, busy }: Props) {
  const [digits, setDigits] = useState(empty);
  const [seen, setSeen] = useState(resetKey);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  if (seen !== resetKey) {
    setSeen(resetKey);
    setDigits(empty());
  }
  useEffect(() => boxes.current[0]?.focus(), [resetKey]);

  const focus = (index: number) => boxes.current[Math.max(0, Math.min(LENGTH - 1, index))]?.focus();

  /** Writes `text`'s digits from box `start` on; typing, pasting and autofill all land here. */
  const fill = (start: number, text: string) => {
    const incoming = text.replace(/\D/g, "").slice(0, LENGTH - start);
    if (!incoming) return;
    const next = [...digits];
    for (let i = 0; i < incoming.length; i++) next[start + i] = incoming[i];
    setDigits(next);
    focus(start + incoming.length);
    if (next.every(Boolean)) {
      const form = boxes.current[0]?.form;
      // After React commits, so the hidden field carries the full code.
      if (form) requestAnimationFrame(() => onComplete(form));
    }
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index]) {
      event.preventDefault();
      const next = [...digits];
      next[index - 1 < 0 ? 0 : index - 1] = "";
      setDigits(next);
      focus(index - 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focus(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focus(index + 1);
    } else if (event.key === "Enter" && !digits.every(Boolean)) {
      event.preventDefault();
    }
  };

  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    fill(index, event.clipboardData.getData("text"));
  };

  return (
    <div role="group" aria-label="6-digit code" {...stylex.props(styles.row)}>
      <input type="hidden" name="code" value={digits.join("")} />
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            boxes.current[index] = element;
          }}
          value={digit}
          aria-label={`Digit ${index + 1}`}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          readOnly={busy}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "") {
              const next = [...digits];
              next[index] = "";
              setDigits(next);
            } else {
              // A box may briefly hold its old digit plus the new one, or a whole autofilled code.
              fill(index, digit && value.length === 2 ? value.replace(digit, "") || value : value);
            }
          }}
          onKeyDown={(event) => onKeyDown(index, event)}
          onPaste={(event) => onPaste(index, event)}
          onFocus={(event) => event.target.select()}
          {...stylex.props(styles.box)}
        />
      ))}
    </div>
  );
}

const styles = stylex.create({
  row: {
    display: "grid",
    gridTemplateColumns: "repeat(6, 1fr)",
    gap: "8px",
  },
  box: {
    width: "100%",
    minWidth: 0,
    height: "56px",
    padding: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: "#2e2e2e", ":focus": "#8a8a8a" },
    borderRadius: "8px",
    outline: "none",
    backgroundColor: "#101010",
    color: "#ededed",
    fontFamily: "inherit",
    fontSize: "22px",
    textAlign: "center",
    caretColor: "transparent",
  },
});
