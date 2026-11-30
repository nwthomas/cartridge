import { Button } from "../core/types";

export function moveCursor(cursor: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((cursor + delta) % length) + length) % length;
}

export function visibleRange(cursor: number, length: number, rows: number): { start: number; end: number } {
  if (length <= rows) return { start: 0, end: length };
  const start = Math.min(Math.max(cursor - Math.floor(rows / 2), 0), length - rows);
  return { start, end: start + rows };
}

export function pressed(previous: number, next: number): number {
  return next & ~previous;
}

export type MenuInput = "up" | "down" | "left" | "right" | "accept" | "back" | "option";

export function menuInputs(newlyPressed: number): MenuInput[] {
  const inputs: MenuInput[] = [];
  if (newlyPressed & Button.Up) inputs.push("up");
  if (newlyPressed & Button.Down) inputs.push("down");
  if (newlyPressed & (Button.Left | Button.L)) inputs.push("left");
  if (newlyPressed & (Button.Right | Button.R)) inputs.push("right");
  if (newlyPressed & (Button.A | Button.Start)) inputs.push("accept");
  if (newlyPressed & Button.B) inputs.push("back");
  if (newlyPressed & Button.Select) inputs.push("option");
  return inputs;
}
