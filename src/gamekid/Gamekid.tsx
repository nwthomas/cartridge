"use client";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { Emulator } from "../core/emulator";

// Temporary smoke test for the Next.js migration; replaced by the handheld below.
export function Gamekid() {
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    Emulator.create().then(
      (e) => {
        Object.assign(globalThis, { __gamekid: e });
        setStatus(`ready ${e.version}`);
      },
      (err: unknown) => setStatus(`error ${String(err)}`),
    );
  }, []);
  return (
    <p {...stylex.props(styles.p)} data-testid="status">
      {status}
    </p>
  );
}

const styles = stylex.create({ p: { color: "rgb(95, 211, 141)", fontFamily: "monospace" } });
