import test from "node:test";
import assert from "node:assert/strict";
import type { DashboardEvent } from "../src/lib/events.ts";
import { promptText, stepView } from "../src/lib/steps.ts";

let next = 0;
const row = (hookEventName: string, extra: Partial<DashboardEvent> = {}): DashboardEvent => ({
  id: `e${++next}`,
  sessionId: "s",
  timestamp: 1000 + next,
  hookEventName,
  agent: "claude-code",
  projectPath: "/p",
  observedOnly: false,
  decision: "ALLOW",
  ...extra,
});
const pre = (toolName: string, toolInput: unknown, extra: Partial<DashboardEvent> = {}) =>
  row("PreToolUse", { toolName, toolInput, ...extra });
const post = (toolName: string, toolInput: unknown, toolOutput: unknown) =>
  row("PostToolUse", { toolName, toolInput, toolOutput });

test("a prompt shows the developer's words as the input", () => {
  const prompt = row("UserPromptSubmit", { toolInput: { prompt: "Refactor the billing API" } });
  const view = stepView(prompt, [prompt]);
  assert.equal(view.kind, "prompt");
  assert.deepEqual(view.input, [{ type: "prompt", text: "Refactor the billing API" }]);
});

test("a command shows the command line as input and its stdout, stderr and exit code as output", () => {
  const call = pre("Bash", { command: "npm test", description: "Run the tests" });
  const done = post(
    "Bash",
    { command: "npm test", description: "Run the tests" },
    { stdout: "14 passed", stderr: "warn x", exit_code: 0 },
  );
  const view = stepView(call, [call, done]);
  assert.equal(view.kind, "command");
  assert.deepEqual(view.input, [
    { type: "command", text: "npm test" },
    { type: "note", text: "Run the tests" },
  ]);
  assert.deepEqual(view.output, [{ type: "terminal", stdout: "14 passed", stderr: "warn x", exitCode: 0 }]);
});

test("Codex's argument list reads as the shell line it runs", () => {
  const call = pre("shell", { command: ["bash", "-lc", "ls -la"] }, { agent: "codex" });
  assert.deepEqual(stepView(call, [call]).input, [{ type: "command", text: "ls -la" }]);
});

test("picking a result row shows the call it finishes", () => {
  const call = pre("Bash", { command: "ls" });
  const done = post("Bash", { command: "ls" }, "a.ts\nb.ts");
  const view = stepView(done, [call, done]);
  assert.equal(view.call, call);
  assert.deepEqual(view.output, [{ type: "terminal", stdout: "a.ts\nb.ts" }]);
});

test("an edit shows the file as input and the change it made as a diff output", () => {
  const input = { file_path: "src/a.ts", old_string: "x", new_string: "y" };
  const call = pre("Edit", input);
  const view = stepView(call, [call, post("Edit", input, "The file src/a.ts has been updated.")]);
  assert.equal(view.kind, "change");
  assert.deepEqual(view.input, [{ type: "file", path: "src/a.ts", action: "Edit" }]);
  const [diff, note] = view.output;
  assert.equal(diff.type, "diff");
  assert.equal(diff.type === "diff" && diff.changes[0].lines.length, 2);
  assert.deepEqual(note, { type: "note", text: "The file src/a.ts has been updated." });
});

test("a blocked edit shows what it asked for and says it was never applied", () => {
  const call = pre("Write", { file_path: ".env", content: "KEY=1" }, { decision: "DENY" });
  const view = stepView(call, [call]);
  const [file, diff] = view.input;
  assert.deepEqual(file, { type: "file", path: ".env", action: "Write" });
  assert.equal(diff.type, "diff");
  assert.deepEqual(view.output, [{ type: "note", text: "Nothing changed: the call was blocked, so it never ran." }]);
});

test("a read shows the file as input and its content as output", () => {
  const call = pre("Read", { file_path: "src/app.ts", offset: 10, limit: 20 });
  const done = post(
    "Read",
    { file_path: "src/app.ts", offset: 10, limit: 20 },
    { type: "text", file: { content: "const a = 1;" } },
  );
  const view = stepView(call, [call, done]);
  assert.equal(view.kind, "read");
  assert.deepEqual(view.input, [{ type: "file", path: "src/app.ts", action: "Read", detail: "lines 10 to 29" }]);
  assert.deepEqual(view.output, [{ type: "code", text: "const a = 1;" }]);
});

test("a search shows its pattern and where, and the files it found", () => {
  const call = pre("Grep", { pattern: "charge(", path: "src" });
  const done = post("Grep", { pattern: "charge(", path: "src" }, { filenames: ["src/a.ts", "src/b.ts"], numFiles: 2 });
  const view = stepView(call, [call, done]);
  assert.equal(view.kind, "search");
  assert.deepEqual(view.input, [{ type: "search", pattern: "charge(", where: "src" }]);
  assert.deepEqual(view.output, [{ type: "list", items: ["src/a.ts", "src/b.ts"] }]);
});

test("a call still waiting, or with no result yet, says so instead of showing nothing", () => {
  const asked = pre("Bash", { command: "git push --force" }, { decision: "REQUIRE_MANUAL_APPROVAL" });
  assert.deepEqual(stepView(asked, [asked]).output, [
    { type: "note", text: "Waiting for your answer in the agent; no result is recorded until it runs." },
  ]);
  const running = pre("Bash", { command: "sleep 9" });
  assert.deepEqual(stepView(running, [running]).output, [
    { type: "note", text: "No result recorded for this call yet." },
  ]);
});

test("any other tool falls back to its fields, and the raw JSON is always kept", () => {
  const call = pre("WebFetch", { url: "https://example.com", prompt: "summarise" });
  const view = stepView(call, [call]);
  assert.equal(view.kind, "other");
  assert.deepEqual(view.input, [
    {
      type: "fields",
      rows: [
        ["url", "https://example.com"],
        ["prompt", "summarise"],
      ],
    },
  ]);
  assert.deepEqual(view.raw.input, { url: "https://example.com", prompt: "summarise" });
});

test("an output the CLI stored outside the audit log is named, not shown as empty", () => {
  const call = pre("Bash", { command: "cat big.log" });
  const done = { ...post("Bash", { command: "cat big.log" }, null), outputStoredSeparately: { originalSize: 300_000 } };
  assert.deepEqual(stepView(call, [call, done]).output, [
    { type: "note", text: "The output was large (293 KB), so the CLI stored it outside the audit log." },
  ]);
});

test("promptText gives a prompt row's words and nothing for other rows", () => {
  assert.equal(promptText(row("UserPromptSubmit", { toolInput: { prompt: "Fix the build" } })), "Fix the build");
  assert.equal(promptText(pre("Bash", { prompt: "not a prompt row" })), undefined);
});
