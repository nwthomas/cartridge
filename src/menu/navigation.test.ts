import { describe, expect, test } from "bun:test";
import { Button } from "../core/types";
import { menuInputs, moveCursor, pressed, visibleRange } from "./navigation";

describe("moveCursor", () => {
  test("wraps both ways", () => {
    expect(moveCursor(0, -1, 3)).toBe(2);
    expect(moveCursor(2, 1, 3)).toBe(0);
    expect(moveCursor(1, 1, 3)).toBe(2);
    expect(moveCursor(0, 5, 3)).toBe(2);
  });

  test("empty lists stay at 0", () => {
    expect(moveCursor(0, 1, 0)).toBe(0);
  });
});

describe("visibleRange", () => {
  test("whole list when it fits", () => {
    expect(visibleRange(2, 4, 6)).toEqual({ start: 0, end: 4 });
  });

  test("keeps the cursor near the middle, clamped to the ends", () => {
    expect(visibleRange(0, 20, 6)).toEqual({ start: 0, end: 6 });
    expect(visibleRange(10, 20, 6)).toEqual({ start: 7, end: 13 });
    expect(visibleRange(19, 20, 6)).toEqual({ start: 14, end: 20 });
  });
});

test("pressed only reports new buttons", () => {
  expect(pressed(Button.A, Button.A | Button.B)).toBe(Button.B);
  expect(pressed(Button.A, 0)).toBe(0);
});

test("menuInputs maps buttons to menu actions", () => {
  expect(menuInputs(Button.Down)).toEqual(["down"]);
  expect(menuInputs(Button.A)).toEqual(["accept"]);
  expect(menuInputs(Button.Start)).toEqual(["accept"]);
  expect(menuInputs(Button.B | Button.Up)).toEqual(["up", "back"]);
  expect(menuInputs(Button.Select)).toEqual(["option"]);
  expect(menuInputs(Button.R)).toEqual(["right"]);
});
