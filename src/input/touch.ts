import { Button } from "../core/types";

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export function dpadMask(dx: number, dy: number, radius: number, deadZone = 0.18): number {
  if (Math.hypot(dx, dy) < radius * deadZone) return 0;
  const sector = Math.round(Math.atan2(-dy, dx) / (Math.PI / 4));
  switch ((sector + 8) % 8) {
    case 0:
      return Button.Right;
    case 1:
      return Button.Right | Button.Up;
    case 2:
      return Button.Up;
    case 3:
      return Button.Up | Button.Left;
    case 4:
      return Button.Left;
    case 5:
      return Button.Left | Button.Down;
    case 6:
      return Button.Down;
    default:
      return Button.Down | Button.Right;
  }
}

export function faceMask(x: number, y: number, a: Circle, b: Circle): number {
  const da = Math.hypot(x - a.x, y - a.y);
  const db = Math.hypot(x - b.x, y - b.y);
  const gap = Math.hypot(a.x - b.x, a.y - b.y);
  if (Math.abs(da - db) < gap * 0.18 && Math.max(da, db) < gap * 0.85) return Button.A | Button.B;
  return da <= db ? Button.A : Button.B;
}
