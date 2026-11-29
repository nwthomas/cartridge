import { expect, test } from "bun:test";
import { gameOptions } from "./game-options";

const actions = (local: boolean, remote: boolean | null) => gameOptions({ local, remote }).map((o) => o.action);

test("downloaded and in the library: both", () => {
  expect(actions(true, true)).toEqual(["remove-download", "delete"]);
});

test("cloud only: delete only", () => {
  expect(actions(false, true)).toEqual(["delete"]);
});

test("device only, or library unreachable: remove download only", () => {
  expect(actions(true, false)).toEqual(["remove-download"]);
  expect(actions(true, null)).toEqual(["remove-download"]);
});
