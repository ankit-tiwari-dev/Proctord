"use client";

import { type ReactNode, memo, useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Hand, Pause, Play, Search, X } from "lucide-react";
import {
  type ApprovalWindow,
  type DashboardEvent,
  type DashboardSnapshot,
  type StreamFilter,
  activityBuckets,
  agentLabel,
  agentTotals,
  approvalRequests,
  blockedHeatmap,
  eventStatus,
  eventTarget,
  filterStream,
  newlyArrived,
  nextApprovalExpiry,
  projectName,
  relativeTime,
  statusTone,
  streamCounts,
  summarizeRules,
  unseenEvents,
} from "@/lib/events";
import { ESTIMATED_PROJECT, projectCostView } from "@/lib/cost";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { snapshotLoaded } from "./page-parts";
import { VerdictBadge } from "./verdict";

const SETUP_COMMAND = "proctord init --agent all";
const STREAM_ROWS = 50;
const NEEDS_SHOWN = 3;

type Props = {
  snapshot: DashboardSnapshot;
  connected: boolean;
  backendReachable: boolean;
  checked: boolean;
  onCopy: (text: string, label: string) => void;
};

export default function Overview({ snapshot, connected, backendReachable, checked, onCopy }: Props) {
  const [filter, setFilter] = useState<StreamFilter>("all");
  const [agent, setAgent] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [frozen, setFrozen] = useState<DashboardEvent[] | null>(null);
  const [selected, setSelected] = useState<DashboardEvent | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const seen = useRef<Set<string> | null>(null);
  const freshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);

  const paused = frozen !== null;
  const shown = frozen ?? snapshot.events;
  const queued = useMemo(() => (frozen ? unseenEvents(snapshot.events, frozen) : []), [snapshot.events, frozen]);

  useEffect(() => {
    const added = newlyArrived(seen.current, shown);
    seen.current = new Set(shown.map((event) => event.id));
    if (!added.length) return;
    setFresh(new Set(added));
    // One tool call triggers several refreshes; a refresh that adds nothing must not cancel the pending clear.
    clearTimeout(freshTimer.current);
    freshTimer.current = setTimeout(() => setFresh(new Set()), 1600);
  }, [shown]);

  useEffect(() => () => clearTimeout(freshTimer.current), []);

  const agents = useMemo(() => [...new Set(snapshot.events.map((event) => event.agent))], [snapshot.events]);
  const byAgent = useMemo(
    () => (agent === "all" ? shown : shown.filter((event) => event.agent === agent)),
    [shown, agent],
  );
  const counts = useMemo(() => streamCounts(byAgent), [byAgent]);
  const visible = useMemo(() => filterStream(byAgent, filter, query), [byAgent, filter, query]);
  const { events, approvals } = snapshot;
  const windowNow = useWindowNow(approvals);
  const { waiting } = useMemo(() => approvalRequests({ events, approvals }, windowNow), [events, approvals, windowNow]);
  const latest = snapshot.events[0];
  const empty = checked && backendReachable && snapshot.events.length === 0;
  const loaded = snapshotLoaded(snapshot);

  let liveState = "Connecting";
  let lastEvent: ReactNode = null;
  let live = "text-muted-foreground";
  if (checked && !backendReachable) {
    liveState = "Offline · reconnecting";
    live = "text-verdict-block border-verdict-block/40";
  } else if (connected) {
    liveState = paused ? "Paused" : "Live";
    lastEvent = latest ? (
      <span className="text-muted-foreground">
        {" "}
        · last event <Ago time={latest.timestamp} />
      </span>
    ) : null;
    live = paused ? "text-muted-foreground" : "text-verdict-ok border-verdict-ok/30";
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-12 flex-wrap items-center gap-3 border-b bg-sidebar px-5 py-2">
        <h1 data-testid="page-title" className="text-[15px] font-semibold">
          Overview
        </h1>
        <span className="text-muted-foreground">{projectName(snapshot.source?.projectPath)}</span>
        <div className="ml-auto flex items-center gap-2">
          <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-md border bg-card px-2.5 text-xs", live)}>
            <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
            {/* Only the state is announced; the ticking "last event" time would be read out every second. */}
            <span role="status" data-testid="live-state" className="font-medium">
              {liveState}
            </span>
            {lastEvent}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!paused && !backendReachable}
            onClick={() => setFrozen(paused ? null : snapshot.events)}
          >
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            {paused ? "Resume" : "Pause"}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-2.5">
        <div className="flex rounded-md border bg-card p-0.5" role="group" aria-label="Filter by verdict">
          <FilterPill label="All" count={counts.all} active={filter === "all"} onClick={() => setFilter("all")} />
          <FilterPill
            label="Blocked"
            count={counts.blocked}
            active={filter === "Blocked"}
            onClick={() => setFilter("Blocked")}
          />
          <FilterPill
            label="Needs approval"
            count={counts.approval}
            active={filter === "Needs approval"}
            onClick={() => setFilter("Needs approval")}
          />
        </div>
        <label className="flex h-9 items-center gap-1.5 rounded-md border bg-card px-2.5 text-xs text-muted-foreground md:h-8">
          agent
          <select
            value={agent}
            onChange={(event) => setAgent(event.target.value)}
            className="bg-transparent font-medium text-foreground outline-none"
          >
            <option value="all">All</option>
            {agents.map((name) => (
              <option key={name} value={name}>
                {agentLabel(name)}
              </option>
            ))}
          </select>
        </label>
        <label className="relative flex w-full items-center sm:w-72">
          <Search className="absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Search commands, files and rules</span>
          <input
            ref={searchRef}
            type="search"
            data-testid="stream-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search commands, files, rules"
            className="h-9 w-full rounded-md border bg-card pr-3 pl-8 text-xs outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring md:h-8"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-1 gap-2.5 p-3 md:grid-cols-12 md:p-5">
          <section className="contents" aria-label="Totals" data-testid="totals">
            <Stat
              label="Tool calls"
              hint="recorded"
              value={snapshot.counts.toolCalls.toLocaleString()}
              testId="total-tool-calls"
              note={`${snapshot.counts.totalEvents.toLocaleString()} events stored locally`}
              spark={<Spark events={snapshot.events} pick="all" color="var(--chart-1)" />}
            />
            <Stat
              label="Blocked"
              hint="recorded"
              tone="block"
              value={snapshot.counts.blockedCalls.toLocaleString()}
              testId="total-blocked"
              note="stopped by your rules"
              cardTestId="card-blocked"
              action="Show blocked calls"
              onClick={() => {
                setFilter("Blocked");
                searchRef.current?.focus();
              }}
              spark={<Spark events={snapshot.events} pick="blocked" color="var(--verdict-block)" />}
            />
            <Stat
              label="Asked you"
              hint="recorded"
              tone="ask"
              value={snapshot.counts.reviewCalls.toLocaleString()}
              testId="total-approval"
              note={waiting.length ? `${waiting.length} waiting now` : "nothing waiting now"}
              cardTestId="card-approval"
              action="Show approval requests"
              onClick={() => setFilter("Needs approval")}
              spark={<Spark events={snapshot.events} pick="review" color="var(--verdict-ask)" />}
            />
            <CostStat counts={snapshot.counts} loaded={loaded} />
          </section>

          {waiting.length > 0 && (
            <section
              className="flex flex-col gap-2 rounded-lg border border-verdict-ask/40 bg-verdict-ask-soft/50 p-3 md:col-span-12"
              aria-labelledby="pd-needs-title"
              data-testid="needs-you"
            >
              <h2 id="pd-needs-title" className="flex items-center gap-2 text-xs font-semibold text-verdict-ask">
                <Hand className="size-3.5" aria-hidden="true" />
                Waiting on you · {waiting.length}
                <span className="font-normal text-muted-foreground">Answer each one in the agent that asked.</span>
              </h2>
              <ul className="flex flex-col gap-1.5">
                {waiting.slice(0, NEEDS_SHOWN).map((event) => (
                  <li key={event.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <code className="rounded border border-verdict-ask/30 bg-background/60 px-2 py-1 font-mono text-[12.5px] text-foreground">
                      {eventTarget(event) || event.toolName}
                    </code>
                    <span className="text-muted-foreground">
                      {agentLabel(event.agent)} · <Ago time={event.timestamp} />
                      {event.ruleId ? ` · ${event.ruleId}` : ""}
                    </span>
                    {event.reason && <span className="text-foreground/80">{event.reason}</span>}
                  </li>
                ))}
              </ul>
              {waiting.length > NEEDS_SHOWN && (
                <a href="#waiting" className="text-xs font-medium text-verdict-ask hover:underline">
                  {waiting.length - NEEDS_SHOWN} more waiting. See them all
                </a>
              )}
            </section>
          )}

          {!loaded ? (
            <Panel title="Loading" className="md:col-span-12">
              <p className="py-10 text-center text-sm text-muted-foreground">Loading the audit log…</p>
            </Panel>
          ) : (
            <>
              <ActivityChart snapshot={snapshot} />
              <RulesPanel snapshot={snapshot} />

              <Panel
                title="Live stream"
                hint={visible.length ? "click a row for its details" : undefined}
                className="min-w-0 md:col-span-8"
                labelledBy="pd-stream-title"
              >
                <div aria-live="polite">
                  {queued.length > 0 && (
                    <button
                      type="button"
                      className="mb-2 w-full rounded-md bg-primary/15 py-1.5 text-xs font-medium text-primary hover:bg-primary/25"
                      onClick={() => setFrozen(snapshot.events)}
                    >
                      {queued.length} new event{queued.length === 1 ? "" : "s"}. Show them
                    </button>
                  )}
                </div>
                {empty ? (
                  <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                    <h3 data-testid="stream-empty" className="text-sm font-semibold">
                      No agent activity yet
                    </h3>
                    <p className="max-w-md text-xs text-muted-foreground">
                      Set up the hooks in your project, then start an agent. Each tool call it makes shows up here.
                    </p>
                    <span className="flex items-center gap-2 rounded-md border bg-background py-1 pr-1 pl-3">
                      <code className="font-mono text-xs">{SETUP_COMMAND}</code>
                      <Button size="sm" variant="secondary" onClick={() => onCopy(SETUP_COMMAND, "Setup command")}>
                        Copy
                      </Button>
                    </span>
                  </div>
                ) : visible.length === 0 && shown.length > 0 ? (
                  <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                    <h3 data-testid="stream-no-match" className="text-sm font-semibold">
                      Nothing matches
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      No events match this filter{query.trim() ? " and search" : ""}.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setQuery("");
                        setFilter("all");
                        setAgent("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                ) : (
                  <div
                    className="max-h-[560px] overflow-auto"
                    role="region"
                    aria-label="Events"
                    tabIndex={0}
                    data-testid="stream-table"
                  >
                    <div
                      className="sticky top-0 z-10 hidden grid-cols-[72px_118px_100px_56px_minmax(0,1fr)_minmax(0,170px)] gap-3 border-b bg-card px-2 py-1.5 text-[11.5px] text-faint md:grid"
                      aria-hidden="true"
                    >
                      <span>time</span>
                      <span>verdict</span>
                      <span>agent</span>
                      <span>tool</span>
                      <span>target</span>
                      <span>rule</span>
                    </div>
                    <ul>
                      {(showAll ? visible : visible.slice(0, STREAM_ROWS)).map((event) => (
                        <li key={event.id} className="border-b border-border/60 last:border-b-0">
                          <StreamRow event={event} fresh={fresh.has(event.id)} onOpen={setSelected} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {visible.length > STREAM_ROWS && (
                  <p className="border-t pt-2 text-xs text-muted-foreground">
                    {showAll
                      ? `Showing all ${visible.length}.`
                      : `Showing the newest ${STREAM_ROWS} of ${visible.length}.`}{" "}
                    <button
                      type="button"
                      className="font-medium text-primary hover:underline"
                      onClick={() => setShowAll(!showAll)}
                    >
                      {showAll ? `Show the newest ${STREAM_ROWS}` : `Show all ${visible.length}`}
                    </button>
                  </p>
                )}
              </Panel>

              <AgentsPanel snapshot={snapshot} />
            </>
          )}
        </div>
      </div>

      <EventDetail
        event={selected}
        onClose={() => setSelected(null)}
        fallbackFocus={() => searchRef.current?.focus()}
      />
    </div>
  );
}

function Panel({
  title,
  hint,
  className,
  labelledBy,
  children,
}: {
  title: string;
  hint?: ReactNode;
  className?: string;
  labelledBy?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn("flex min-w-0 flex-col gap-2 rounded-lg border bg-card px-3.5 py-3", className)}
      aria-labelledby={labelledBy}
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

function Stat({
  label,
  hint,
  value,
  note,
  testId,
  tone,
  cardTestId,
  action,
  onClick,
  spark,
}: {
  label: string;
  hint: string;
  value: ReactNode;
  note: ReactNode;
  testId: string;
  tone?: "block" | "ask";
  cardTestId?: string;
  action?: string;
  onClick?: () => void;
  spark?: ReactNode;
}) {
  const body = (
    <>
      <span className="flex justify-between text-xs font-semibold text-muted-foreground">
        {label}
        <span className="font-normal text-faint">{hint}</span>
      </span>
      <span
        data-testid={testId}
        className={cn(
          "text-[32px] leading-tight font-bold tracking-tight",
          tone === "block" && "text-verdict-block",
          tone === "ask" && "text-verdict-ask",
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{note}</span>
      {spark}
    </>
  );
  const frame =
    "flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-3.5 py-3 text-left md:col-span-6 xl:col-span-3";
  if (!onClick) return <div className={frame}>{body}</div>;
  return (
    <button
      type="button"
      data-testid={cardTestId}
      onClick={onClick}
      className={cn(frame, "transition-colors hover:border-primary/50")}
    >
      {body}
      {/* The visible text names the button (WCAG 2.5.3); the action follows it for a screen reader. */}
      <span className="sr-only">. {action}</span>
    </button>
  );
}

/** Calls per hour over the last 24 hours as a small area line; decorative, the number above it says the total. */
function Spark({
  events,
  pick,
  color,
}: {
  events: DashboardEvent[];
  pick: "all" | "blocked" | "review";
  color: string;
}) {
  const now = useNow(60_000);
  const values = useMemo(
    () =>
      activityBuckets(events, now).map((bucket) =>
        pick === "all" ? bucket.allowed + bucket.blocked + bucket.review + bucket.guidance : bucket[pick],
      ),
    [events, now, pick],
  );
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 300},${36 - (v / max) * 32}`).join(" ");
  return (
    <svg viewBox="0 0 300 38" preserveAspectRatio="none" className="mt-1 h-9 w-full" aria-hidden="true">
      <polygon points={`0,38 ${points} 300,38`} fill={color} fillOpacity="0.14" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function CostStat({ counts, loaded }: { counts: DashboardSnapshot["counts"]; loaded: boolean }) {
  const view = projectCostView(counts);
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-3.5 py-3 md:col-span-6 xl:col-span-3">
      <span className="flex justify-between text-xs font-semibold text-muted-foreground">
        Spend
        <span className="font-normal text-faint">Claude Code</span>
      </span>
      {/* Before the first snapshot it keeps the recorded layout; the taller "none" help text would shrink the row. */}
      {!loaded ? (
        <>
          <span className="text-[32px] leading-tight font-bold">–</span>
          <span className="text-xs text-muted-foreground">Loading</span>
        </>
      ) : view.kind === "recorded" ? (
        <>
          <span className="text-[32px] leading-tight font-bold tracking-tight">{view.costText}</span>
          <span className="text-xs text-muted-foreground">
            {view.sub}{" "}
            {view.estimated && (
              <span className="underline decoration-dotted" title={ESTIMATED_PROJECT}>
                estimated<span className="sr-only">: {ESTIMATED_PROJECT}</span>
              </span>
            )}
          </span>
        </>
      ) : (
        <>
          <span className="mt-1 text-sm font-medium">{view.text}</span>
          {view.help && <span className="text-xs text-muted-foreground">{view.help}</span>}
        </>
      )}
    </div>
  );
}

const ACTIVITY_CONFIG = {
  allowed: { label: "Allowed", color: "var(--chart-5)" },
  guidance: { label: "Guidance", color: "var(--verdict-guide)" },
  review: { label: "Asked you", color: "var(--verdict-ask)" },
  blocked: { label: "Blocked", color: "var(--verdict-block)" },
} satisfies ChartConfig;

function ActivityChart({ snapshot }: { snapshot: DashboardSnapshot }) {
  const now = useNow(60_000);
  const data = useMemo(
    () =>
      activityBuckets(snapshot.events, now).map((bucket) => ({
        ...bucket,
        hour: new Date(bucket.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }),
      })),
    [snapshot.events, now],
  );
  const total = data.reduce((sum, b) => sum + b.allowed + b.guidance + b.review + b.blocked, 0);
  const blocked = data.reduce((sum, b) => sum + b.blocked, 0);
  const partial = snapshot.events.length < snapshot.counts.totalEvents;
  return (
    <Panel
      title="Calls per hour by verdict"
      hint={partial ? `newest ${snapshot.events.length.toLocaleString()} events · last 24 h` : "last 24 h"}
      className="md:col-span-12 xl:col-span-8"
    >
      <ChartContainer
        config={ACTIVITY_CONFIG}
        className="aspect-auto h-52 w-full"
        role="img"
        aria-label={`Tool calls per hour over the last 24 hours: ${total} in total, ${blocked} blocked.`}
      >
        <BarChart data={data} margin={{ left: -22, right: 2, top: 6 }} barCategoryGap={3}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="hour" tickLine={false} axisLine={false} tickMargin={6} minTickGap={28} />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={44} />
          <ChartTooltip cursor={{ fill: "var(--accent)", opacity: 0.5 }} content={<ChartTooltipContent />} />
          <Bar dataKey="allowed" stackId="a" fill="var(--color-allowed)" />
          <Bar dataKey="guidance" stackId="a" fill="var(--color-guidance)" />
          <Bar dataKey="review" stackId="a" fill="var(--color-review)" />
          <Bar dataKey="blocked" stackId="a" fill="var(--color-blocked)" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ChartContainer>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
        {Object.entries(ACTIVITY_CONFIG).map(([key, item]) => (
          <span key={key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px]" style={{ background: item.color }} aria-hidden="true" />
            {item.label}
          </span>
        ))}
        <span className="ml-auto">
          {total.toLocaleString()} calls, {blocked.toLocaleString()} blocked
        </span>
      </div>
    </Panel>
  );
}

const TONE_BAR: Record<string, string> = {
  blocked: "bg-verdict-block",
  review: "bg-verdict-ask",
  guidance: "bg-verdict-guide",
  allowed: "bg-verdict-ok",
};

function RulesPanel({ snapshot }: { snapshot: DashboardSnapshot }) {
  const rules = useMemo(() => summarizeRules(snapshot.events).slice(0, 5), [snapshot.events]);
  const { toolCalls, blockedCalls, reviewCalls } = snapshot.counts;
  const passed = toolCalls ? Math.round(((toolCalls - blockedCalls - reviewCalls) / toolCalls) * 100) : 100;
  const top = Math.max(1, ...rules.map((rule) => rule.count));
  return (
    <Panel title="Rules that fired" hint="newest events" className="md:col-span-12 xl:col-span-4">
      <div className="flex items-center gap-4">
        <div
          className="grid size-24 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(var(--verdict-ok) 0 ${passed}%, var(--muted) ${passed}% 100%)` }}
          role="img"
          aria-label={`${passed}% of tool calls went ahead without being blocked or asking you`}
        >
          <span className="grid size-[74px] place-items-center rounded-full bg-card text-xl font-bold">{passed}%</span>
        </div>
        <p className="text-xs text-muted-foreground">
          of tool calls went ahead without being blocked or asking you. These rules stopped or steered the rest:
        </p>
      </div>
      {rules.length === 0 ? (
        <p className="text-xs text-muted-foreground">No rule has fired yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.map((rule) => (
            <li key={rule.id}>
              <a href="#rules" className="group block">
                <span className="flex justify-between gap-2 text-xs">
                  <span className="truncate font-mono group-hover:underline">{rule.id}</span>
                  <span className="text-muted-foreground">{rule.count}</span>
                </span>
                <span className="mt-1 block h-1.5 rounded-full bg-muted">
                  <span
                    className={cn("block h-full rounded-full", TONE_BAR[statusTone(rule.latestDecision)])}
                    style={{ width: `${(rule.count / top) * 100}%` }}
                  />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const AGENT_COLOURS = ["#d97757", "#6aa9ff", "#b18cff", "#4fd1a5", "#ffc24b"];

function AgentsPanel({ snapshot }: { snapshot: DashboardSnapshot }) {
  const now = useNow(60_000);
  const agents = useMemo(() => agentTotals(snapshot.sessions), [snapshot.sessions]);
  const grid = useMemo(() => blockedHeatmap(snapshot.events, now), [snapshot.events, now]);
  const top = Math.max(1, ...agents.map((agent) => agent.calls));
  const peak = Math.max(1, ...grid.flat());
  const active = new Set(snapshot.sessions.filter((s) => s.status === "active").map((s) => s.agent));
  const days = grid.map((_, i) => new Date(now - (6 - i) * 86_400_000).toLocaleDateString([], { weekday: "short" }));
  return (
    <Panel title="Agents" hint="calls · blocked · cost" className="md:col-span-12 xl:col-span-4">
      {agents.length === 0 ? (
        <p className="text-xs text-muted-foreground">No sessions recorded yet.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {agents.map((agent, i) => (
            <li key={agent.agent}>
              <span className="flex justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn("size-1.5 rounded-full", active.has(agent.agent) ? "bg-verdict-ok" : "bg-faint")}
                    aria-hidden="true"
                  />
                  {agentLabel(agent.agent)}
                  {active.has(agent.agent) && <span className="sr-only"> (active)</span>}
                </span>
                <span className="text-muted-foreground">
                  {agent.calls.toLocaleString()} · {agent.blocked} ·{" "}
                  {agent.costUsd === null ? "no cost" : `$${agent.costUsd.toFixed(2)}`}
                </span>
              </span>
              <span className="mt-1 block h-1.5 rounded-full bg-muted">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${(agent.calls / top) * 100}%`,
                    background: AGENT_COLOURS[i % AGENT_COLOURS.length],
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mt-3 flex justify-between text-xs font-semibold text-muted-foreground">
        Blocked calls
        <span className="font-normal text-faint">7 days × 24 h</span>
      </h3>
      <table className="w-full border-separate border-spacing-[2px]" aria-label="Blocked calls per day and hour">
        <tbody>
          {grid.map((row, d) => (
            <tr key={d}>
              <th scope="row" className="w-8 pr-1 text-left text-[10px] font-normal text-faint">
                {days[d]}
              </th>
              {row.map((n, h) => (
                <td
                  key={h}
                  title={`${days[d]} ${String(h).padStart(2, "0")}:00 · ${n} blocked`}
                  className="h-3 rounded-[2px] p-0"
                  style={{
                    background: n
                      ? `color-mix(in oklab, var(--verdict-block) ${25 + (n / peak) * 75}%, transparent)`
                      : "var(--muted)",
                  }}
                >
                  <span className="sr-only">{n}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function FilterPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      data-testid={`filter-${label.toLowerCase().replace(/ /g, "-")}`}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs transition-colors md:h-7",
        active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label} <span className="text-[11px] text-faint">{count}</span>
    </button>
  );
}

// Memoized so a refresh or a filter change re-renders only the rows whose event or highlight changed.
const StreamRow = memo(function StreamRow({
  event,
  fresh,
  onOpen,
}: {
  event: DashboardEvent;
  fresh: boolean;
  onOpen: (event: DashboardEvent) => void;
}) {
  const status = eventStatus(event);
  const target = eventTarget(event);
  const rule = ruleName(event);
  return (
    <button
      type="button"
      data-testid="stream-row"
      onClick={() => onOpen(event)}
      className={cn(
        "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-2 py-2 text-left text-xs transition-colors hover:bg-accent/60 md:grid-cols-[72px_118px_100px_56px_minmax(0,1fr)_minmax(0,170px)]",
        fresh && "bg-primary/10",
      )}
    >
      <span className="order-3 font-mono text-muted-foreground md:order-none">{clock(event.timestamp)}</span>
      <span className="order-2 md:order-none">
        <VerdictBadge status={status} />
      </span>
      <span className="order-4 truncate text-muted-foreground md:order-none md:text-foreground">
        {agentLabel(event.agent)}
      </span>
      <span className="hidden md:block">{event.toolName || event.hookEventName}</span>
      <span className="order-1 min-w-0 truncate font-mono text-[12.5px] md:order-none">
        <span className="font-sans text-muted-foreground md:hidden">{event.toolName || event.hookEventName} </span>
        {target}
      </span>
      <span className="hidden truncate font-mono text-[11.5px] text-muted-foreground md:block">{rule || "-"}</span>
      <span className="sr-only">. Open details</span>
    </button>
  );
});

export function Ago({ time }: { time: number }) {
  const now = useNow(1000);
  return <>{relativeTime(time, now).toLowerCase()}</>;
}

/** The verdict chip the pages still on styles.css use; the new design uses VerdictBadge. */
export function StatusChip({ status }: { status: string }) {
  return (
    <span className={`ov-chip ov-chip-${statusTone(status)}`}>
      <StatusIcon status={status} />
      {status}
    </span>
  );
}

const WHY_TONE: Record<string, string> = {
  blocked: "border-verdict-block/40 bg-verdict-block-soft",
  review: "border-verdict-ask/40 bg-verdict-ask-soft",
  guidance: "border-verdict-guide/40 bg-verdict-guide-soft",
  allowed: "border-border bg-muted/50",
};

export function EventDetail({
  event,
  onClose,
  fallbackFocus,
}: {
  event: DashboardEvent | null;
  onClose: () => void;
  fallbackFocus: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (event && !element.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      element.showModal();
    }
  }, [event]);

  function handleClose() {
    onClose();
    // New events can push the opened row out of the list while the panel is open.
    if (opener.current?.isConnected) opener.current.focus();
    else fallbackFocus();
  }

  const status = event ? eventStatus(event) : "";
  const rule = event ? ruleName(event) : "";
  return (
    <dialog
      ref={dialog}
      data-testid="event-drawer"
      aria-labelledby="pd-drawer-title"
      onClose={handleClose}
      onClick={(click) => {
        if (click.target === dialog.current) dialog.current?.close();
      }}
      className="pd m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl border-0 border-l bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      {event && (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
            <div className="flex flex-col gap-2">
              <h2 id="pd-drawer-title" data-testid="event-drawer-title" className="text-base font-semibold">
                {event.toolName || event.hookEventName} · {status}
              </h2>
              <VerdictBadge status={status} className="self-start" />
            </div>
            <a
              href={`#sessions?session=${encodeURIComponent(event.sessionId)}`}
              onClick={() => dialog.current?.close()}
              className="ml-auto self-center rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent"
            >
              Open session
            </a>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close details"
              data-testid="event-drawer-close"
              onClick={() => dialog.current?.close()}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
            <div
              className={cn("rounded-lg border px-4 py-3 text-sm leading-relaxed", WHY_TONE[statusTone(status)])}
              data-testid="event-drawer-reason"
            >
              {event.reason ||
                (rule ? `Matched rule ${rule}.` : "No rule matched, so the call went ahead and was recorded.")}
            </div>
            <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Time</dt>
              <dd className="font-mono">{new Date(event.timestamp).toLocaleString()}</dd>
              <dt className="text-muted-foreground">Agent</dt>
              <dd>{agentLabel(event.agent)}</dd>
              <dt className="text-muted-foreground">Session</dt>
              <dd className="font-mono break-all">{event.sessionId}</dd>
              <dt className="text-muted-foreground">Hook</dt>
              <dd>{event.hookEventName}</dd>
              <dt className="text-muted-foreground">Rule</dt>
              <dd className="font-mono">{rule || "none"}</dd>
              <dt className="text-muted-foreground">Took</dt>
              <dd className="font-mono">
                {event.latencyMs === undefined ? "not recorded" : formatMs(event.latencyMs)}
              </dd>
            </dl>
            <Payload label="Tool input" value={event.toolInput} />
            <Payload label="Tool output" value={event.toolOutput} />
          </div>
        </div>
      )}
    </dialog>
  );
}

function Payload({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

/** The current time, re-read every `period` ms, so only the component showing a ticking time re-renders. */
export function useNow(period: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), period);
    return () => clearInterval(timer);
  }, [period]);
  return now;
}

/**
 * The time the 15-minute window (D-6) is measured at: re-read when new approvals arrive and when the next request
 * leaves the window, so "Needs you" drops a request on time without a clock re-rendering the page every second.
 */
function useWindowNow(approvals: ApprovalWindow): number {
  const [state, setState] = useState(() => ({ approvals, now: Date.now() }));
  let now = state.now;
  if (state.approvals !== approvals) {
    now = Date.now();
    setState({ approvals, now });
  }
  useEffect(() => {
    const leaves = nextApprovalExpiry(approvals, now);
    if (leaves === null) return;
    const timer = setTimeout(() => setState({ approvals, now: Date.now() }), Math.max(0, leaves - Date.now()));
    return () => clearTimeout(timer);
  }, [approvals, now]);
  return now;
}

function ruleName(event: DashboardEvent): string {
  return event.ruleId ?? "";
}

export function clock(time: number): string {
  return new Date(time).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

function Svg({ children, size = 12 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function StatusIcon({ status }: { status: string }) {
  if (status === "Blocked" || status === "Failed")
    return (
      <Svg>
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </Svg>
    );
  if (status === "Needs approval")
    return (
      <Svg>
        <rect x="6" y="4" width="4" height="16" />
        <rect x="14" y="4" width="4" height="16" />
      </Svg>
    );
  if (status === "Guidance")
    return (
      <Svg>
        <polyline points="9 18 15 12 9 6" />
      </Svg>
    );
  if (status === "Observed")
    return (
      <Svg>
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </Svg>
    );
  return (
    <Svg>
      <polyline points="20 6 9 17 4 12" />
    </Svg>
  );
}
