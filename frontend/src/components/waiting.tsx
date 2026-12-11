"use client";

import { useMemo } from "react";
import { CircleCheck, Hand } from "lucide-react";
import {
  type DashboardEvent,
  type DashboardSnapshot,
  agentLabel,
  approvalRequests,
  eventTarget,
  ranAfterwardsIndex,
} from "@/lib/events";
import { cn } from "@/lib/utils";
import { EmptyNote, LoadingBox, PageBody, PageHead, Panel, PartialNote, snapshotLoaded } from "./page-parts";
import { clock } from "./overview";

export default function Waiting({ snapshot, now }: { snapshot: DashboardSnapshot; now: number }) {
  const { events, approvals } = snapshot;
  const { recent, earlier, open } = useMemo(
    () => approvalRequests({ events, approvals }, now),
    [events, approvals, now],
  );
  const loaded = snapshotLoaded(snapshot);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHead
        title="Waiting on you"
        meta={loaded ? `${open} with no record ${open === 1 ? "it" : "they"} ran` : undefined}
      />
      <PageBody lede="Every call an agent paused to ask you about. Answer in the agent's own window; this page shows what happened afterwards.">
        <PartialNote snapshot={snapshot} />
        {/* Earlier waits for the first snapshot: rendered under an empty first group, it would be pushed down. */}
        {loaded ? (
          <>
            <RequestGroup
              title="Last 15 minutes"
              testId="recent"
              note={`${recent.length} request${recent.length === 1 ? "" : "s"}`}
              requests={recent}
              events={snapshot.approvals.events}
              empty="Nothing has needed you in the last 15 minutes. When an agent asks before a risky change, it shows up here."
              markOpen
            />
            <RequestGroup
              title="Earlier"
              testId="earlier"
              note={String(earlier.length)}
              requests={earlier}
              events={snapshot.events}
              empty="Nothing earlier."
            />
          </>
        ) : (
          <LoadingBox what="approval requests" />
        )}
      </PageBody>
    </div>
  );
}

function RequestGroup({
  title,
  testId,
  note,
  requests,
  events,
  empty,
  markOpen = false,
}: {
  title: string;
  testId: string;
  note: string;
  requests: DashboardEvent[];
  events: DashboardEvent[];
  empty: string;
  markOpen?: boolean;
}) {
  const ranAfterwards = useMemo(() => ranAfterwardsIndex(events), [events]);
  return (
    <Panel title={title} hint={note} labelledBy={`requests-${testId}`} testId={`request-group-${testId}`}>
      {requests.length ? (
        <ul className="flex flex-col gap-2">
          {requests.map((request) => {
            const ran = ranAfterwards(request);
            const open = markOpen && !ran;
            return (
              <li
                key={request.id}
                className={cn(
                  "grid gap-x-4 gap-y-1.5 rounded-md border bg-background p-3 sm:grid-cols-[minmax(0,1fr)_auto]",
                  open && "border-verdict-ask/50 bg-verdict-ask-soft/40",
                )}
                data-testid="request-item"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <code className="font-mono text-[13px] break-all">
                    <span className="text-verdict-ask select-none" aria-hidden="true">
                      ${" "}
                    </span>
                    {eventTarget(request) || request.toolName}
                  </code>
                  {request.reason && <p className="text-xs leading-relaxed">{request.reason}</p>}
                  <p className="text-xs text-muted-foreground">
                    {agentLabel(request.agent)}, session <code className="font-mono">{request.sessionId}</code>
                    {request.ruleId && (
                      <>
                        , rule <code className="font-mono">{request.ruleId}</code>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                  <time className="font-mono text-xs text-faint" dateTime={new Date(request.timestamp).toISOString()}>
                    {clock(request.timestamp)}
                  </time>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                      ran ? "bg-verdict-ok-soft text-verdict-ok" : "bg-verdict-ask-soft text-verdict-ask",
                    )}
                    data-testid="request-ran-state"
                  >
                    {ran ? (
                      <CircleCheck className="size-3" aria-hidden="true" />
                    ) : (
                      <Hand className="size-3" aria-hidden="true" />
                    )}
                    {ran ? "Ran afterwards" : "No record it ran"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyNote>{empty}</EmptyNote>
      )}
    </Panel>
  );
}
