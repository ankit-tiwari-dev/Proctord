import test from "node:test";
import assert from "node:assert/strict";
import type { DashboardEvent } from "../src/lib/events.ts";
import {
  blockedFiles,
  diffLines,
  fileChanges,
  filesChanged,
  outputFor,
  patchText,
  sessionStats,
} from "../src/lib/changes.ts";

let next = 0;
const call = (toolName: string, toolInput: unknown, extra: Partial<DashboardEvent> = {}): DashboardEvent => ({
  id: `e${++next}`,
  sessionId: "s",
  timestamp: 1000 + next,
  hookEventName: "PreToolUse",
  agent: "claude-code",
  projectPath: "/p",
  toolName,
  toolInput,
  observedOnly: false,
  decision: "ALLOW",
  ...extra,
});

test("diffLines keeps shared lines and marks only what changed", () => {
  assert.deepEqual(diffLines("a\nb\nc", "a\nB\nc"), [
    { type: "ctx", text: "a" },
    { type: "del", text: "b" },
    { type: "add", text: "B" },
    { type: "ctx", text: "c" },
  ]);
  assert.deepEqual(diffLines("", "x"), [{ type: "add", text: "x" }]);
});

test("an Edit becomes one change with its old and new text as a diff", () => {
  const [change] = fileChanges([call("Edit", { file_path: "src/a.ts", old_string: "one", new_string: "two\nthree" })]);
  assert.equal(change.path, "src/a.ts");
  assert.equal(change.kind, "edit");
  assert.deepEqual(
    change.lines.map((line) => line.type),
    ["del", "add", "add"],
  );
  assert.equal(change.added, 2);
  assert.equal(change.removed, 1);
});

test("MultiEdit gives one change per edit, Write gives the whole file as added lines", () => {
  const changes = fileChanges([
    call("MultiEdit", {
      file_path: "b.ts",
      edits: [
        { old_string: "x", new_string: "y" },
        { old_string: "p", new_string: "q" },
      ],
    }),
    call("Write", { file_path: "new.ts", content: "l1\nl2" }),
  ]);
  assert.deepEqual(
    changes.map((change) => [change.path, change.kind, change.added, change.removed]),
    [
      ["b.ts", "edit", 1, 1],
      ["b.ts", "edit", 1, 1],
      ["new.ts", "write", 2, 0],
    ],
  );
});

test("Gemini's replace and write_file read the same way as Claude's Edit and Write", () => {
  const changes = fileChanges([
    call("replace", { file_path: "g.ts", old_string: "a", new_string: "b" }),
    call("write_file", { file_path: "w.ts", content: "z" }),
  ]);
  assert.deepEqual(
    changes.map((change) => change.kind),
    ["edit", "write"],
  );
});

test("a Codex apply_patch envelope gives one change per file, in a string or inside the input", () => {
  const patch = [
    "*** Begin Patch",
    "*** Update File: src/x.ts",
    "@@",
    " keep",
    "-old",
    "+new",
    "*** Add File: src/y.ts",
    "+hello",
    "*** End Patch",
  ].join("\n");
  for (const input of [patch, { input: patch }, { command: ["apply_patch", patch] }]) {
    const changes = fileChanges([call("apply_patch", input, { agent: "codex" })]);
    assert.deepEqual(
      changes.map((change) => [change.path, change.kind, change.added, change.removed]),
      [
        ["src/x.ts", "patch", 1, 1],
        ["src/y.ts", "write", 1, 0],
      ],
    );
  }
});

test("reads, commands, results and blocked edits are not changes", () => {
  const changes = fileChanges([
    call("Read", { file_path: "a.ts" }),
    call("Bash", { command: "sed -i s/a/b/ a.ts" }),
    call("Edit", { file_path: "a.ts", old_string: "a", new_string: "b" }, { hookEventName: "PostToolUse" }),
    call("Edit", { file_path: ".env", old_string: "a", new_string: "b" }, { decision: "DENY" }),
  ]);
  assert.deepEqual(changes, []);
});

test("filesChanged adds up each file's lines, first change first", () => {
  const files = filesChanged(
    fileChanges([
      call("Edit", { file_path: "a.ts", old_string: "1", new_string: "2" }),
      call("Write", { file_path: "b.ts", content: "x\ny" }),
      call("Edit", { file_path: "a.ts", old_string: "3", new_string: "4\n5" }),
    ]),
  );
  assert.deepEqual(files, [
    { path: "a.ts", kind: "edit", added: 3, removed: 2, changes: 2 },
    { path: "b.ts", kind: "write", added: 2, removed: 0, changes: 1 },
  ]);
});

test("blockedFiles lists the files a blocked call named, with how often", () => {
  const files = blockedFiles([
    call("Read", { file_path: ".env.production" }, { decision: "DENY" }),
    call("Read", { file_path: ".env.production" }, { decision: "DENY" }),
    call("Edit", { file_path: "a.ts", old_string: "a", new_string: "b" }, { decision: "DENY" }),
    call("Bash", { command: "rm -rf ../shared" }, { decision: "DENY" }),
    call("Read", { file_path: "ok.ts" }),
  ]);
  assert.deepEqual(files, [
    { path: ".env.production", tool: "Read", count: 2 },
    { path: "a.ts", tool: "Edit", count: 1 },
  ]);
});

test("outputFor pairs a call with the next result of the same tool and input in its session", () => {
  const edit = call("Edit", { file_path: "a.ts", old_string: "a", new_string: "b" });
  const otherResult = call("Bash", { command: "ls" }, { hookEventName: "PostToolUse", toolOutput: "wrong" });
  const result = call(
    "Edit",
    { file_path: "a.ts", old_string: "a", new_string: "b" },
    { hookEventName: "PostToolUse", toolOutput: "updated" },
  );
  assert.equal(outputFor(edit, [edit, otherResult, result])?.toolOutput, "updated");
  assert.equal(outputFor(edit, [edit]), undefined);
});

test("patchText writes the changes as a unified diff a developer can read or apply by hand", () => {
  const text = patchText(fileChanges([call("Edit", { file_path: "a.ts", old_string: "x", new_string: "y" })]));
  assert.equal(text, "--- a/a.ts\n+++ b/a.ts\n@@\n-x\n+y\n");
});

test("sessionStats counts calls, commands, blocked and asked from a session's events", () => {
  const events = [
    call("Bash", { command: "ls" }),
    call("Bash", { command: "ls" }, { hookEventName: "PostToolUse" }),
    call("Read", { file_path: ".env" }, { decision: "DENY" }),
    call("Bash", { command: "git push --force" }, { decision: "REQUIRE_MANUAL_APPROVAL" }),
  ];
  assert.deepEqual(sessionStats(events), { calls: 3, commands: 2, blocked: 1, asked: 1 });
});
