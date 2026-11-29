import { describe, expect, test } from "bun:test";
import { Button } from "../core/types";
import { dpadMask, faceMask } from "./layout";

describe("dpadMask (screen coordinates, y down)", () => {
  test("cardinal directions", () => {
    expect(dpadMask(40, 0, 60)).toBe(Button.Right);
    expect(dpadMask(-40, 0, 60)).toBe(Button.Left);
    expect(dpadMask(0, -40, 60)).toBe(Button.Up);
    expect(dpadMask(0, 40, 60)).toBe(Button.Down);
  });

  test("diagonals combine two directions", () => {
    expect(dpadMask(30, -30, 60)).toBe(Button.Up | Button.Right);
    expect(dpadMask(-30, 30, 60)).toBe(Button.Down | Button.Left);
    expect(dpadMask(-30, -30, 60)).toBe(Button.Up | Button.Left);
    expect(dpadMask(30, 30, 60)).toBe(Button.Down | Button.Right);
  });

  test("dead zone in the middle scales with the D-pad", () => {
    expect(dpadMask(5, 5, 60)).toBe(0);
    expect(dpadMask(15, 0, 60)).toBe(Button.Right);
  });
});

describe("faceMask", () => {
  const a = { x: 200, y: 100, r: 30 };
  const b = { x: 130, y: 140, r: 30 };

  test("nearest button", () => {
    expect(faceMask(a.x, a.y, a, b)).toBe(Button.A);
    expect(faceMask(b.x, b.y, a, b)).toBe(Button.B);
    expect(faceMask(a.x + 25, a.y - 20, a, b)).toBe(Button.A);
  });

  test("both when between them", () => {
    expect(faceMask((a.x + b.x) / 2, (a.y + b.y) / 2, a, b)).toBe(Button.A | Button.B);
  });
});
