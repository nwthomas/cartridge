"use client";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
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

const ASPECT: Record<System, number> = { gba: 3 / 2, gbc: 10 / 9, gb: 10 / 9 };

const LANDSCAPE_QUERY = "(orientation: landscape) and (max-height: 500px)";

function useLandscape(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(LANDSCAPE_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(LANDSCAPE_QUERY).matches,
    () => false,
  );
}

export function Console({ frames, system, showGame, held, color, onTouchMask, onMenu, menu }: Props) {
  const palette = SHELL_COLORS[color];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const landscape = useLandscape();

  useFrameRenderer(canvasRef, frames, showGame, landscape);
  useTouchControls(rootRef, landscape, onTouchMask, onMenu);

  const is = (bits: number) => (held & bits) !== 0;
  const ratio = system ? ASPECT[system] : ASPECT.gba;
  // GB and GBC have no shoulder buttons: hide L/R while one is playing, keep them for the menu.
  const shoulders = !(showGame && (system === "gb" || system === "gbc"));

  const top = (
    <div {...stylex.props(styles.top, landscape && styles.landTop)}>
      <div
        {...stylex.props(
          styles.screen(String(ratio)),
          landscape && styles.landScreen(`min(calc(100dvh * ${ratio}), 50vw)`),
        )}
        data-testid="screen"
      >
        <canvas ref={canvasRef} width={240} height={160} {...stylex.props(styles.canvas, !showGame && styles.hidden)} />
      </div>
      {!showGame && <div {...stylex.props(styles.menu, landscape && styles.landMenu)}>{menu}</div>}
    </div>
  );

  const shoulder = (control: "l" | "r") => (
    <div
      data-control={control}
      data-off={shoulders ? undefined : ""}
      aria-hidden={!shoulders}
      {...stylex.props(
        styles.shoulder,
        control === "l" ? styles.shoulderL : styles.shoulderR,
        landscape && styles.landShoulder,
        landscape && (control === "l" ? styles.landShoulderL : styles.landShoulderR),
        is(control === "l" ? Button.L : Button.R) && styles.shoulderPressed,
        !shoulders && styles.off,
      )}
    >
      {control.toUpperCase()}
    </div>
  );

  const dpad = (
    <div data-control="dpad" {...stylex.props(styles.dpad, landscape && styles.landDpad)} aria-label="D-pad">
      <div {...stylex.props(styles.arm, landscape && styles.landArm, styles.armV)} />
      <div {...stylex.props(styles.arm, landscape && styles.landArm, styles.armH)} />
      <div
        {...stylex.props(
          styles.armPress,
          landscape && styles.landArm,
          styles.armUp,
          is(Button.Up) && styles.armPressed,
        )}
      />
      <div
        {...stylex.props(
          styles.armPress,
          landscape && styles.landArm,
          styles.armDown,
          is(Button.Down) && styles.armPressed,
        )}
      />
      <div
        {...stylex.props(
          styles.armPress,
          landscape && styles.landArm,
          styles.armLeft,
          is(Button.Left) && styles.armPressed,
        )}
      />
      <div
        {...stylex.props(
          styles.armPress,
          landscape && styles.landArm,
          styles.armRight,
          is(Button.Right) && styles.armPressed,
        )}
      />
      <div {...stylex.props(styles.tri, styles.triUp)} />
      <div {...stylex.props(styles.tri, styles.triDown)} />
      <div {...stylex.props(styles.tri, styles.triLeft)} />
      <div {...stylex.props(styles.tri, styles.triRight)} />
      <div {...stylex.props(styles.hub)} />
    </div>
  );

  const face = (
    <div {...stylex.props(styles.face, landscape && styles.landFace)}>
      <div
        data-control="b"
        {...stylex.props(styles.round, landscape && styles.landRound, styles.b, is(Button.B) && styles.roundPressed)}
      >
        B
      </div>
      <div
        data-control="a"
        {...stylex.props(styles.round, landscape && styles.landRound, styles.a, is(Button.A) && styles.roundPressed)}
      >
        A
      </div>
    </div>
  );

  const menuButton = (
    <SmallButton control="menu" label="MENU" pressed={false} landscape={landscape} style={styles.menuButton} />
  );
  const pair = (
    <div {...stylex.props(styles.pair, landscape && styles.landPair)}>
      <SmallButton control="select" label="SELECT" pressed={is(Button.Select)} landscape={landscape} />
      <SmallButton control="start" label="START" pressed={is(Button.Start)} landscape={landscape} />
    </div>
  );

  const shell = styles.palette(palette.shell, palette.control, palette.pressed, palette.ink);

  if (landscape) {
    return (
      <div ref={rootRef} {...stylex.props(styles.root)}>
        <div {...stylex.props(styles.device, styles.landDevice, shell)}>
          <div data-pad="" data-testid="controls" {...stylex.props(styles.side, styles.sideLeft)}>
            <div {...stylex.props(styles.sideInner)}>
              {shoulder("l")}
              <div {...stylex.props(styles.landMiddle)}>{dpad}</div>
              <div {...stylex.props(styles.landBottom)}>{menuButton}</div>
            </div>
          </div>
          {top}
          <div data-pad="" {...stylex.props(styles.side, styles.sideRight)}>
            <div {...stylex.props(styles.sideInner)}>
              {shoulder("r")}
              <div {...stylex.props(styles.landMiddle)}>{face}</div>
              <div {...stylex.props(styles.landBottom)}>{pair}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.device, shell)}>
        {top}
        <div data-pad="" {...stylex.props(styles.panel)} data-testid="controls">
          <div {...stylex.props(styles.bezel)}>
            <span {...stylex.props(styles.brand)}>CARTRIDGE</span>
          </div>
          {shoulder("l")}
          {shoulder("r")}
          <div {...stylex.props(styles.middle)}>
            {dpad}
            {face}
          </div>
          <div {...stylex.props(styles.bottom)}>
            {menuButton}
            {pair}
          </div>
          <div aria-hidden={true} {...stylex.props(styles.grille)} />
        </div>
      </div>
    </div>
  );
}

interface SmallButtonProps {
  control: Control;
  label: string;
  pressed: boolean;
  landscape: boolean;
  style?: stylex.StyleXStyles;
}

function SmallButton({ control, label, pressed, landscape, style }: SmallButtonProps) {
  return (
    <div {...stylex.props(styles.small, landscape && styles.landSmall, style)}>
      <div
        data-control={control}
        {...stylex.props(styles.dot, landscape && styles.landDot, pressed && styles.dotPressed)}
      />
      <span {...stylex.props(styles.smallLabel, landscape && styles.landLabel)}>{label}</span>
    </div>
  );
}

function useFrameRenderer(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  frames: FrameBuffer | null,
  active: boolean,
  landscape: boolean,
) {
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
  }, [canvasRef, frames, active, landscape]);
}

function useTouchControls(
  rootRef: RefObject<HTMLDivElement | null>,
  landscape: boolean,
  onTouchMask: (mask: number) => void,
  onMenu: () => void,
) {
  const latest = useRef({ onTouchMask, onMenu, landscape });
  useEffect(() => {
    latest.current = { onTouchMask, onMenu, landscape };
  });

  useEffect(() => {
    const root = rootRef.current!;
    const touches = new Map<number, { control: Control; mask: number }>();
    let reported = 0;

    const onPad = (e: Event) => e.target instanceof Element && e.target.closest("[data-pad]") !== null;
    const find = (control: Control) => root.querySelector(`[data-control="${control}"]`)!;
    const rect = (control: Control) => find(control).getBoundingClientRect();
    const center = (r: DOMRect) => ({
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      r: Math.max(r.width, r.height) / 2,
    });
    const measure = () => {
      const l = rect("l");
      const r = rect("r");
      const dpad = rect("dpad");
      const a = rect("a");
      const b = rect("b");
      const lowest = Math.min(dpad.top, a.top, b.top);
      const [belowL, belowR] = latest.current.landscape ? [dpad.top, Math.min(a.top, b.top)] : [lowest, lowest];
      return {
        // Thumbs reaching for the thin shoulder strips land low: L/R own the band down to
        // halfway between the strips and the D-pad/A/B.
        shoulderLine: { l: (l.bottom + belowL) / 2, r: (r.bottom + belowR) / 2 },
        midX: (l.left + l.width / 2 + r.left + r.width / 2) / 2,
        dpad: center(dpad),
        a: center(a),
        b: center(b),
      };
    };
    let geometry = measure();

    const controlAt = (x: number, y: number): Control | null => {
      const shoulder = x < geometry.midX ? "l" : "r";
      if (y < geometry.shoulderLine[shoulder]) {
        return find(shoulder).hasAttribute("data-off") ? null : shoulder;
      }
      let best: { control: Control; distance: number } | null = null;
      for (const el of root.querySelectorAll<HTMLElement>("[data-control]:not([data-off])")) {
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
      if (e.button > 0 || !onPad(e)) return;
      geometry = measure();
      const control = controlAt(e.clientX, e.clientY);
      if (!control) return;
      e.preventDefault();
      try {
        root.setPointerCapture(e.pointerId);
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
    const cancelTouch = (e: TouchEvent) => {
      if (onPad(e)) e.preventDefault();
    };
    root.addEventListener("touchstart", cancelTouch, { passive: false });
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
    root.addEventListener("lostpointercapture", up);
    return () => {
      document.removeEventListener("visibilitychange", release);
      root.removeEventListener("touchstart", cancelTouch);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("lostpointercapture", up);
    };
  }, [rootRef]);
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
    backgroundColor: "#000",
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
    backgroundColor: "var(--shell)",
    backgroundImage:
      "linear-gradient(180deg, color-mix(in srgb, var(--shell), white 7%) 0%, var(--shell) 30%, color-mix(in srgb, var(--shell), black 14%) 100%)",
    boxShadow: "0 -0.8cqw 2.4cqw rgba(0, 0, 0, 0.5), inset 0 0.2cqw 0 rgba(255, 255, 255, 0.22)",
    borderBottomLeftRadius: "6cqw",
    borderBottomRightRadius: "6cqw",
    transition: "background-color 200ms",
    paddingTop: "clamp(28px, 9vw, 44px)",
    paddingBottom: "max(12px, env(safe-area-inset-bottom))",
    touchAction: "none",
    userSelect: "none",
  },
  // Black strip behind the shoulder tabs, with the console wordmark.
  bezel: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "7cqw",
    display: "grid",
    placeItems: "center",
    backgroundColor: "#000",
    pointerEvents: "none",
  },
  brand: {
    color: "var(--ink)",
    opacity: 0.45,
    fontWeight: 800,
    fontSize: "2.2cqw",
    letterSpacing: "0.35em",
    marginInlineEnd: "-0.35em",
  },
  grille: {
    position: "absolute",
    right: "4cqw",
    bottom: "4.5cqw",
    width: "15cqw",
    height: "8cqw",
    borderRadius: "1.2cqw",
    backgroundImage:
      "repeating-linear-gradient(64deg, transparent 0, transparent 1cqw, color-mix(in srgb, var(--shell), black 35%) 1cqw, color-mix(in srgb, var(--shell), black 35%) 1.5cqw)",
    pointerEvents: "none",
  },
  shoulder: {
    position: "absolute",
    top: 0,
    width: "24cqw",
    height: "7cqw",
    display: "grid",
    placeItems: "center",
    backgroundColor: "var(--control)",
    backgroundImage:
      "linear-gradient(180deg, color-mix(in srgb, var(--control), white 55%) 0%, var(--control) 45%, color-mix(in srgb, var(--control), black 14%) 100%)",
    boxShadow:
      "inset 0 0.3cqw 0.3cqw rgba(255, 255, 255, 0.65), inset 0 -0.4cqw 0.5cqw color-mix(in srgb, var(--control), black 22%), 0 1cqw 1.6cqw rgba(0, 0, 0, 0.45)",
    color: "var(--shell)",
    fontWeight: 800,
    fontSize: "3.4cqw",
    textShadow: "0 0.15cqw 0 rgba(255, 255, 255, 0.35)",
  },
  shoulderL: {
    left: 0,
    borderBottomRightRadius: "3.5cqw",
  },
  shoulderR: {
    right: 0,
    borderBottomLeftRadius: "3.5cqw",
  },
  shoulderPressed: {
    backgroundImage: "none",
    backgroundColor: "var(--pressed)",
    boxShadow: "inset 0 0.5cqw 1cqw rgba(0, 0, 0, 0.35)",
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
    filter: "drop-shadow(0 1cqw 1.2cqw rgba(0, 0, 0, 0.45))",
  },
  arm: {
    position: "absolute",
    backgroundColor: "var(--control)",
    backgroundImage:
      "linear-gradient(180deg, color-mix(in srgb, var(--control), white 45%), color-mix(in srgb, var(--control), black 8%))",
    boxShadow:
      "inset 0 0.3cqw 0.4cqw rgba(255, 255, 255, 0.55), inset 0 -0.5cqw 0.6cqw color-mix(in srgb, var(--control), black 25%)",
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
    backgroundImage:
      "radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--pressed), white 40%), var(--pressed) 70%)",
    boxShadow: "inset 0 -0.2cqw 0.4cqw rgba(0, 0, 0, 0.25)",
  },
  // Decorative direction arrows on the D-pad arms.
  tri: {
    position: "absolute",
    width: "16%",
    height: "12%",
    pointerEvents: "none",
    backgroundColor: "color-mix(in srgb, var(--control), black 30%)",
    opacity: 0.45,
  },
  triUp: { left: "42%", top: "7%", clipPath: "polygon(50% 0%, 100% 100%, 0% 100%)" },
  triDown: { left: "42%", bottom: "7%", clipPath: "polygon(50% 100%, 0% 0%, 100% 0%)" },
  triLeft: { left: "7%", top: "42%", clipPath: "polygon(0% 50%, 100% 0%, 100% 100%)" },
  triRight: { right: "7%", top: "42%", clipPath: "polygon(100% 50%, 0% 0%, 0% 100%)" },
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
    backgroundImage:
      "radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--control), white 55%), var(--control) 55%, color-mix(in srgb, var(--control), black 18%) 100%)",
    boxShadow:
      "inset 0 0.3cqw 0.4cqw rgba(255, 255, 255, 0.6), inset 0 -0.6cqw 0.8cqw color-mix(in srgb, var(--control), black 25%), 0 1cqw 1.8cqw rgba(0, 0, 0, 0.45)",
    color: "var(--shell)",
    fontWeight: 800,
    fontSize: "4.6cqw",
    textShadow: "0 0.2cqw 0.2cqw rgba(255, 255, 255, 0.3)",
    transition: "background-color 60ms",
  },
  roundPressed: {
    backgroundImage: "none",
    backgroundColor: "var(--pressed)",
    boxShadow: "inset 0 0.6cqw 1cqw rgba(0, 0, 0, 0.35), 0 0.2cqw 0.4cqw rgba(0, 0, 0, 0.25)",
  },
  a: { right: 0, top: "6%" },
  b: { left: 0, bottom: "6%" },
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
    backgroundImage:
      "radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--control), white 55%), var(--control) 60%, color-mix(in srgb, var(--control), black 20%) 100%)",
    boxShadow:
      "inset 0 0.2cqw 0.25cqw rgba(255, 255, 255, 0.55), inset 0 -0.3cqw 0.4cqw color-mix(in srgb, var(--control), black 30%), 0 0.5cqw 0.8cqw rgba(0, 0, 0, 0.4)",
  },
  dotPressed: {
    backgroundImage: "none",
    backgroundColor: "var(--pressed)",
    boxShadow: "inset 0 0.4cqw 0.6cqw rgba(0, 0, 0, 0.35)",
  },
  smallLabel: {
    color: "var(--ink)",
    fontWeight: 700,
    fontSize: "2.4cqw",
    letterSpacing: "0.08em",
    marginInlineEnd: "-0.08em",
    pointerEvents: "none",
  },
  landDevice: {
    flexDirection: "row",
    maxWidth: "none",
    backgroundColor: "var(--shell)",
  },
  landTop: {
    flexGrow: 0,
    flexShrink: 0,
    paddingTop: 0,
  },
  landScreen: (width: string) => ({
    width,
  }),
  landMenu: {
    top: 0,
  },
  side: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    display: "flex",
    paddingBottom: "max(10px, env(safe-area-inset-bottom))",
    touchAction: "none",
    userSelect: "none",
  },
  sideLeft: {
    paddingLeft: "env(safe-area-inset-left)",
  },
  sideRight: {
    paddingRight: "env(safe-area-inset-right)",
  },
  sideInner: {
    position: "relative",
    flexGrow: 1,
    display: "flex",
    flexDirection: "column",
    containerType: "size",
  },
  landMiddle: {
    flexGrow: 1,
    minHeight: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: "20cqw",
  },
  landBottom: {
    display: "flex",
    justifyContent: "center",
    paddingBottom: "2cqh",
  },
  landShoulder: {
    height: "17cqw",
    fontSize: "8cqw",
  },
  landShoulderL: {
    width: "calc(50cqw + min(42cqw, 23cqh))",
    borderBottomRightRadius: "8cqw",
  },
  landShoulderR: {
    width: "calc(50cqw + min(45cqw, 25cqh))",
    borderBottomLeftRadius: "8cqw",
  },
  landDpad: {
    width: "min(84cqw, 46cqh)",
    height: "min(84cqw, 46cqh)",
  },
  landArm: {
    borderRadius: "5cqw",
  },
  landFace: {
    width: "min(90cqw, 50cqh)",
    height: "min(86cqw, 48cqh)",
  },
  landRound: {
    width: "min(41cqw, 23cqh)",
    height: "min(41cqw, 23cqh)",
    fontSize: "min(10cqw, 5.5cqh)",
  },
  landPair: {
    gap: "12cqw",
  },
  landSmall: {
    width: "26cqw",
    gap: "2.5cqw",
  },
  landDot: {
    width: "min(13cqw, 7cqh)",
    height: "min(13cqw, 7cqh)",
  },
  landLabel: {
    fontSize: "6cqw",
  },
});
