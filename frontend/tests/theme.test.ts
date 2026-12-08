import test from "node:test";
import assert from "node:assert/strict";
import { otherTheme, storedTheme } from "../src/lib/theme.ts";

test("the theme is dark unless light was saved", () => {
  assert.equal(storedTheme(null), "dark");
  assert.equal(storedTheme(undefined), "dark");
  assert.equal(storedTheme("dark"), "dark");
  assert.equal(storedTheme("light"), "light");
  assert.equal(storedTheme("LIGHT; injected"), "dark");
});

test("the switch flips between the two themes", () => {
  assert.equal(otherTheme("dark"), "light");
  assert.equal(otherTheme("light"), "dark");
});
