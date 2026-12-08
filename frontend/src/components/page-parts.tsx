"use client";

import type { ReactNode } from "react";
import { Copy } from "lucide-react";
import type { DashboardSnapshot } from "@/lib/events";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

/** A page's top bar: its title, a short count or note, and its controls on the right. */
export function PageHead({ title, meta, children }: { title: string; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex min-h-12 flex-wrap items-center gap-3 border-b bg-sidebar px-5 py-2">
      <h1 data-testid="page-title" className="text-[15px] font-semibold">
        {title}
      </h1>
      {meta && <span className="text-muted-foreground">{meta}</span>}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </header>
  );
}

/** The scrolling area under a page's top bar; the lede says what the page is for. */
export function PageBody({ lede, children }: { lede?: string; children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 p-4 md:p-5">
        {lede && <p className="max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{lede}</p>}
        {children}
      </div>
    </div>
  );
}

export function Panel({
  title,
  hint,
  className,
  labelledBy,
  testId,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  className?: string;
  labelledBy?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn("flex min-w-0 flex-col gap-2 rounded-lg border bg-card px-3.5 py-3", className)}
      aria-labelledby={labelledBy}
      data-testid={testId}
    >
      <h2
        id={labelledBy}
        className="flex items-baseline justify-between gap-3 text-xs font-semibold text-muted-foreground"
      >
        {title}
        {hint && <span className="font-normal text-faint">{hint}</span>}
      </h2>
      {children}
    </section>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-muted-foreground">{children}</p>;
}

/** The backend always sends `source`, so a snapshot without one is the empty stand-in shown before its first answer. */
export function snapshotLoaded(snapshot: DashboardSnapshot): boolean {
  return snapshot.source !== undefined;
}

/** Stands in for a page's lists until the first snapshot; content that replaces it is new, so nothing on screen moves. */
export function LoadingBox({ what }: { what: string }) {
  return (
    <div className="rounded-lg border bg-card">
      <EmptyNote>Loading {what}…</EmptyNote>
    </div>
  );
}

/** The backend sends only the newest events, so pages built from them must say when older ones are missing. */
export function PartialNote({ snapshot }: { snapshot: DashboardSnapshot }) {
  if (snapshot.events.length >= snapshot.counts.totalEvents) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Built from the newest {snapshot.events.length.toLocaleString()} of {snapshot.counts.totalEvents.toLocaleString()}{" "}
      recorded events.
    </p>
  );
}

export function CommandLine({
  label,
  command,
  onCopy,
}: {
  label: string;
  command: string;
  onCopy: (text: string, label: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1" data-testid="command-line">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2 rounded-md border bg-background py-1 pr-1 pl-2.5">
        <code className="min-w-0 flex-1 font-mono text-xs break-all" data-testid="command-text">
          <span className="text-verdict-ok select-none" aria-hidden="true">
            ${" "}
          </span>
          {command}
        </code>
        <Button variant="ghost" size="sm" data-testid="command-copy" onClick={() => onCopy(command, "Command")}>
          <Copy aria-hidden="true" />
          Copy
        </Button>
      </div>
    </div>
  );
}

/** On a phone the detail sits under the list, so picking an item must bring the detail into view. */
export function revealOnPhone(element: HTMLElement | null) {
  if (element && window.matchMedia("(max-width: 860px)").matches) element.scrollIntoView({ block: "start" });
}
