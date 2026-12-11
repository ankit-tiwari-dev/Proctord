"use client";

import { FileCode2, FileSearch, MessageSquareText, Search } from "lucide-react";
import type { DashboardEvent } from "@/lib/events";
import type { DiffLine } from "@/lib/changes";
import { type Part, type StepView, stepView } from "@/lib/steps";
import { cn } from "@/lib/utils";

const HEADINGS: Record<StepView["kind"], [string, string]> = {
  prompt: ["Prompt", "Reply"],
  command: ["Command", "Output"],
  change: ["File", "Change"],
  read: ["File", "Content"],
  search: ["Search", "Found"],
  other: ["Input", "Output"],
};

/** A step's input and output, drawn for its kind: a prompt as words, a command as a terminal, an edit as a diff. */
export function StepDetail({ step, events }: { step: DashboardEvent; events: DashboardEvent[] }) {
  const view = stepView(step, events);
  const [inLabel, outLabel] = HEADINGS[view.kind];
  return (
    <>
      <Section label={inLabel} testId="step-input" parts={view.input} />
      <Section label={outLabel} testId="step-output" parts={view.output} />
      <details className="border-b px-4 py-3 text-xs">
        <summary className="cursor-pointer text-faint hover:text-foreground">Raw JSON the CLI recorded</summary>
        <Raw label="Input" value={view.raw.input} />
        <Raw label="Output" value={view.raw.output} />
      </details>
    </>
  );
}

function Section({ label, testId, parts }: { label: string; testId: string; parts: Part[] }) {
  return (
    <div className="flex flex-col gap-2 border-b p-4" data-testid={testId}>
      <h3 className="text-[10.5px] tracking-[0.08em] text-faint uppercase">{label}</h3>
      {parts.map((part, i) => (
        <PartView key={i} part={part} />
      ))}
    </div>
  );
}

const BOX = "max-h-80 overflow-auto rounded-md border bg-background p-2.5 font-mono text-[11.5px] leading-relaxed";

function PartView({ part }: { part: Part }) {
  switch (part.type) {
    case "prompt":
      return (
        <div className="flex gap-2.5 rounded-md border border-primary/30 bg-primary/10 p-3 text-[13px] leading-relaxed">
          <MessageSquareText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="break-words whitespace-pre-wrap">{part.text}</p>
        </div>
      );
    case "command":
      return (
        <pre className={cn(BOX, "break-words whitespace-pre-wrap")}>
          <span className="text-verdict-ok select-none" aria-hidden="true">
            ${" "}
          </span>
          {part.text}
        </pre>
      );
    case "terminal":
      return (
        <div className="flex flex-col gap-1.5">
          {part.exitCode !== undefined && (
            <span
              className={cn(
                "self-start rounded px-1.5 py-0.5 text-[11px] font-semibold",
                part.exitCode === 0 ? "bg-verdict-ok-soft text-verdict-ok" : "bg-verdict-block-soft text-verdict-block",
              )}
            >
              exit code {part.exitCode}
            </span>
          )}
          {part.stdout && <pre className={cn(BOX, "whitespace-pre-wrap")}>{part.stdout}</pre>}
          {part.stderr && (
            <pre className={cn(BOX, "border-verdict-block/40 whitespace-pre-wrap text-diff-del-fg")}>
              <span className="mb-1 block font-sans text-[10.5px] text-faint uppercase">stderr</span>
              {part.stderr}
            </pre>
          )}
          {!part.stdout && !part.stderr && <p className="text-xs text-muted-foreground">It printed nothing.</p>}
        </div>
      );
    case "file":
      return (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <FileCode2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="text-muted-foreground">{part.action}</span>
          <span className="font-mono break-all">{part.path}</span>
          {part.detail && <span className="text-faint">{part.detail}</span>}
        </p>
      );
    case "search":
      return (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <Search className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{part.pattern}</code>
          {part.where && (
            <>
              <span className="text-muted-foreground">in</span>
              <span className="font-mono">{part.where}</span>
            </>
          )}
        </p>
      );
    case "diff":
      return (
        <div className="overflow-hidden rounded-md border">
          {part.changes.map((change, i) => (
            <div key={i}>
              {part.changes.length > 1 && (
                <p className="border-b bg-muted px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
                  {change.path}
                </p>
              )}
              <ChangeLines lines={change.lines} />
            </div>
          ))}
        </div>
      );
    case "code":
      return <pre className={cn(BOX, "whitespace-pre-wrap")}>{part.text}</pre>;
    case "list":
      return (
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <FileSearch className="size-3.5" aria-hidden="true" />
            {part.items.length} result{part.items.length === 1 ? "" : "s"}
          </span>
          <ul className={cn(BOX, "flex flex-col")}>
            {part.items.map((item, i) => (
              <li key={i} className="break-all">
                {item}
              </li>
            ))}
          </ul>
        </div>
      );
    case "fields":
      return (
        <dl className="grid grid-cols-[minmax(0,90px)_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          {part.rows.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="truncate text-muted-foreground">{key}</dt>
              <dd className="font-mono break-words whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      );
    case "note":
      return <p className="text-xs leading-relaxed text-muted-foreground">{part.text}</p>;
  }
}

/** Removed and added lines with their sign; the sign is hidden from screen readers, which hear a word instead. */
export function ChangeLines({ lines }: { lines: DiffLine[] }) {
  return (
    <pre className="overflow-x-auto font-mono text-[12px] leading-[1.7]">
      {lines.map((line, n) => (
        <div
          key={n}
          className={cn(
            "grid grid-cols-[22px_minmax(0,1fr)] px-2.5 whitespace-pre",
            line.type === "add" && "bg-diff-add",
            line.type === "del" && "bg-diff-del",
          )}
        >
          <span
            className={cn(
              "select-none",
              line.type === "add" && "text-diff-add-fg",
              line.type === "del" && "text-diff-del-fg",
            )}
            aria-hidden="true"
          >
            {line.type === "add" ? "+" : line.type === "del" ? "−" : " "}
          </span>
          <span>
            <span className="sr-only">{line.type === "add" ? "added: " : line.type === "del" ? "removed: " : ""}</span>
            {line.text || " "}
          </span>
        </div>
      ))}
    </pre>
  );
}

function Raw({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="mt-2">
      <span className="text-faint">{label}</span>
      <pre className={cn(BOX, "mt-1 break-words whitespace-pre-wrap")}>
        {value === undefined || value === null
          ? "none"
          : typeof value === "string"
            ? value
            : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
