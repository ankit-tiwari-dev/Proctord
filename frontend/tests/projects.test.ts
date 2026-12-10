import test from "node:test";
import assert from "node:assert/strict";
import { isForProject, projectFromSearch, projectQuery } from "../src/lib/events.ts";

test("the picked project lives in the address's project parameter", () => {
  assert.equal(projectFromSearch("?project=proctord"), "proctord");
  assert.equal(projectFromSearch("?x=1&project=proctord-2"), "proctord-2");
  assert.equal(projectFromSearch(""), null);
});

test("requests name the project only when one is picked", () => {
  assert.equal(projectQuery("proctord-2"), "?project=proctord-2");
  assert.equal(projectQuery("a b&c"), "?project=a%20b%26c");
  assert.equal(projectQuery(null), "");
});

test("a live message refreshes the page only for the project on screen", () => {
  assert.equal(isForProject({ project: "proctord" }, "proctord"), true);
  assert.equal(isForProject({ project: "proctord-try" }, "proctord"), false);
  // A message without a project comes from a backend that watches one project.
  assert.equal(isForProject({}, "proctord"), true);
  assert.equal(isForProject({ project: "proctord" }, null), true);
});
