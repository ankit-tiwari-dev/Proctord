// How one step of a session reads to a person: what went in and what came back, by kind of step.
// Pure, so the Node test runner can load it directly.
import { type DashboardEvent, eventStatus } from "./events.ts";
import { type FileChange, callChanges, isCommand, outputFor } from "./changes.ts";

export type Part =
  | { type: "prompt"; text: string }
  | { type: "command"; text: string }
  | { type: "terminal"; stdout?: string; stderr?: string; exitCode?: number }
  | { type: "file"; path: string; action: string; detail?: string }
  | { type: "search"; pattern: string; where?: string }
  | { type: "diff"; changes: FileChange[] }
  | { type: "code"; text: string }
  | { type: "list"; items: string[] }
  | { type: "fields"; rows: [string, string][] }
  | { type: "note"; text: string };

export type StepView = {
  kind: "prompt" | "command" | "change" | "read" | "search" | "other";
  /** The call a result row finishes, or the step itself. */
  call: DashboardEvent;
  input: Part[];
  output: Part[];
  raw: { input: unknown; output: unknown };
};

const READ_TOOLS = new Set(["read", "read_file", "view", "view_file", "file_read", "notebookread"]);
const SEARCH_TOOLS = new Set(["grep", "glob", "find", "search", "search_file_content", "list", "ls", "list_dir"]);

function str(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Codex sends `["bash", "-lc", "<script>"]`; the script is what the shell runs. */
function commandLine(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((part) => typeof part === "string")) {
    const parts = value as string[];
    const flag = parts.findIndex((part) => part === "-c" || part === "-lc" || part === "/c" || part === "-Command");
    return flag !== -1 && parts[flag + 1] !== undefined ? parts.slice(flag + 1).join(" ") : parts.join(" ");
  }
  return undefined;
}

function terminal(value: unknown): Part | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return { type: "terminal", stdout: value };
  const out = record(value);
  const code = out.exit_code ?? out.exitCode ?? out.returncode ?? out.status_code;
  const part: Part = { type: "terminal" };
  const stdout = str(out.stdout) ?? str(out.output) ?? str(out.result) ?? str(out.content);
  const stderr = str(out.stderr) ?? str(out.error);
  if (stdout) part.stdout = stdout;
  if (stderr) part.stderr = stderr;
  if (typeof code === "number") part.exitCode = code;
  return part;
}

function readContent(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  const out = record(value);
  return str(record(out.file).content) ?? str(out.content) ?? str(out.output);
}

function searchResults(value: unknown): Part | null {
  if (typeof value === "string") return value ? { type: "code", text: value } : null;
  const out = record(value);
  const list = [out.filenames, out.files, out.matches].find(Array.isArray) as unknown[] | undefined;
  if (list)
    return { type: "list", items: list.map((item) => (typeof item === "string" ? item : JSON.stringify(item))) };
  const text = str(out.content) ?? str(out.output);
  return text ? { type: "code", text } : null;
}

function fields(value: unknown): Part[] {
  if (value === undefined || value === null) return [];
  if (typeof value !== "object") return [{ type: "code", text: String(value) }];
  const rows = Object.entries(record(value)).map(([key, item]): [string, string] => [
    key,
    typeof item === "string" ? item : JSON.stringify(item),
  ]);
  return rows.length ? [{ type: "fields", rows }] : [];
}

/** The result of a call, or a note that says why there is none. */
function outcome(call: DashboardEvent, result: DashboardEvent | undefined, show: (value: unknown) => Part[]): Part[] {
  const status = eventStatus(call);
  if (status === "Blocked") return [{ type: "note", text: "Nothing changed: the call was blocked, so it never ran." }];
  if (!result) {
    return status === "Needs approval"
      ? [{ type: "note", text: "Waiting for your answer in the agent; no result is recorded until it runs." }]
      : [{ type: "note", text: "No result recorded for this call yet." }];
  }
  const stored = (result as { outputStoredSeparately?: { originalSize: number } }).outputStoredSeparately;
  if (stored) {
    const size = Math.ceil(stored.originalSize / 1024);
    return [{ type: "note", text: `The output was large (${size} KB), so the CLI stored it outside the audit log.` }];
  }
  const parts = show(result.toolOutput);
  return parts.length ? parts : [{ type: "note", text: "The call finished and returned nothing." }];
}

/** Finds the call a result row finishes: the latest earlier PreToolUse with the same tool and input. */
function callFor(result: DashboardEvent, events: DashboardEvent[]): DashboardEvent | undefined {
  const input = JSON.stringify(result.toolInput ?? null);
  return events
    .slice(0, Math.max(0, events.indexOf(result)))
    .reverse()
    .find(
      (event) =>
        event.hookEventName === "PreToolUse" &&
        event.toolName === result.toolName &&
        JSON.stringify(event.toolInput ?? null) === input,
    );
}

/** The words of a prompt row, or undefined for any other row. */
export function promptText(event: DashboardEvent): string | undefined {
  if (event.hookEventName !== "UserPromptSubmit") return undefined;
  return str(record(event.toolInput).prompt) ?? str(event.toolInput);
}

export function stepView(step: DashboardEvent, events: DashboardEvent[]): StepView {
  if (step.hookEventName === "UserPromptSubmit") {
    const text = promptText(step) ?? "";
    return {
      kind: "prompt",
      call: step,
      input: text ? [{ type: "prompt", text }] : [{ type: "note", text: "The prompt text was not recorded." }],
      output: [{ type: "note", text: "The agent's reply is not recorded; the steps after this one are what it did." }],
      raw: { input: step.toolInput, output: step.toolOutput },
    };
  }
  const isResult = step.hookEventName === "PostToolUse";
  const call = isResult ? (callFor(step, events) ?? step) : step;
  const result = isResult ? step : call.hookEventName === "PreToolUse" ? outputFor(call, events) : undefined;
  const raw = { input: call.toolInput, output: result?.toolOutput };
  const input = record(call.toolInput);
  const tool = (call.toolName ?? "").toLowerCase();
  const fromResult = (show: (value: unknown) => Part[]) =>
    call === step && isResult ? show(step.toolOutput) : outcome(call, result, show);

  if (!call.toolName) {
    return { kind: "other", call, input: fields(call.toolInput), output: fields(call.toolOutput), raw };
  }

  if (isCommand(call)) {
    const parts: Part[] = [{ type: "command", text: commandLine(input.command) ?? commandLine(call.toolInput) ?? "" }];
    const description = str(input.description);
    if (description) parts.push({ type: "note", text: description });
    return {
      kind: "command",
      call,
      input: parts,
      output: fromResult((value) => {
        const part = terminal(value);
        return part ? [part] : [];
      }),
      raw,
    };
  }

  const changes = callChanges({ ...call, hookEventName: "PreToolUse" });
  if (changes.length) {
    const paths = [...new Set(changes.map((item) => item.path))];
    const files: Part[] = paths.map((path) => ({ type: "file", path, action: call.toolName ?? "Edit" }));
    if (eventStatus(call) === "Blocked") {
      return {
        kind: "change",
        call,
        input: [...files, { type: "diff", changes }],
        output: outcome(call, undefined, () => []),
        raw,
      };
    }
    const output: Part[] = [{ type: "diff", changes }];
    const said = str(result?.toolOutput);
    if (said) output.push({ type: "note", text: said });
    else if (!result) output.push(...outcome(call, undefined, () => []));
    return { kind: "change", call, input: files, output, raw };
  }

  const path = str(input.file_path) ?? str(input.path) ?? str(input.notebook_path);
  if (READ_TOOLS.has(tool) && path) {
    const offset = typeof input.offset === "number" ? input.offset : undefined;
    const limit = typeof input.limit === "number" ? input.limit : undefined;
    const file: Part = { type: "file", path, action: call.toolName };
    if (offset !== undefined && limit !== undefined) file.detail = `lines ${offset} to ${offset + limit - 1}`;
    else if (offset !== undefined) file.detail = `from line ${offset}`;
    return {
      kind: "read",
      call,
      input: [file],
      output: fromResult((value) => {
        const text = readContent(value);
        return text ? [{ type: "code", text }] : fields(value);
      }),
      raw,
    };
  }

  const pattern = str(input.pattern) ?? str(input.query) ?? str(input.glob);
  if (SEARCH_TOOLS.has(tool) && pattern) {
    const where = str(input.path) ?? str(input.glob === pattern ? undefined : input.glob) ?? str(input.include);
    const part: Part = { type: "search", pattern };
    if (where) part.where = where;
    return {
      kind: "search",
      call,
      input: [part],
      output: fromResult((value) => {
        const found = searchResults(value);
        return found ? [found] : [];
      }),
      raw,
    };
  }

  return { kind: "other", call, input: fields(call.toolInput), output: fromResult(fields), raw };
}
