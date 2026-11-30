import * as stylex from "@stylexjs/stylex";

export function Spinner() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.spinner)}>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

const styles = stylex.create({
  spinner: {
    width: "1em",
    height: "1em",
    flexShrink: 0,
    animationName: stylex.keyframes({ to: { transform: "rotate(360deg)" } }),
    animationDuration: "0.8s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
});
