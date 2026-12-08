"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCopy, FileCode2, FilePlus2, Hand, Search, ShieldBan, X } from "lucide-react";
import {
  type DashboardEvent,
  type DashboardSession,
  type DashboardSnapshot,
  type PublicEvent,
  agentLabel,
  blobNote,
  eventStatus,
  eventTarget,
  ranAfterwards,
  relativeTime,
  sessionSummaries,
  statusTone,
  timelineChip,
} from "@/lib/events";
import { ESTIMATED_SESSION, costView } from "@/lib/cost";
import {
  type FileChange,
  blockedFiles,
  fileChanges,
  filesChanged,
  isCommand,
  outputFor,
  patchText,
  sessionStats,
} from "@/lib/changes";
import {
  type TimelineCursor,
  type TimelinePage,
  appendPage,
  newestRowId,
  parseSearchHash,
  timelineStart,
  timelineUrl,
} from "@/lib/search";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { revealOnPhone } from "./page-parts";
import { SessionSearch, fetchJson } from "./session-search";
import { clock } from "./overview";
import { VerdictBadge } from "./verdict";

/** The session on show: picked from the list, or opened from a search result or a link at one of its events. */
type Picked = { id: string; agent: string; start: TimelineCursor | null; hitId: string | null };

const AGENT_COLOUR: Record<string, string> = { "claude-code": "#d97757", codex: "#3a3f4b", "gemini-cli": "#2563eb" };

function sessionFromHash(hash: string): string | null {
  const mark = hash.indexOf("?");
  return mark === -1 ? null : new URLSearchParams(hash.slice(mark + 1)).get("session");
}

export default function Sessions({
  snapshot,
  now,
  apiOrigin,
  projectId,
  onCopy,
}: {
  snapshot: DashboardSnapshot;
  now: number;
  apiOrigin: string;
  projectId: string | null;
  onCopy: (text: string, label: string) => void;
}) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const detail = useRef<HTMLElement>(null);
  const focusDetail = useRef(false);
  const sessions = snapshot.sessions;
  const listedRef = useRef(sessions);
  listedRef.current = sessions;
  const listed = sessions.find((session) => session.id === picked?.id);
  const shown =
    picked ?? (sessions[0] ? { id: sessions[0].id, agent: sessions[0].agent, start: null, hitId: null } : null);

  // A search in the address opens the search panel; `#sessions?session=<id>` (the Overview's "Open session") picks one.
  useEffect(() => {
    const sync = () => {
      if (parseSearchHash(window.location.hash)) setSearchOpen(true);
      const id = sessionFromHash(window.location.hash);
      const session = id ? listedRef.current.find((item) => item.id === id) : undefined;
      if (id) setPicked({ id, agent: session?.agent ?? "", start: null, hitId: null });
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  // One pass over the events per snapshot, not one per listed session on every clock tick.
  const summaries = useMemo(() => sessionSummaries(snapshot.events), [snapshot.events]);
  const pick = useCallback((session: DashboardSession) => {
    setPicked({ id: session.id, agent: session.agent, start: null, hitId: null });
    revealOnPhone(detail.current);
  }, []);

  // After a search result opens a session, bring its detail and heading to the user once it has rendered.
  useEffect(() => {
    if (!focusDetail.current) return;
    focusDetail.current = false;
    detail.current?.scrollIntoView({ block: "start" });
    detail.current?.querySelector<HTMLElement>("#pd-session-title")?.focus({ preventScroll: true });
  }, [picked]);

  const waitingIds = new Set(sessions.filter((s) => (summaries.get(s.id)?.waiting ?? 0) > 0).map((s) => s.id));
  const groups: [string, DashboardSession[]][] = [
    ["Needs you", sessions.filter((s) => waitingIds.has(s.id))],
    ["Sessions", sessions.filter((s) => !waitingIds.has(s.id))],
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-12 flex-wrap items-center gap-3 border-b bg-sidebar px-5 py-2">
        <h1 data-testid="page-title" className="text-[15px] font-semibold">
          Sessions
        </h1>
        <span className="text-muted-foreground">
          {sessions.length} session{sessions.length === 1 ? "" : "s"}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          aria-expanded={searchOpen}
          data-testid="search-toggle"
          aria-controls="pd-search"
          onClick={() => setSearchOpen(!searchOpen)}
        >
          {searchOpen ? <X aria-hidden="true" /> : <Search aria-hidden="true" />}
          {searchOpen ? "Close search" : "Search all events"}
        </Button>
      </header>

      {sessions.length === 0 ? (
        <p className="m-5 rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
          No sessions yet. Connect an agent from the Project page, then start it in this project.
        </p>
      ) : (
        <>
          {searchOpen && (
            <div id="pd-search" className="legacy-page max-h-[45vh] shrink-0 overflow-y-auto border-b px-5 py-4">
              <SessionSearch
                apiOrigin={apiOrigin}
                projectId={projectId}
                liveEvents={snapshot.events}
                onOpen={(event: PublicEvent) => {
                  focusDetail.current = true;
                  setPicked({ id: event.sessionId, agent: event.agent, start: timelineStart(event), hitId: event.id });
                }}
              />
            </div>
          )}
          <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)]">
            <nav
              className="border-b bg-sidebar md:overflow-y-auto md:border-r md:border-b-0"
              aria-label="Agent sessions"
            >
              <ul data-testid="session-list">
                {groups.map(([title, list]) =>
                  list.length === 0 ? null : (
                    <li key={title}>
                      <h2 className="flex justify-between px-3.5 pt-3 pb-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-faint uppercase">
                        {title}
                        <span>{list.length}</span>
                      </h2>
                      <ul>
                        {list.map((session) => (
                          <li key={session.id}>
                            <SessionPick
                              session={session}
                              waiting={summaries.get(session.id)?.waiting ?? 0}
                              usageRecorded={snapshot.counts.usageRecorded}
                              now={now}
                              current={session.id === shown?.id}
                              onPick={pick}
                            />
                          </li>
                        ))}
                      </ul>
                    </li>
                  ),
                )}
              </ul>
            </nav>
            {shown && (
              <section
                ref={detail}
                className="flex min-h-0 min-w-0 flex-col"
                aria-labelledby="pd-session-title"
                data-testid="session-detail"
              >
                <SessionDetail
                  key={`${shown.id}:${JSON.stringify(shown.start)}`}
                  picked={shown}
                  session={listed ?? (picked ? undefined : sessions[0])}
                  usageRecorded={snapshot.counts.usageRecorded}
                  liveEvents={snapshot.events}
                  now={now}
                  apiOrigin={apiOrigin}
                  projectId={projectId}
                  onCopy={onCopy}
                  onFromStart={() => setPicked({ ...shown, start: null })}
                />
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Avatar({ agent, className }: { agent: string; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-bold text-white uppercase",
        className,
      )}
      style={{ background: AGENT_COLOUR[agent] ?? "var(--primary)" }}
      aria-hidden="true"
    >
      {agentLabel(agent).slice(0, 1)}
    </span>
  );
}

function Tag({ tone, children }: { tone: "ask" | "block" | "files" | "plain"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 text-[10.5px] font-semibold",
        tone === "ask" && "bg-verdict-ask-soft text-verdict-ask",
        tone === "block" && "bg-verdict-block-soft text-verdict-block",
        tone === "files" && "bg-primary/20 text-[#c4bbff]",
        tone === "plain" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

const SessionPick = memo(function SessionPick({
  session,
  waiting,
  usageRecorded,
  now,
  current,
  onPick,
}: {
  session: DashboardSession;
  waiting: number;
  usageRecorded: boolean;
  now: number;
  current: boolean;
  onPick: (session: DashboardSession) => void;
}) {
  const cost = costView(session, usageRecorded);
  const when = session.status === "active" ? "working now" : `${relativeTime(session.lastActivity, now).toLowerCase()}`;
  return (
    <button
      type="button"
      data-testid="session-item"
      aria-current={current ? "true" : undefined}
      onClick={() => onPick(session)}
      className={cn(
        "flex w-full gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-accent/50",
        current && "bg-accent shadow-[inset_2px_0_0_var(--primary)]",
      )}
    >
      <Avatar agent={session.agent} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5 font-medium">
          {agentLabel(session.agent)}
          {session.status === "active" && <span className="size-1.5 rounded-full bg-verdict-ok" aria-hidden="true" />}
        </span>
        <span className="text-[11.5px] text-muted-foreground">
          {session.toolCalls} call{session.toolCalls === 1 ? "" : "s"} · {when}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-1">
          {waiting > 0 && <Tag tone="ask">✋ {waiting} waiting</Tag>}
          {session.blockedCalls > 0 && <Tag tone="block">{session.blockedCalls} blocked</Tag>}
          {cost.kind === "recorded" && <Tag tone="plain">{cost.costText}</Tag>}
        </span>
      </span>
    </button>
  );
});

type Loaded =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "done"; events: PublicEvent[]; next: TimelineCursor | null; loadingMore: boolean };

type Tab = "all" | "changes" | "commands" | "blocked" | "asked";

function SessionDetail({
  picked,
  session,
  usageRecorded,
  liveEvents,
  now,
  apiOrigin,
  projectId,
  onCopy,
  onFromStart,
}: {
  picked: Picked;
  /** Undefined when the session is older than the ones the snapshot lists. */
  session: DashboardSession | undefined;
  usageRecorded: boolean;
  liveEvents: DashboardEvent[];
  now: number;
  apiOrigin: string;
  projectId: string | null;
  onCopy: (text: string, label: string) => void;
  onFromStart: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [file, setFile] = useState<string | null>(null);
  const [stepId, setStepId] = useState<string | null>(picked.hitId);
  const [tab, setTab] = useState<Tab>("all");
  const busy = useRef(false);

  const load = useCallback(
    (cursor: TimelineCursor | null | undefined) =>
      fetchJson<TimelinePage>(apiOrigin + timelineUrl(projectId, picked.id, cursor ?? undefined)),
    [apiOrigin, projectId, picked.id],
  );

  useEffect(() => {
    let current = true;
    busy.current = true;
    void load(picked.start).then((answer) => {
      busy.current = false;
      if (!current) return;
      setLoaded(
        answer.ok
          ? { state: "done", events: answer.body.events, next: answer.body.nextAfter, loadingMore: false }
          : { state: "failed", message: answer.message },
      );
    });
    return () => {
      current = false;
    };
  }, [load, picked.start]);

  async function more(cursor: TimelineCursor, shown: PublicEvent[]) {
    busy.current = true;
    const answer = await load(cursor);
    busy.current = false;
    if (!answer.ok) {
      setLoaded({ state: "failed", message: answer.message });
      return;
    }
    const page = appendPage(shown, { events: answer.body.events, next: answer.body.nextAfter });
    setLoaded({ state: "done", events: page.events, next: answer.body.nextAfter, loadingMore: false });
  }

  // A working session keeps growing: once its last page is on screen, newer live rows are fetched and added.
  const liveNewest = newestRowId(liveEvents.filter((event) => event.sessionId === picked.id));
  useEffect(() => {
    if (loaded.state !== "done" || loaded.next !== null || busy.current) return;
    if (liveNewest <= newestRowId(loaded.events)) return;
    const last = loaded.events[loaded.events.length - 1];
    void more(last ? { sequenceNum: last.sequenceNum, rowId: last.rowId } : { after: 0 }, loaded.events);
  }, [liveNewest, loaded]);

  const events = useMemo(() => (loaded.state === "done" ? loaded.events : []), [loaded]);
  const changes = useMemo(() => fileChanges(events), [events]);
  const files = useMemo(() => filesChanged(changes), [changes]);
  const blocked = useMemo(() => blockedFiles(events), [events]);
  const stats = useMemo(() => sessionStats(events), [events]);
  const waiting = useMemo(
    () => events.filter((event) => eventStatus(event) === "Needs approval" && !ranAfterwards(event, events)),
    [events],
  );
  const shownFile = file ?? files[0]?.path ?? null;
  const step = events.find((event) => event.id === stepId) ?? null;
  const added = files.reduce((sum, f) => sum + f.added, 0);
  const removed = files.reduce((sum, f) => sum + f.removed, 0);
  const cost = session ? costView(session, usageRecorded) : null;
  const startedMidway = picked.start !== null && "after" in picked.start && picked.start.after > 0;

  function select(event: DashboardEvent) {
    setStepId(event.id);
    const change = changes.find((item) => item.event.id === event.id);
    if (change) setFile(change.path);
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="border-b px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Avatar agent={session?.agent ?? picked.agent} className="size-7" />
            <h2 id="pd-session-title" tabIndex={-1} className="text-[15px] font-semibold">
              {agentLabel(session?.agent ?? picked.agent)}
            </h2>
            <code data-testid="session-id" className="font-mono text-xs text-muted-foreground">
              {picked.id}
            </code>
            {waiting.length > 0 && <Tag tone="ask">✋ waiting on you</Tag>}
            <div className="ml-auto flex gap-1.5">
              {startedMidway && (
                <Button variant="outline" size="sm" onClick={onFromStart}>
                  Show from the start
                </Button>
              )}
              {changes.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => onCopy(patchText(changes), "Patch")}>
                  <ClipboardCopy aria-hidden="true" />
                  Copy patch
                </Button>
              )}
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
            <Chip>
              <b className="text-foreground">{stats.calls}</b> calls
            </Chip>
            <Chip>
              <b className="text-foreground">{stats.commands}</b> commands
            </Chip>
            <Chip className={stats.blocked ? "text-verdict-block" : undefined}>
              <b>{stats.blocked}</b> blocked
            </Chip>
            <Chip>
              <b className="text-foreground">{files.length}</b> file{files.length === 1 ? "" : "s"} ·{" "}
              <b className="text-diff-add-fg">+{added}</b> <b className="text-diff-del-fg">−{removed}</b>
            </Chip>
            {cost && (
              <Chip>
                {cost.kind === "recorded" ? (
                  <>
                    <b className="text-foreground">{cost.costText}</b> · {cost.listText.split(" · ")[1]}
                    {cost.estimated && (
                      <span className="underline decoration-dotted" title={ESTIMATED_SESSION}>
                        {" "}
                        estimated<span className="sr-only">: {ESTIMATED_SESSION}</span>
                      </span>
                    )}
                  </>
                ) : (
                  cost.text
                )}
              </Chip>
            )}
            {session && (
              <Chip>
                {new Date(session.startedAt).toLocaleString()} → {relativeTime(session.lastActivity, now).toLowerCase()}
              </Chip>
            )}
          </div>
        </div>

        {(files.length > 0 || blocked.length > 0) && (
          <div
            className="flex flex-wrap items-center gap-1.5 border-b bg-sidebar px-4 py-2"
            aria-label="Modified files"
            data-testid="modified-files"
          >
            <span className="mr-1 text-[10.5px] tracking-[0.07em] text-faint uppercase">Modified files</span>
            {files.map((item) => (
              <button
                key={item.path}
                type="button"
                aria-pressed={item.path === shownFile}
                onClick={() => setFile(item.path)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs",
                  item.path === shownFile && "border-primary bg-primary/15",
                )}
              >
                <span
                  className={cn("text-[11px] font-bold", item.kind === "write" ? "text-diff-add-fg" : "text-[#e2c08d]")}
                  title={item.kind === "write" ? "Written in full" : "Edited"}
                >
                  {item.kind === "write" ? "W" : "M"}
                </span>
                <span className="font-mono">{item.path}</span>
                <span className="text-[11px]">
                  <span className="text-diff-add-fg">+{item.added}</span>
                  {item.removed > 0 && <span className="text-diff-del-fg"> −{item.removed}</span>}
                </span>
              </button>
            ))}
            {blocked.map((item) => (
              <span
                key={item.path}
                className="flex items-center gap-1.5 rounded-md border border-dashed bg-card px-2 py-1 text-xs"
              >
                <ShieldBan className="size-3 text-verdict-block" aria-hidden="true" />
                <span className="font-mono text-verdict-block">{item.path}</span>
                <span className="text-[11px] text-muted-foreground">
                  {item.tool.toLowerCase()} blocked ×{item.count}
                </span>
              </span>
            ))}
          </div>
        )}

        <div className="min-h-[200px] flex-1 overflow-auto">
          {loaded.state === "loading" && <p className="p-6 text-sm text-muted-foreground">Loading…</p>}
          {loaded.state === "failed" && <p className="p-6 text-sm text-verdict-block">{loaded.message}</p>}
          {loaded.state === "done" &&
            (shownFile ? (
              <Diff
                path={shownFile}
                changes={changes.filter((item) => item.path === shownFile)}
                selectedId={stepId}
                onSelect={select}
              />
            ) : (
              <div className="flex flex-col items-center gap-2 p-10 text-center">
                <FileCode2 className="size-6 text-faint" aria-hidden="true" />
                <p className="text-sm font-medium">No file changes recorded in this session</p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Changes made with the agent&apos;s edit and write tools show here as diffs. Files changed by a shell
                  command show only as that command in the steps below.
                </p>
              </div>
            ))}
        </div>

        <Steps
          events={events}
          changes={changes}
          tab={tab}
          onTab={setTab}
          hitId={picked.hitId}
          selectedId={stepId}
          onSelect={select}
          more={
            loaded.state === "done" && loaded.next !== null ? (
              <Button
                variant="outline"
                size="sm"
                disabled={loaded.loadingMore}
                onClick={() => {
                  if (loaded.next === null) return;
                  setLoaded({ ...loaded, loadingMore: true });
                  void more(loaded.next, loaded.events);
                }}
              >
                Load more
              </Button>
            ) : null
          }
        />
      </div>

      <Inspector step={step} events={events} waiting={waiting} onSelect={select} />
    </div>
  );
}

function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("rounded-md border bg-card px-2 py-0.5", className)}>{children}</span>;
}

function Diff({
  path,
  changes,
  selectedId,
  onSelect,
}: {
  path: string;
  changes: FileChange[];
  selectedId: string | null;
  onSelect: (event: DashboardEvent) => void;
}) {
  return (
    <div data-testid="diff">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-background px-4 py-1.5 text-xs text-muted-foreground">
        {changes[0]?.kind === "write" ? (
          <FilePlus2 className="size-3.5" aria-hidden="true" />
        ) : (
          <FileCode2 className="size-3.5" aria-hidden="true" />
        )}
        <span className="font-mono text-foreground">{path}</span>
        <span>
          {changes.length} change{changes.length === 1 ? "" : "s"}, oldest first
        </span>
      </div>
      {changes.map((item, i) => {
        const status = eventStatus(item.event);
        const selected = item.event.id === selectedId;
        return (
          <div key={`${item.event.id}-${i}`} className="font-mono text-[12.5px] leading-[1.7]">
            <button
              type="button"
              onClick={() => onSelect(item.event)}
              aria-pressed={selected}
              className={cn(
                "flex w-full items-center gap-2 bg-[#152035] px-4 py-0.5 text-left font-sans text-[11.5px] text-muted-foreground hover:text-foreground",
                selected && "text-foreground shadow-[inset_2px_0_0_var(--primary)]",
              )}
            >
              <span className="font-mono">@@</span>
              {item.event.toolName} · {clock(item.event.timestamp)}
              <span className="text-diff-add-fg">+{item.added}</span>
              <span className="text-diff-del-fg">−{item.removed}</span>
              <VerdictBadge status={status} className="ml-auto" />
            </button>
            <pre className="overflow-x-auto">
              {item.lines.map((line, n) => (
                <div
                  key={n}
                  className={cn(
                    "grid grid-cols-[24px_minmax(0,1fr)] px-4 whitespace-pre",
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
                    <span className="sr-only">
                      {line.type === "add" ? "added: " : line.type === "del" ? "removed: " : ""}
                    </span>
                    {line.text || " "}
                  </span>
                </div>
              ))}
            </pre>
            {status === "Guidance" && item.event.reason && (
              <p className="mx-4 my-1.5 rounded-md border border-verdict-guide/40 bg-verdict-guide-soft px-3 py-2 font-sans text-xs">
                <b>Guidance{item.event.ruleId ? ` · ${item.event.ruleId}` : ""}:</b> {item.event.reason}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Steps({
  events,
  changes,
  tab,
  onTab,
  hitId,
  selectedId,
  onSelect,
  more,
}: {
  events: PublicEvent[];
  changes: FileChange[];
  tab: Tab;
  onTab: (tab: Tab) => void;
  hitId: string | null;
  selectedId: string | null;
  onSelect: (event: DashboardEvent) => void;
  more: React.ReactNode;
}) {
  const changed = new Set(changes.map((item) => item.event.id));
  const calls = events.filter((event) => event.hookEventName === "PreToolUse");
  const lists: Record<Tab, PublicEvent[]> = {
    all: events,
    changes: events.filter((event) => changed.has(event.id)),
    commands: calls.filter(isCommand),
    blocked: calls.filter((event) => eventStatus(event) === "Blocked"),
    asked: calls.filter((event) => eventStatus(event) === "Needs approval"),
  };
  const labels: [Tab, string][] = [
    ["all", "All steps"],
    ["changes", "File changes"],
    ["commands", "Commands"],
    ["blocked", "Blocked"],
    ["asked", "Asked you"],
  ];
  const list = lists[tab];
  return (
    <div className="flex h-[260px] shrink-0 flex-col border-t bg-sidebar">
      <div
        className="flex gap-4 overflow-x-auto border-b px-4 text-[11px] tracking-[0.06em] uppercase"
        role="group"
        aria-label="Steps to show"
      >
        {labels.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => onTab(id)}
            className={cn(
              "h-9 shrink-0 whitespace-nowrap text-faint hover:text-foreground md:h-8",
              tab === id && "text-foreground shadow-[inset_0_-1px_0_var(--foreground)]",
            )}
          >
            {label} {lists[id].length}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.length === 0 ? (
          <p className="p-4 text-xs text-muted-foreground">None in the steps loaded so far.</p>
        ) : (
          <ol data-testid="timeline" aria-label="Session steps">
            {list.map((event) => {
              const chip = timelineChip(event);
              const hit = event.id === hitId;
              const blob = blobNote(event);
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    data-testid="timeline-row"
                    aria-current={hit ? "true" : undefined}
                    aria-pressed={event.id === selectedId}
                    onClick={() => onSelect(event)}
                    className={cn(
                      "grid w-full grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-x-2.5 px-4 py-1 text-left font-mono text-xs hover:bg-accent/50 md:grid-cols-[62px_64px_122px_minmax(0,1fr)_minmax(0,170px)]",
                      event.id === selectedId && "bg-accent",
                      hit && "shadow-[inset_2px_0_0_var(--verdict-ask)]",
                    )}
                  >
                    <time className="text-faint" dateTime={new Date(event.timestamp).toISOString()}>
                      {clock(event.timestamp)}
                    </time>
                    <span className="truncate font-sans">{event.toolName ?? event.hookEventName}</span>
                    <span className="font-sans">
                      {chip.tone === "status" ? (
                        <VerdictBadge status={chip.label} />
                      ) : (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-sans text-[10.5px] text-muted-foreground">
                          {chip.label}
                        </span>
                      )}
                    </span>
                    <span className="col-span-3 truncate md:col-span-1">
                      {event.toolName ? eventTarget(event) : ""}
                      {blob && <span className="font-sans text-faint"> · {blob}</span>}
                    </span>
                    <span className="hidden truncate text-faint md:block">{event.ruleId ?? ""}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {more && <div className="p-3">{more}</div>}
      </div>
    </div>
  );
}

const WHY_TONE: Record<string, string> = {
  blocked: "border-verdict-block bg-verdict-block-soft",
  review: "border-verdict-ask bg-verdict-ask-soft",
  guidance: "border-verdict-guide bg-verdict-guide-soft",
  allowed: "border-verdict-ok bg-verdict-ok-soft/60",
};

function Inspector({
  step,
  events,
  waiting,
  onSelect,
}: {
  step: DashboardEvent | null;
  events: DashboardEvent[];
  waiting: DashboardEvent[];
  onSelect: (event: DashboardEvent) => void;
}) {
  const status = step ? eventStatus(step) : "";
  const result = step && step.hookEventName === "PreToolUse" ? outputFor(step, events) : undefined;
  const output = step?.hookEventName === "PostToolUse" ? step.toolOutput : result?.toolOutput;
  const blob = step && "sequenceNum" in step ? blobNote(step as PublicEvent) : null;
  return (
    <aside
      className="flex min-h-0 flex-col border-t bg-sidebar xl:overflow-y-auto xl:border-t-0 xl:border-l"
      aria-label="Selected step"
    >
      {waiting.length > 0 && (
        <div className="border-b p-4">
          <h3 className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-verdict-ask uppercase">
            <Hand className="size-3" aria-hidden="true" />
            Waiting on you · {waiting.length}
          </h3>
          {waiting.map((event) => (
            <button
              key={event.id}
              type="button"
              onClick={() => onSelect(event)}
              className="mt-2 block w-full rounded-md border border-verdict-ask/40 bg-verdict-ask-soft/60 px-2.5 py-1.5 text-left font-mono text-xs"
            >
              {eventTarget(event) || event.toolName}
            </button>
          ))}
          <p className="mt-1.5 text-xs text-muted-foreground">Answer it in the agent that asked.</p>
        </div>
      )}
      {!step ? (
        <p className="p-4 text-xs text-muted-foreground">
          Pick a step or a change to see what the agent sent, what came back and why it was allowed or stopped.
        </p>
      ) : (
        <>
          <div className="border-b p-4">
            <span className="text-[10.5px] tracking-[0.08em] text-faint uppercase">Selected step</span>
            <div className="mt-1 flex items-start gap-2">
              <span className="min-w-0 font-semibold break-all">
                {step.toolName ?? step.hookEventName}{" "}
                <span className="font-mono text-xs font-normal">{step.toolName ? eventTarget(step) : ""}</span>
              </span>
              {timelineChip(step).tone === "status" && <VerdictBadge status={status} className="ml-auto" />}
            </div>
            <dl className="mt-3 grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Time</dt>
              <dd>
                {new Date(step.timestamp).toLocaleString()}
                {step.latencyMs !== undefined && ` · took ${Math.round(step.latencyMs)} ms`}
              </dd>
              <dt className="text-muted-foreground">Agent</dt>
              <dd>{agentLabel(step.agent)}</dd>
              <dt className="text-muted-foreground">Hook</dt>
              <dd>{step.hookEventName}</dd>
              <dt className="text-muted-foreground">Rule</dt>
              <dd className="font-mono">{step.ruleId ?? "none matched"}</dd>
            </dl>
          </div>
          {step.hookEventName === "PreToolUse" && (
            <div className="border-b p-4">
              <p
                className={cn(
                  "rounded-r-md border-l-[3px] px-3 py-2 text-xs leading-relaxed",
                  WHY_TONE[statusTone(status)],
                )}
              >
                {step.reason ||
                  (step.ruleId
                    ? `Matched rule ${step.ruleId}.`
                    : "No rule matched, so the call went ahead and was recorded.")}
              </p>
            </div>
          )}
          <Block label="Input" value={step.toolInput} empty="No input recorded." />
          <Block
            label="Output"
            value={output}
            empty={
              blob ??
              (step.hookEventName === "PreToolUse" && eventStatus(step) === "Blocked"
                ? "None: the call was blocked, so it never ran."
                : "No output recorded for this call yet.")
            }
          />
        </>
      )}
    </aside>
  );
}

function Block({ label, value, empty }: { label: string; value: unknown; empty: string }) {
  const testId = `step-${label.toLowerCase()}`;
  const text =
    value === undefined || value === null ? null : typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return (
    <div className="border-b p-4" data-testid={testId}>
      <h3 className="mb-1.5 text-[10.5px] tracking-[0.08em] text-faint uppercase">{label}</h3>
      {text === null ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <pre className="max-h-80 overflow-auto rounded-md border bg-background p-2.5 font-mono text-[11.5px] leading-relaxed break-words whitespace-pre-wrap">
          {text}
        </pre>
      )}
    </div>
  );
}
