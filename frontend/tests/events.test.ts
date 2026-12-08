import test from "node:test";
import assert from "node:assert/strict";
import {
  type DashboardEvent,
  agentTotals,
  auditReadProblem,
  blockedHeatmap,
  eventStatus,
  isToolFailure,
  relativeTime,
  summarize,
  summarizeRules,
} from "../src/lib/events.ts";

const pre = (decision: string, reason: string, timestamp = 1, observedOnly = false): DashboardEvent => ({
  id: `${decision}-${timestamp}`,
  sessionId: "s",
  timestamp,
  hookEventName: "PreToolUse",
  agent: "claude-code",
  projectPath: "/p",
  toolName: "Bash",
  decision,
  reason,
  observedOnly,
});

test("each decision gets the label the activity filter uses", () => {
  assert.equal(eventStatus(pre("DENY", "x")), "Blocked");
  assert.equal(eventStatus(pre("REQUIRE_MANUAL_APPROVAL", "x")), "Needs approval");
  assert.equal(eventStatus(pre("INSTRUCT", "x")), "Guidance");
  assert.equal(eventStatus(pre("ALLOW", "ok")), "Allowed");
  // An observe-mode hit is allowed but must not look like a clean pass.
  assert.equal(eventStatus(pre("ALLOW", "Observe mode: would DENY — x", 1, true)), "Observed");
  const post = { ...pre("ALLOW", ""), hookEventName: "PostToolUse" };
  assert.equal(eventStatus({ ...post, toolOutput: { exit_code: 1 } }), "Failed");
  assert.equal(eventStatus({ ...post, toolOutput: { exit_code: 0 } }), "Completed");
});

test("tool failures are recognised in the shapes agents report them", () => {
  assert.equal(isToolFailure({ is_error: true }), true);
  assert.equal(isToolFailure({ success: false }), true);
  assert.equal(isToolFailure("Error: not found"), true);
  assert.equal(isToolFailure("all good"), false);
  assert.equal(isToolFailure(undefined), false);
});

test("rules are grouped by their message, and a clean ALLOW is not a rule hit", () => {
  const rules = summarizeRules([
    pre("ALLOW", "Action passed all safety policies.", 1),
    pre("DENY", "Recursive delete of the home folder\nUse a narrower path.", 2),
    pre("DENY", "Recursive delete of the home folder\nUse a narrower path.", 5),
    pre("ALLOW", "Observe mode: would DENY — force push", 3, true),
  ]);
  assert.deepEqual(
    rules.map((r) => [r.id, r.count, r.latestDecision]),
    [
      ["Recursive delete of the home folder", 2, "Blocked"],
      ["Observe mode: would DENY — force push", 1, "Observed"],
    ],
  );
});

test("long payloads are shortened and times read naturally", () => {
  assert.equal(summarize("x".repeat(200)).length, 148);
  assert.equal(summarize({ a: 1 }), '{"a":1}');
  assert.equal(relativeTime(0, 5_000), "Just now");
  assert.equal(relativeTime(0, 90_000), "1m ago");
});

test("when the audit log names the rule, decisions are grouped by rule ID", () => {
  const rules = summarizeRules([
    { ...pre("DENY", "Recursive delete of the home folder", 1), ruleId: "RULE-BLOCK-DESTRUCTIVE-SHELL" },
    { ...pre("DENY", "Recursive delete of /etc", 2), ruleId: "RULE-BLOCK-DESTRUCTIVE-SHELL" },
  ]);
  assert.deepEqual(
    rules.map((r) => [r.id, r.count, r.latestReason]),
    [["RULE-BLOCK-DESTRUCTIVE-SHELL", 2, "Recursive delete of /etc"]],
  );
});

test("regression: a 503 from the state route is a reason to show, not an empty audit log", () => {
  const reason = "The audit database is missing a table or column this dashboard reads.";
  assert.equal(auditReadProblem(503, { error: reason, code: "SCHEMA_MISMATCH" }), reason);
  assert.equal(
    auditReadProblem(503, { error: "The audit database could not be read. Try again.", code: "DB_UNAVAILABLE" }),
    "The audit database could not be read. Try again.",
  );
  assert.equal(auditReadProblem(503, { code: "DB_UNAVAILABLE" }), "The audit database could not be read.");
  assert.equal(auditReadProblem(503, { error: "Supervisor busy", code: "OTHER" }), null);
  assert.equal(auditReadProblem(503, null), null);
  assert.equal(auditReadProblem(200, { error: reason, code: "SCHEMA_MISMATCH" }), null);
});

test("activityBuckets counts each tool call once, in its hour, by verdict tone", async () => {
  const { activityBuckets } = await import("../src/lib/events.ts");
  const HOUR = 3_600_000;
  const now = 10 * HOUR + 30 * 60_000;
  const at = (decision: string, t: number, hook = "PreToolUse"): DashboardEvent => ({
    ...pre(decision, "", t),
    id: `${decision}-${t}-${hook}`,
    hookEventName: hook,
  });
  const buckets = activityBuckets(
    [
      at("ALLOW", 10 * HOUR + 5),
      at("ALLOW", 10 * HOUR + 6, "PostToolUse"),
      at("DENY", 10 * HOUR + 7),
      at("REQUIRE_MANUAL_APPROVAL", 9 * HOUR + 1),
      at("INSTRUCT", 9 * HOUR + 2),
      at("ALLOW", 2 * HOUR),
    ],
    now,
    3,
  );
  assert.deepEqual(
    buckets.map((b) => [b.start / HOUR, b.allowed, b.blocked, b.review, b.guidance]),
    [
      [8, 0, 0, 0, 0],
      [9, 0, 0, 1, 1],
      [10, 1, 1, 0, 0],
    ],
  );
});

test("blockedHeatmap counts blocked calls by day and hour, oldest day first, today last", () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 8, 12);
  const at = (daysAgo: number, hour: number) => new Date(now - daysAgo * day).setHours(hour, 5, 0, 0);
  const grid = blockedHeatmap(
    [
      pre("DENY", "x", at(0, 9)),
      pre("DENY", "x", at(0, 9) + 1),
      pre("DENY", "x", at(6, 23)),
      pre("ALLOW", "ok", at(0, 9) + 2),
      pre("DENY", "too old", at(7, 9)),
    ],
    now,
  );
  assert.equal(grid.length, 7);
  assert.ok(grid.every((row) => row.length === 24));
  assert.equal(grid[6][9], 2);
  assert.equal(grid[0][23], 1);
  assert.equal(
    grid.flat().reduce((sum, n) => sum + n, 0),
    3,
  );
});

test("agentTotals adds up calls, blocked calls and recorded cost per agent, busiest first", () => {
  const session = (agent: string, toolCalls: number, blockedCalls: number, costUsd: number | null) => ({
    id: `${agent}-${toolCalls}`,
    agent,
    projectPath: "/p",
    status: "idle" as const,
    startedAt: 0,
    lastActivity: 0,
    toolCalls,
    blockedCalls,
    hasTranscript: costUsd !== null,
    usage:
      costUsd === null
        ? null
        : {
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            costUsd,
            models: [],
            estimated: false,
          },
  });
  assert.deepEqual(
    agentTotals([session("codex", 3, 1, null), session("claude-code", 4, 1, 0.42), session("claude-code", 2, 0, 0.1)]),
    [
      { agent: "claude-code", calls: 6, blocked: 1, costUsd: 0.52, sessions: 2 },
      { agent: "codex", calls: 3, blocked: 1, costUsd: null, sessions: 1 },
    ],
  );
});
