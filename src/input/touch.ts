// Touch geometry for the on-screen controls. Pure functions on screen coordinates
// (CSS pixels, y down), so they're unit-tested apart from the DOM.
import { Button } from "../core/types";

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/**
 * D-pad direction for a touch at (dx, dy) from its centre (y down): eight 45° sectors,
 * so a thumb can roll between directions and diagonals without lifting. Nothing inside
 * the dead zone (a fraction of the D-pad's radius).
 */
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

/**
 * A/B for a touch at (x, y): whichever button is nearer, or both when the thumb sits
 * roughly between them (pressing both at once is common in games).
 */
export function faceMask(x: number, y: number, a: Circle, b: Circle): number {
  const da = Math.hypot(x - a.x, y - a.y);
  const db = Math.hypot(x - b.x, y - b.y);
  const gap = Math.hypot(a.x - b.x, a.y - b.y);
  if (Math.abs(da - db) < gap * 0.18 && Math.max(da, db) < gap * 0.85) return Button.A | Button.B;
  return da <= db ? Button.A : Button.B;
}
