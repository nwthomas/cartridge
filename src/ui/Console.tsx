"use client";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import type { FrameBuffer } from "../core/shared";
import { Button, type System } from "../core/types";
import { SHELL_COLORS, type ShellColorId } from "./colors";
import { dpadMask, faceMask } from "../input/touch";

interface Props {
  frames: FrameBuffer | null;
  /** System of the loaded game (sets the screen's shape), or null for the menu's 3:2. */
  system: System | null;
  /** Show game frames (false: the screen shows `menu`). */
  showGame: boolean;
  /** Buttons currently held (keyboard + touch), for the pressed look. */
  held: number;
  color: ShellColorId;
  onTouchMask: (mask: number) => void;
  /** Tap on the MENU button. */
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

/** Width:height of the screen: GBA 240×160, GB/GBC 160×144. */
const ASPECT: Record<System, string> = { gba: "3 / 2", gbc: "10 / 9", gb: "10 / 9" };

/**
 * A flat, phone-shaped handheld: the game screen full-width on top, a shell-coloured
 * control panel below (after the Game Boy Color's look, with L/R on the panel's top
 * corners).
 */
export function Console({ frames, system, showGame, held, color, onTouchMask, onMenu, menu }: Props) {
  const palette = SHELL_COLORS[color];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useFrameRenderer(canvasRef, frames, showGame);
  useTouchControls(panelRef, onTouchMask, onMenu);

  const is = (bits: number) => (held & bits) !== 0;
  const aspect = system ? ASPECT[system] : "3 / 2";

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
          {/* The menu covers the whole black area, not just the game screen. */}
          {!showGame && <div {...stylex.props(styles.menu)}>{menu}</div>}
        </div>

        <div ref={panelRef} {...stylex.props(styles.panel)} data-testid="controls">
          <div data-control="l" {...stylex.props(styles.shoulder, styles.shoulderL, is(Button.L) && styles.pressed)}>
            L
          </div>
          <div data-control="r" {...stylex.props(styles.shoulder, styles.shoulderR, is(Button.R) && styles.pressed)}>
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
            <SmallButton control="menu" label="MENU" pressed={false} />
            <div {...stylex.props(styles.pair)}>
              <SmallButton control="select" label="SELECT" pressed={is(Button.Select)} />
              <SmallButton control="start" label="START" pressed={is(Button.Start)} />
            </div>
            <span {...stylex.props(styles.spacer)} />
          </div>
        </div>
      </div>
    </div>
  );
}

function SmallButton({ control, label, pressed }: { control: Control; label: string; pressed: boolean }) {
  return (
    <div {...stylex.props(styles.small)}>
      <div data-control={control} {...stylex.props(styles.dot, pressed && styles.pressed)} />
      <span {...stylex.props(styles.smallLabel)}>{label}</span>
    </div>
  );
}

/** Copies each new frame from shared memory onto the canvas, once per display refresh. */
/** Draws only while the game is on screen; the menu covers it otherwise. */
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

/**
 * One handler for the whole panel: each finger is assigned to the nearest control under
 * it (with generous slop) and tracked, so the D-pad and A/B follow a sliding thumb and
 * several fingers work at once. Reports the OR of all touches.
 */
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

    const center = (control: Control) => {
      const r = panel.querySelector(`[data-control="${control}"]`)!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.max(r.width, r.height) / 2 };
    };
    // Measured when a touch starts, not on every move (layout can't change mid-touch).
    let geometry = { dpad: center("dpad"), a: center("a"), b: center("b") };

    const controlAt = (x: number, y: number): Control | null => {
      // The shoulders are thin strips and thumbs reaching up for them land low, so they own
      // the panel's top band down to halfway between the strips and the D-pad/A/B: L on
      // the left half, R on the right. (Otherwise the D-pad's slop takes such a touch.)
      const panelRect = panel.getBoundingClientRect();
      const shoulderBottom = panel.querySelector('[data-control="l"]')!.getBoundingClientRect().bottom;
      const controlsTop = Math.min(
        ...(["dpad", "a", "b"] as const).map(
          (c) => panel.querySelector(`[data-control="${c}"]`)!.getBoundingClientRect().top,
        ),
      );
      if (y < (shoulderBottom + controlsTop) / 2) return x < panelRect.left + panelRect.width / 2 ? "l" : "r";

      let best: { control: Control; distance: number } | null = null;
      for (const el of panel.querySelectorAll<HTMLElement>("[data-control]")) {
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
      const control = controlAt(e.clientX, e.clientY);
      if (!control) return;
      e.preventDefault();
      geometry = { dpad: center("dpad"), a: center("a"), b: center("b") };
      try {
        panel.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers can't be captured; moves over the panel still track.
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

    panel.addEventListener("pointerdown", down);
    panel.addEventListener("pointermove", move);
    panel.addEventListener("pointerup", up);
    panel.addEventListener("pointercancel", up);
    panel.addEventListener("lostpointercapture", up);
    return () => {
      document.removeEventListener("visibilitychange", release);
      panel.removeEventListener("pointerdown", down);
      panel.removeEventListener("pointermove", move);
      panel.removeEventListener("pointerup", up);
      panel.removeEventListener("pointercancel", up);
      panel.removeEventListener("lostpointercapture", up);
    };
  }, [panelRef]);
}

// The palette arrives as CSS custom properties, so every control can follow the shell colour.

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
    "--gk-shell": shell,
    "--gk-control": control,
    "--gk-pressed": pressed,
    "--gk-ink": ink,
  }),
  device: {
    display: "flex",
    flexDirection: "column",
    width: "100%",
    maxWidth: "480px",
    height: "100%",
    backgroundColor: "var(--gk-shell)",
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
  // Under half the screen height, so every control is within thumb reach.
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
    backgroundColor: "var(--gk-control)",
    color: "var(--gk-shell)",
    fontFamily: '"Pretendo", system-ui, -apple-system, sans-serif',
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
    backgroundColor: "var(--gk-control)",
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
    backgroundColor: "var(--gk-pressed)",
  },
  armUp: { left: "33.5%", top: 0 },
  armDown: { left: "33.5%", bottom: 0 },
  armLeft: { top: "33.5%", left: 0, width: "33.5%", height: "33%" },
  armRight: { top: "33.5%", right: 0, width: "33.5%", height: "33%" },
  hub: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: "13%",
    height: "13%",
    transform: "translate(-50%, -50%)",
    borderRadius: "50%",
    backgroundColor: "var(--gk-pressed)",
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
    backgroundColor: "var(--gk-control)",
    color: "var(--gk-shell)",
    fontFamily: '"Pretendo", system-ui, -apple-system, sans-serif',
    fontWeight: 800,
    fontSize: "4.6cqw",
    transition: "background-color 60ms",
  },
  a: { right: 0, top: "6%" },
  b: { left: 0, bottom: "6%" },
  pressed: {
    backgroundColor: "var(--gk-pressed)",
  },
  bottom: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingInline: "7cqw",
    paddingBottom: "2cqw",
  },
  pair: {
    display: "flex",
    gap: "8cqw",
  },
  spacer: {
    width: "9cqw",
  },
  // Flex, not grid: a label wider than the column (SELECT) would widen a grid track to
  // the right and push the dot off-centre; a flex item overflows evenly on both sides.
  small: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1.2cqw",
    width: "9cqw",
  },
  dot: {
    width: "5cqw",
    height: "5cqw",
    borderRadius: "50%",
    backgroundColor: "var(--gk-control)",
  },
  smallLabel: {
    color: "var(--gk-ink)",
    fontFamily: '"Pretendo", system-ui, -apple-system, sans-serif',
    fontWeight: 700,
    fontSize: "2.4cqw",
    letterSpacing: "0.08em",
    // Letter spacing trails the last letter too; cancel it so the word centres.
    marginInlineEnd: "-0.08em",
    pointerEvents: "none",
  },
});
