// What a session changed, read from its file-edit calls. Pure, so the Node test runner can load it directly.
import { type DashboardEvent, eventStatus } from "./events.ts";

export type DiffLine = { type: "add" | "del" | "ctx"; text: string };

export type FileChange = {
  /** The call that made the change; a MultiEdit or a patch makes several. */
  event: DashboardEvent;
  path: string;
  kind: "edit" | "write" | "patch";
  lines: DiffLine[];
  added: number;
  removed: number;
};

export type ChangedFile = { path: string; kind: FileChange["kind"]; added: number; removed: number; changes: number };

/** Above this many lines on a side, a diff is shown as all removed then all added instead of being matched up. */
const DIFF_LIMIT = 2000;

/** A line diff by longest common subsequence: shared lines stay, the rest are removed or added. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  if (a.length * b.length > (DIFF_LIMIT * DIFF_LIMIT) / 4) {
    return [...a.map((text) => ({ type: "del" as const, text })), ...b.map((text) => ({ type: "add" as const, text }))];
  }
  const common: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ type: "ctx", text: a[i] });
      i++;
      j++;
    } else if (j < b.length && (i === a.length || common[i][j + 1] >= common[i + 1][j])) {
      lines.push({ type: "add", text: b[j++] });
    } else {
      lines.push({ type: "del", text: a[i++] });
    }
  }
  // Removed lines read best before the lines that replace them.
  for (let k = 1; k < lines.length; k++) {
    let m = k;
    while (m > 0 && lines[m].type === "del" && lines[m - 1].type === "add") {
      [lines[m - 1], lines[m]] = [lines[m], lines[m - 1]];
      m--;
    }
  }
  return lines;
}

function change(event: DashboardEvent, path: string, kind: FileChange["kind"], lines: DiffLine[]): FileChange {
  return {
    event,
    path,
    kind,
    lines,
    added: lines.filter((line) => line.type === "add").length,
    removed: lines.filter((line) => line.type === "del").length,
  };
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The apply_patch envelope, wherever the agent put it: the whole input, a field, or an argument list. */
function findPatch(input: unknown): string | undefined {
  const values = typeof input === "string" ? [input] : Object.values((input ?? {}) as Record<string, unknown>).flat();
  return values.find(
    (value): value is string => typeof value === "string" && /^\*\*\* (Update|Add) File: /m.test(value),
  );
}

function patchChanges(event: DashboardEvent, patch: string): FileChange[] {
  const changes: FileChange[] = [];
  let current: { path: string; kind: FileChange["kind"]; lines: DiffLine[] } | null = null;
  const flush = () => {
    if (current) changes.push(change(event, current.path, current.kind, current.lines));
  };
  for (const raw of patch.split("\n")) {
    const header = /^\*\*\* (Update|Add) File: (.+)$/.exec(raw);
    if (header) {
      flush();
      current = { path: header[2].trim(), kind: header[1] === "Add" ? "write" : "patch", lines: [] };
    } else if (raw.startsWith("*** ")) {
      flush();
      current = null;
    } else if (current && !raw.startsWith("@@")) {
      const sign = raw[0];
      if (sign === "+") current.lines.push({ type: "add", text: raw.slice(1) });
      else if (sign === "-") current.lines.push({ type: "del", text: raw.slice(1) });
      else if (sign === " ") current.lines.push({ type: "ctx", text: raw.slice(1) });
    }
  }
  flush();
  return changes;
}

/** The changes one call asked for; empty for a call that is not a file edit. */
export function callChanges(event: DashboardEvent): FileChange[] {
  const input = event.toolInput as Record<string, unknown> | string | undefined;
  const patch = findPatch(input);
  if (patch) return patchChanges(event, patch);
  if (!input || typeof input !== "object") return [];
  const path = text(input.file_path) ?? text(input.path) ?? text(input.notebook_path);
  if (!path) return [];
  if (Array.isArray(input.edits)) {
    return (input.edits as Record<string, unknown>[]).map((edit) =>
      change(event, path, "edit", diffLines(text(edit.old_string) ?? "", text(edit.new_string) ?? "")),
    );
  }
  const after = text(input.new_string) ?? text(input.new_source);
  if (after !== undefined) return [change(event, path, "edit", diffLines(text(input.old_string) ?? "", after))];
  const content = text(input.content);
  if (content !== undefined) return [change(event, path, "write", diffLines("", content))];
  return [];
}

/**
 * The file changes in a session's events, oldest first. A blocked call changed nothing, and a PostToolUse row is the
 * same call finishing, so only PreToolUse rows that were not blocked count.
 */
export function fileChanges(events: DashboardEvent[]): FileChange[] {
  return events
    .filter((event) => event.hookEventName === "PreToolUse" && eventStatus(event) !== "Blocked")
    .flatMap(callChanges);
}

export function filesChanged(changes: FileChange[]): ChangedFile[] {
  const files = new Map<string, ChangedFile>();
  for (const item of changes) {
    const file = files.get(item.path) ?? { path: item.path, kind: item.kind, added: 0, removed: 0, changes: 0 };
    file.added += item.added;
    file.removed += item.removed;
    file.changes++;
    files.set(item.path, file);
  }
  return [...files.values()];
}

/** Files a blocked call named, so the developer sees what the agent was kept away from. */
export function blockedFiles(events: DashboardEvent[]): { path: string; tool: string; count: number }[] {
  const files = new Map<string, { path: string; tool: string; count: number }>();
  for (const event of events) {
    if (event.hookEventName !== "PreToolUse" || eventStatus(event) !== "Blocked") continue;
    const input = (event.toolInput ?? {}) as Record<string, unknown>;
    const path = text(input.file_path) ?? text(input.path) ?? text(input.notebook_path);
    if (!path) continue;
    const file = files.get(path) ?? { path, tool: event.toolName ?? "", count: 0 };
    file.count++;
    files.set(path, file);
  }
  return [...files.values()];
}

/** The result row of a call: the next PostToolUse in the list for the same tool and input. */
export function outputFor(call: DashboardEvent, events: DashboardEvent[]): DashboardEvent | undefined {
  const start = events.indexOf(call);
  const input = JSON.stringify(call.toolInput ?? null);
  return events
    .slice(start + 1)
    .find(
      (event) =>
        event.hookEventName === "PostToolUse" &&
        event.sessionId === call.sessionId &&
        event.toolName === call.toolName &&
        JSON.stringify(event.toolInput ?? null) === input,
    );
}

export function patchText(changes: FileChange[]): string {
  return changes
    .map((item) => {
      const from = item.kind === "write" ? "/dev/null" : `a/${item.path}`;
      const body = item.lines
        .map((line) => (line.type === "add" ? "+" : line.type === "del" ? "-" : " ") + line.text)
        .join("\n");
      return `--- ${from}\n+++ b/${item.path}\n@@\n${body}\n`;
    })
    .join("");
}

const COMMAND_TOOLS = new Set(["bash", "shell", "exec", "exec_command", "run_shell_command", "powershell", "terminal"]);

export function isCommand(event: DashboardEvent): boolean {
  return COMMAND_TOOLS.has((event.toolName ?? "").toLowerCase());
}

export function sessionStats(events: DashboardEvent[]): {
  calls: number;
  commands: number;
  blocked: number;
  asked: number;
} {
  const calls = events.filter((event) => event.hookEventName === "PreToolUse");
  return {
    calls: calls.length,
    commands: calls.filter(isCommand).length,
    blocked: calls.filter((event) => eventStatus(event) === "Blocked").length,
    asked: calls.filter((event) => eventStatus(event) === "Needs approval").length,
  };
}
