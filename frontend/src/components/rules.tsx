"use client";

import { useMemo, useRef, useState } from "react";
import { type DashboardSnapshot, type RuleSummary, statusTone, summarizeRules } from "@/lib/events";
import { cn } from "@/lib/utils";
import {
  CommandLine,
  EmptyNote,
  LoadingBox,
  PageBody,
  PageHead,
  Panel,
  PartialNote,
  revealOnPhone,
  snapshotLoaded,
} from "./page-parts";
import { clock } from "./overview";
import { Timeline } from "./timeline";
import { VerdictBadge } from "./verdict";

const VERDICTS = ["Blocked", "Needs approval", "Guidance", "Observed"];

const BAR: Record<string, string> = {
  blocked: "bg-verdict-block",
  review: "bg-verdict-ask",
  guidance: "bg-verdict-guide",
  allowed: "bg-verdict-ok",
};

export default function Rules({
  snapshot,
  onCopy,
}: {
  snapshot: DashboardSnapshot;
  onCopy: (text: string, label: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const detail = useRef<HTMLElement>(null);
  const rules = useMemo(() => summarizeRules(snapshot.events), [snapshot.events]);
  const selected = rules.find((rule) => rule.id === picked) ?? rules[0];
  const loaded = snapshotLoaded(snapshot);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHead title="Rules" meta={loaded ? `${rules.length} acted` : undefined} />
      <PageBody lede="The rules that stepped in during this project's sessions, and the calls they acted on.">
        <PartialNote snapshot={snapshot} />
        {/* The how-to waits for the first snapshot too: rendered under a placeholder, the list would push it down. */}
        {!loaded ? (
          <LoadingBox what="rules" />
        ) : rules.length === 0 ? (
          <div className="rounded-lg border bg-card">
            <EmptyNote>
              No rule has acted yet. A rule shows up here once it blocks, guides or asks about a call.
            </EmptyNote>
          </div>
        ) : (
          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
            <ul
              className="flex flex-col overflow-hidden rounded-lg border bg-card"
              aria-label="Rules that acted"
              data-testid="rule-list"
            >
              {rules.map((rule) => {
                const current = rule.id === selected?.id;
                return (
                  <li key={rule.id} className="border-b last:border-b-0">
                    <button
                      type="button"
                      className={cn(
                        "flex w-full flex-col gap-1.5 px-3.5 py-2.5 text-left hover:bg-accent/50",
                        current && "bg-accent shadow-[inset_2px_0_0_var(--primary)]",
                      )}
                      data-testid="rule-item"
                      aria-current={current ? "true" : undefined}
                      onClick={() => {
                        setPicked(rule.id);
                        revealOnPhone(detail.current);
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={cn("h-3.5 w-[3px] shrink-0 rounded-full", BAR[statusTone(topVerdict(rule))])}
                          aria-hidden="true"
                        />
                        <code className="min-w-0 truncate font-mono text-[12.5px] font-medium">{rule.id}</code>
                        <span className="ml-auto font-mono text-[11px] text-faint">{clock(rule.timestamp)}</span>
                      </span>
                      {rule.latestReason && (
                        <span className="line-clamp-2 text-xs text-muted-foreground">
                          {firstLine(rule.latestReason)}
                        </span>
                      )}
                      <VerdictCounts rule={rule} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {selected && (
              <section
                ref={detail}
                className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-3.5 py-3"
                aria-labelledby="rule-title"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 id="rule-title" className="font-mono text-sm font-semibold" data-testid="rule-detail-title">
                    {selected.id}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    acted {selected.count} time{selected.count === 1 ? "" : "s"}, last at {clock(selected.timestamp)}
                  </span>
                </div>
                {selected.latestReason && (
                  <p className="rounded-r-md border-l-[3px] border-primary bg-muted/60 px-3 py-2 text-xs leading-relaxed">
                    {selected.latestReason}
                  </p>
                )}
                <Timeline events={selected.events} showAgent />
              </section>
            )}
          </div>
        )}
        {loaded && (
          <Panel title="Change a rule" labelledBy="rules-howto">
            <p className="text-[13px] text-muted-foreground">
              Rules live in the CLI, so this page shows what they did and the CLI changes them. Run these from the
              project folder.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <CommandLine label="See every rule" command="proctord policies list" onCopy={onCopy} />
              <CommandLine
                label="Try a command"
                command='proctord policies test --command "git push origin main"'
                onCopy={onCopy}
              />
            </div>
          </Panel>
        )}
      </PageBody>
    </div>
  );
}

function topVerdict(rule: RuleSummary): string {
  return VERDICTS.find((verdict) => rule.counts[verdict]) ?? "Allowed";
}

function VerdictCounts({ rule }: { rule: RuleSummary }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {VERDICTS.filter((verdict) => rule.counts[verdict]).map((verdict) => (
        <span key={verdict} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <VerdictBadge status={verdict} /> {rule.counts[verdict]}
        </span>
      ))}
    </span>
  );
}

function firstLine(text: string): string {
  return text.split("\n")[0] ?? text;
}
