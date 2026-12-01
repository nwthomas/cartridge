"use client";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import type { FrameBuffer } from "../core/shared";
import { Button, type System } from "../core/types";
import { SHELL_COLORS, type ShellColorId } from "../menu/colors";
import { dpadMask, faceMask } from "../input/touch";

interface Props {
  frames: FrameBuffer | null;
  system: System | null;
  showGame: boolean;
  held: number;
  color: ShellColorId;
  onTouchMask: (mask: number) => void;
  onMenu: () => void;
  menu: ReactNode;
}

type Control = "dpad" | "a" | "b" | "l" | "r" | "select" | "start" | "menu";

const CONTROL_BITS: Partial<Record<Control, number>> = {
  l: Button.L,
  r: Button.R,
  select: Button.Select,
  start: Button.Start,
};

const ASPECT: Record<System, string> = { gba: "3 / 2", gbc: "10 / 9", gb: "10 / 9" };

export function Console({ frames, system, showGame, held, color, onTouchMask, onMenu, menu }: Props) {
  const palette = SHELL_COLORS[color];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useFrameRenderer(canvasRef, frames, showGame);
  useTouchControls(panelRef, onTouchMask, onMenu);

  const is = (bits: number) => (held & bits) !== 0;
  const aspect = system ? ASPECT[system] : "3 / 2";
  // GB and GBC have no shoulder buttons: hide L/R while one is playing, keep them for the menu.
  const shoulders = !(showGame && (system === "gb" || system === "gbc"));

  return (
    <div {...stylex.props(styles.root)}>
      <div
        {...stylex.props(styles.device, styles.palette(palette.shell, palette.control, palette.pressed, palette.ink))}
      >
        <div {...stylex.props(styles.top)}>
          <div {...stylex.props(styles.screen(aspect))} data-testid="screen">
            <canvas
              ref={canvasRef}
              width={240}
              height={160}
              {...stylex.props(styles.canvas, !showGame && styles.hidden)}
            />
          </div>
          {!showGame && <div {...stylex.props(styles.menu)}>{menu}</div>}
        </div>

        <div ref={panelRef} {...stylex.props(styles.panel)} data-testid="controls">
          <div
            data-control="l"
            data-off={shoulders ? undefined : ""}
            aria-hidden={!shoulders}
            {...stylex.props(
              styles.shoulder,
              styles.shoulderL,
              is(Button.L) && styles.pressed,
              !shoulders && styles.off,
            )}
          >
            L
          </div>
          <div
            data-control="r"
            data-off={shoulders ? undefined : ""}
            aria-hidden={!shoulders}
            {...stylex.props(
              styles.shoulder,
              styles.shoulderR,
              is(Button.R) && styles.pressed,
              !shoulders && styles.off,
            )}
          >
            R
          </div>

          <div {...stylex.props(styles.middle)}>
            <div data-control="dpad" {...stylex.props(styles.dpad)} aria-label="D-pad">
              <div {...stylex.props(styles.arm, styles.armV)} />
              <div {...stylex.props(styles.arm, styles.armH)} />
              <div {...stylex.props(styles.armPress, styles.armUp, is(Button.Up) && styles.armPressed)} />
              <div {...stylex.props(styles.armPress, styles.armDown, is(Button.Down) && styles.armPressed)} />
              <div {...stylex.props(styles.armPress, styles.armLeft, is(Button.Left) && styles.armPressed)} />
              <div {...stylex.props(styles.armPress, styles.armRight, is(Button.Right) && styles.armPressed)} />
              <div {...stylex.props(styles.hub)} />
            </div>
            <div {...stylex.props(styles.face)}>
              <div data-control="b" {...stylex.props(styles.round, styles.b, is(Button.B) && styles.pressed)}>
                B
              </div>
              <div data-control="a" {...stylex.props(styles.round, styles.a, is(Button.A) && styles.pressed)}>
                A
              </div>
            </div>
          </div>

          <div {...stylex.props(styles.bottom)}>
            <SmallButton control="menu" label="MENU" pressed={false} style={styles.menuButton} />
            <div {...stylex.props(styles.pair)}>
              <SmallButton control="select" label="SELECT" pressed={is(Button.Select)} />
              <SmallButton control="start" label="START" pressed={is(Button.Start)} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SmallButtonProps {
  control: Control;
  label: string;
  pressed: boolean;
  style?: stylex.StyleXStyles;
}

function SmallButton({ control, label, pressed, style }: SmallButtonProps) {
  return (
    <div {...stylex.props(styles.small, style)}>
      <div data-control={control} {...stylex.props(styles.dot, pressed && styles.pressed)} />
      <span {...stylex.props(styles.smallLabel)}>{label}</span>
    </div>
  );
}

function useFrameRenderer(canvasRef: RefObject<HTMLCanvasElement | null>, frames: FrameBuffer | null, active: boolean) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frames || !active) return;
    const ctx = canvas.getContext("2d", { alpha: false })!;
    let image: ImageData | null = null;
    let seq = 0;
    let raf = 0;
    const draw = () => {
      const frame = frames.latest(seq);
      if (frame) {
        if (!image || image.width !== frame.width || image.height !== frame.height) {
          canvas.width = frame.width;
          canvas.height = frame.height;
          image = new ImageData(frame.width, frame.height);
        }
        // ImageData can't wrap shared memory, so copy.
        new Uint32Array(image.data.buffer).set(frame.pixels);
        ctx.putImageData(image, 0, 0);
        seq = frame.seq;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [canvasRef, frames, active]);
}

function useTouchControls(
  panelRef: RefObject<HTMLDivElement | null>,
  onTouchMask: (mask: number) => void,
  onMenu: () => void,
) {
  const latest = useRef({ onTouchMask, onMenu });
  useEffect(() => {
    latest.current = { onTouchMask, onMenu };
  });

  useEffect(() => {
    const panel = panelRef.current!;
    const touches = new Map<number, { control: Control; mask: number }>();
    let reported = 0;

    const rect = (control: Control) => panel.querySelector(`[data-control="${control}"]`)!.getBoundingClientRect();
    const center = (r: DOMRect) => ({
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      r: Math.max(r.width, r.height) / 2,
    });
    const measure = () => {
      const panelRect = panel.getBoundingClientRect();
      const dpad = rect("dpad");
      const a = rect("a");
      const b = rect("b");
      return {
        // Thumbs reaching for the thin shoulder strips land low: L/R own the band down to
        // halfway between the strips and the D-pad/A/B.
        shoulderLine: (rect("l").bottom + Math.min(dpad.top, a.top, b.top)) / 2,
        midX: panelRect.left + panelRect.width / 2,
        dpad: center(dpad),
        a: center(a),
        b: center(b),
      };
    };
    let geometry = measure();

    const controlAt = (x: number, y: number): Control | null => {
      if (y < geometry.shoulderLine) {
        const shoulder = x < geometry.midX ? "l" : "r";
        return panel.querySelector(`[data-control="${shoulder}"]`)!.hasAttribute("data-off") ? null : shoulder;
      }
      let best: { control: Control; distance: number } | null = null;
      for (const el of panel.querySelectorAll<HTMLElement>("[data-control]:not([data-off])")) {
        const r = el.getBoundingClientRect();
        const slop = Math.max(14, Math.min(r.width, r.height) * 0.35);
        if (x < r.left - slop || x > r.right + slop || y < r.top - slop || y > r.bottom + slop) continue;
        const distance = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
        if (!best || distance < best.distance) best = { control: el.dataset.control as Control, distance };
      }
      return best?.control ?? null;
    };

    const maskFor = (control: Control, x: number, y: number): number => {
      const { dpad, a, b } = geometry;
      if (control === "dpad") return dpadMask(x - dpad.x, y - dpad.y, dpad.r);
      if (control === "a" || control === "b") return faceMask(x, y, a, b);
      return CONTROL_BITS[control] ?? 0;
    };

    const report = () => {
      let mask = 0;
      for (const touch of touches.values()) mask |= touch.mask;
      if (mask === reported) return;
      if (mask & ~reported) navigator.vibrate?.(8);
      reported = mask;
      latest.current.onTouchMask(mask);
    };

    const down = (e: PointerEvent) => {
      if (e.button > 0) return;
      geometry = measure();
      const control = controlAt(e.clientX, e.clientY);
      if (!control) return;
      e.preventDefault();
      try {
        panel.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers can't be captured.
      }
      touches.set(e.pointerId, { control, mask: maskFor(control, e.clientX, e.clientY) });
      report();
    };
    const move = (e: PointerEvent) => {
      const touch = touches.get(e.pointerId);
      if (!touch || !["dpad", "a", "b"].includes(touch.control)) return;
      touch.mask = maskFor(touch.control, e.clientX, e.clientY);
      report();
    };
    const up = (e: PointerEvent) => {
      const touch = touches.get(e.pointerId);
      if (!touch) return;
      touches.delete(e.pointerId);
      report();
      if (touch.control === "menu" && e.type === "pointerup") latest.current.onMenu();
    };

    // A finger down when the phone sleeps may never get its pointerup.
    const release = () => {
      if (document.visibilityState !== "hidden") return;
      touches.clear();
      report();
    };
    document.addEventListener("visibilitychange", release);

    // iOS shows its magnifier on a long press unless the touch itself is cancelled.
    const cancelTouch = (e: TouchEvent) => e.preventDefault();
    panel.addEventListener("touchstart", cancelTouch, { passive: false });
    panel.addEventListener("pointerdown", down);
    panel.addEventListener("pointermove", move);
    panel.addEventListener("pointerup", up);
    panel.addEventListener("pointercancel", up);
    panel.addEventListener("lostpointercapture", up);
    return () => {
      document.removeEventListener("visibilitychange", release);
      panel.removeEventListener("touchstart", cancelTouch);
      panel.removeEventListener("pointerdown", down);
      panel.removeEventListener("pointermove", move);
      panel.removeEventListener("pointerup", up);
      panel.removeEventListener("pointercancel", up);
      panel.removeEventListener("lostpointercapture", up);
    };
  }, [panelRef]);
}

const styles = stylex.create({
  root: {
    position: "fixed",
    inset: 0,
    display: "flex",
    justifyContent: "center",
    backgroundColor: "#000",
    touchAction: "none",
  },
  palette: (shell: string, control: string, pressed: string, ink: string) => ({
    "--shell": shell,
    "--control": control,
    "--pressed": pressed,
    "--ink": ink,
  }),
  device: {
    display: "flex",
    flexDirection: "column",
    width: "100%",
    maxWidth: "480px",
    height: "100%",
    backgroundColor: "var(--shell)",
    transition: "background-color 200ms",
  },
  top: {
    position: "relative",
    flexGrow: 1,
    minHeight: 0,
    display: "flex",
    alignItems: "center",
    backgroundColor: "#000",
    paddingTop: "env(safe-area-inset-top)",
  },
  screen: (aspect: string) => ({
    position: "relative",
    width: "100%",
    aspectRatio: aspect,
    backgroundColor: "#000",
  }),
  canvas: {
    display: "block",
    width: "100%",
    height: "100%",
    imageRendering: "pixelated",
  },
  hidden: {
    visibility: "hidden",
  },
  menu: {
    position: "absolute",
    inset: 0,
    top: "env(safe-area-inset-top)",
    containerType: "size",
  },
  panel: {
    position: "relative",
    flexShrink: 0,
    height: "min(44dvh, 118vw)",
    display: "flex",
    flexDirection: "column",
    containerType: "size",
    paddingTop: "clamp(28px, 9vw, 44px)",
    paddingBottom: "max(12px, env(safe-area-inset-bottom))",
    touchAction: "none",
    userSelect: "none",
  },
  shoulder: {
    position: "absolute",
    top: 0,
    width: "24cqw",
    height: "7cqw",
    display: "grid",
    placeItems: "center",
    backgroundColor: "var(--control)",
    color: "var(--shell)",
    fontWeight: 800,
    fontSize: "3.4cqw",
  },
  shoulderL: {
    left: 0,
    borderBottomRightRadius: "3.5cqw",
  },
  shoulderR: {
    right: 0,
    borderBottomLeftRadius: "3.5cqw",
  },
  off: {
    visibility: "hidden",
  },
  middle: {
    flexGrow: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingInline: "6cqw",
    minHeight: 0,
  },
  dpad: {
    position: "relative",
    width: "min(40cqw, 52cqh)",
    height: "min(40cqw, 52cqh)",
    flexShrink: 0,
  },
  arm: {
    position: "absolute",
    backgroundColor: "var(--control)",
    borderRadius: "2.4cqw",
  },
  armV: { left: "33.5%", width: "33%", top: 0, height: "100%" },
  armH: { top: "33.5%", height: "33%", left: 0, width: "100%" },
  armPress: {
    position: "absolute",
    width: "33%",
    height: "33.5%",
    borderRadius: "2.4cqw",
    backgroundColor: "transparent",
  },
  armPressed: {
    backgroundColor: "var(--pressed)",
  },
  armUp: { left: "33.5%", top: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  armDown: { left: "33.5%", bottom: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  armLeft: {
    top: "33.5%",
    left: 0,
    width: "33.5%",
    height: "33%",
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
  },
  armRight: {
    top: "33.5%",
    right: 0,
    width: "33.5%",
    height: "33%",
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  hub: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: "13%",
    height: "13%",
    transform: "translate(-50%, -50%)",
    borderRadius: "50%",
    backgroundColor: "var(--pressed)",
  },
  face: {
    position: "relative",
    width: "min(42cqw, 55cqh)",
    height: "min(40cqw, 52cqh)",
    flexShrink: 0,
  },
  round: {
    position: "absolute",
    width: "min(19cqw, 25cqh)",
    height: "min(19cqw, 25cqh)",
    display: "grid",
    placeItems: "center",
    borderRadius: "50%",
    backgroundColor: "var(--control)",
    color: "var(--shell)",
    fontWeight: 800,
    fontSize: "4.6cqw",
    transition: "background-color 60ms",
  },
  a: { right: 0, top: "6%" },
  b: { left: 0, bottom: "6%" },
  pressed: {
    backgroundColor: "var(--pressed)",
  },
  bottom: {
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    alignItems: "start",
    paddingInline: "6cqw",
    paddingBottom: "2cqw",
  },
  pair: {
    display: "flex",
    gap: "8cqw",
  },
  // Flex, not grid: a grid track would widen to the right for SELECT and push the dot off-centre.
  small: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1.2cqw",
    width: "9cqw",
  },
  menuButton: {
    justifySelf: "start",
    width: "auto",
  },
  dot: {
    width: "5cqw",
    height: "5cqw",
    borderRadius: "50%",
    backgroundColor: "var(--control)",
  },
  smallLabel: {
    color: "var(--ink)",
    fontWeight: 700,
    fontSize: "2.4cqw",
    letterSpacing: "0.08em",
    marginInlineEnd: "-0.08em",
    pointerEvents: "none",
  },
});
