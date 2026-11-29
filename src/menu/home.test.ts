import { expect, test } from "bun:test";
import { homeItems } from "./home";

test("home menu without a paused game", () => {
  expect(homeItems(null).map((i) => i.action)).toEqual(["play", "upload", "colors", "controls", "system"]);
});

test("a paused game is resumable from the first item", () => {
  const items = homeItems("Pocket Quest");
  expect(items[0]).toEqual({ action: "resume", label: "Resume Pocket Quest" });
  expect(items).toHaveLength(6);
});
