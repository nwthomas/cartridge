import * as stylex from "@stylexjs/stylex";

export const colors = stylex.defineVars({
  bg: "#111114",
  surface: "#1c1c22",
  text: "#ececf1",
  textMuted: "#8b8b96",
  ok: "#5fd38d",
  error: "#ff6b6b",
});

export const space = stylex.defineVars({
  xs: "4px",
  sm: "8px",
  md: "16px",
  lg: "24px",
  xl: "40px",
});

export const fonts = stylex.defineVars({
  body: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, monospace',
});

export const radii = stylex.defineVars({
  sm: "6px",
  md: "12px",
});
