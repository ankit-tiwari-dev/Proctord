"use client";

import { useRef, useState } from "react";
import { type DashboardEvent, type PublicEvent, agentLabel, blobNote, eventTarget, timelineChip } from "@/lib/events";
import { cn } from "@/lib/utils";
import { EventDetail, clock } from "./overview";
import { EmptyNote } from "./page-parts";
import { VerdictBadge } from "./verdict";

type Row = DashboardEvent | PublicEvent;

/**
 * A list of events; each row opens the same detail panel the Overview uses, or calls `onPick` instead.
 * Tool calls show their verdict; prompts, stops and other hooks show what happened.
 */
export function Timeline({
  events,
  showAgent = false,
  showDate = false,
  highlightId,
  onPick,
  label,
  emptyText = "No tool calls recorded.",
}: {
  events: Row[];
  showAgent?: boolean;
  showDate?: boolean;
  highlightId?: string | null;
  onPick?: (event: Row) => void;
  label?: string;
  emptyText?: string;
}) {
  const [selected, setSelected] = useState<DashboardEvent | null>(null);
  const list = useRef<HTMLOListElement>(null);
  if (events.length === 0) return <EmptyNote>{emptyText}</EmptyNote>;
  return (
    <>
      <ol ref={list} className="flex flex-col" aria-label={label} data-testid="timeline">
        {events.map((event) => {
          const chip = timelineChip(event);
          const tool = event.hookEventName === "PreToolUse" || event.hookEventName === "PostToolUse";
          const blob = "sequenceNum" in event ? blobNote(event) : null;
          const hit = event.id === highlightId;
          const day = showDate ? new Date(event.timestamp).toLocaleDateString() : "";
          return (
            <li key={event.id} className="border-b last:border-b-0">
              <button
                type="button"
                className={cn(
                  "grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-1 py-2 text-left hover:bg-accent/50 sm:grid-cols-[78px_128px_minmax(0,1fr)]",
                  hit && "bg-verdict-ask-soft/50",
                )}
                data-testid="timeline-row"
                aria-current={hit ? "true" : undefined}
                onClick={() => (onPick ? onPick(event) : setSelected(event))}
              >
                <time
                  className="flex flex-col font-mono text-[11.5px] text-faint"
                  dateTime={new Date(event.timestamp).toISOString()}
                >
                  {day && <span>{day}</span>}
                  {clock(event.timestamp)}
                </time>
                <span>
                  {chip.tone === "status" ? (
                    <VerdictBadge status={chip.label} />
                  ) : (
                    <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {chip.label}
                    </span>
                  )}
                </span>
                <span className="col-span-2 flex min-w-0 flex-col gap-0.5 sm:col-span-1">
                  <span className="font-mono text-[12.5px] break-all">
                    {tool && <span className="text-muted-foreground">{event.toolName} </span>}
                    {tool ? eventTarget(event) : ""}
                  </span>
                  {/* A plain pass carries a stock "passed all policies" reason that would repeat on every row. */}
                  {event.reason && chip.label !== "Allowed" && chip.label !== "Completed" && (
                    <small className="text-xs leading-relaxed text-muted-foreground">{event.reason}</small>
                  )}
                  {blob && <small className="text-xs text-verdict-ask">{blob}</small>}
                  {showAgent && (
                    <small className="text-xs text-faint">
                      {agentLabel(event.agent)}, <code className="font-mono">{event.sessionId}</code>
                    </small>
                  )}
                </span>
                {/* The visible text names the row (WCAG 2.5.3); the action follows it for a screen reader. */}
                <span className="sr-only">. {onPick ? "Open this session at this event" : "Open details"}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {!onPick && (
        <EventDetail
          event={selected}
          onClose={() => setSelected(null)}
          fallbackFocus={() => list.current?.querySelector("button")?.focus()}
          events={events}
        />
      )}
    </>
  );
}
