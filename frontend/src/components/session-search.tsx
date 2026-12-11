"use client";

import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type DashboardEvent, type PublicEvent, agentLabel } from "@/lib/events";
import {
  EMPTY_SEARCH,
  SEARCH_AGENTS,
  SEARCH_VERDICTS,
  type SearchState,
  appendPage,
  isEmptySearch,
  isStale,
  newestRowId,
  parseSearchHash,
  searchError,
  searchHash,
  searchUrl,
} from "@/lib/search";
import { cn } from "@/lib/utils";
import { EmptyNote } from "./page-parts";
import { Timeline } from "./timeline";
import { Button } from "./ui/button";

type Results =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "done"; events: PublicEvent[]; next: number | null; loadingMore: boolean };

/** Reads a JSON answer; a failed one gives the server's error text, or a fixed one when there is none. */
export async function fetchJson<T>(url: string): Promise<{ ok: true; body: T } | { ok: false; message: string }> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as (T & { error?: unknown }) | null;
    if (response.ok && body) return { ok: true, body };
    const message = typeof body?.error === "string" ? body.error : `The backend answered ${response.status}.`;
    return { ok: false, message };
  } catch {
    return { ok: false, message: "The backend could not be reached." };
  }
}

/**
 * "Search all events" on the Sessions page. The search lives in the address hash (`#sessions?q=…`), so a reload
 * or a copied link opens the same results. Live events do not re-run it; a note offers a refresh instead.
 */
export function SessionSearch({
  apiOrigin,
  projectId,
  liveEvents,
  onOpen,
}: {
  apiOrigin: string;
  projectId: string | null;
  liveEvents: DashboardEvent[];
  onOpen: (event: PublicEvent) => void;
}) {
  const [applied, setApplied] = useState<SearchState | null>(null);
  const [draft, setDraft] = useState<SearchState>(EMPTY_SEARCH);
  const [formError, setFormError] = useState<string | null>(null);
  const [results, setResults] = useState<Results>({ state: "idle" });
  const [seenNewest, setSeenNewest] = useState<number | null>(null);
  const live = useRef(liveEvents);
  live.current = liveEvents;
  const run = useRef(0);

  useEffect(() => {
    const sync = () => {
      const fromHash = parseSearchHash(window.location.hash);
      setApplied(fromHash);
      setDraft(fromHash ?? EMPTY_SEARCH);
      setFormError(null);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const search = useCallback(
    async (state: SearchState) => {
      const id = ++run.current;
      setResults({ state: "loading" });
      setSeenNewest(newestRowId(live.current));
      const answer = await fetchJson<{ events: PublicEvent[]; nextBefore: number | null }>(
        apiOrigin + searchUrl(projectId, state),
      );
      if (id !== run.current) return;
      setResults(
        answer.ok
          ? { state: "done", events: answer.body.events, next: answer.body.nextBefore, loadingMore: false }
          : { state: "failed", message: answer.message },
      );
    },
    [apiOrigin, projectId],
  );

  useEffect(() => {
    if (applied) void search(applied);
    else setResults({ state: "idle" });
  }, [applied, search]);

  async function loadMore() {
    if (!applied || results.state !== "done" || results.next === null) return;
    const id = run.current;
    setResults({ ...results, loadingMore: true });
    const answer = await fetchJson<{ events: PublicEvent[]; nextBefore: number | null }>(
      apiOrigin + searchUrl(projectId, applied, results.next),
    );
    if (id !== run.current) return;
    if (!answer.ok) {
      setResults({ state: "failed", message: answer.message });
      return;
    }
    const page = appendPage(results.events, { events: answer.body.events, next: answer.body.nextBefore });
    setResults({ state: "done", events: page.events, next: answer.body.nextBefore, loadingMore: false });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = searchError(draft);
    setFormError(error);
    if (error) return;
    const hash = isEmptySearch(draft) ? "#sessions" : searchHash(draft);
    // The same hash fires no hashchange, so a repeated search runs here.
    if (hash === window.location.hash) {
      if (applied) void search(applied);
    } else window.location.hash = hash;
  }

  const set = (field: keyof SearchState) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [field]: event.target.value }));
  const tools = [...new Set([...liveEvents.map((event) => event.toolName ?? ""), draft.tool])].filter(Boolean).sort();
  const stale = results.state === "done" && isStale(seenNewest, liveEvents);

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-3" role="search" onSubmit={submit} noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="search-q" className="text-xs font-semibold text-muted-foreground">
            Search all events
          </label>
          <div className="flex gap-2">
            <input
              id="search-q"
              data-testid="search-input"
              className={cn(FIELD, "min-w-0 flex-1 font-mono")}
              type="search"
              value={draft.q}
              placeholder="Commands, files, outputs, rules"
              maxLength={200}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={formError === "Type at least 2 characters." ? "true" : undefined}
              aria-describedby={formError ? "search-error" : undefined}
              onChange={set("q")}
            />
            <Button type="submit" data-testid="search-submit">
              Search
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Filter id="search-agent" label="Agent" value={draft.agent} onChange={set("agent")}>
            {SEARCH_AGENTS.map((agent) => (
              <option key={agent} value={agent}>
                {agentLabel(agent)}
              </option>
            ))}
          </Filter>
          <Filter id="search-verdict" label="Verdict" value={draft.verdict} onChange={set("verdict")}>
            {SEARCH_VERDICTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Filter>
          <Filter id="search-tool" label="Tool" value={draft.tool} onChange={set("tool")}>
            {tools.map((tool) => (
              <option key={tool} value={tool}>
                {tool}
              </option>
            ))}
          </Filter>
          <div className="flex flex-col gap-1">
            <label htmlFor="search-from" className="text-xs text-muted-foreground">
              From
            </label>
            <input id="search-from" className={FIELD} type="date" value={draft.from} onChange={set("from")} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="search-to" className="text-xs text-muted-foreground">
              To
            </label>
            <input id="search-to" className={FIELD} type="date" value={draft.to} onChange={set("to")} />
          </div>
        </div>
        {formError && (
          <p id="search-error" className="text-xs font-medium text-verdict-block" role="alert">
            {formError}
          </p>
        )}
      </form>
      {results.state !== "idle" && (
        <div className="flex flex-col gap-2 rounded-lg border bg-card px-3.5 py-3" data-testid="search-results">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xs font-semibold text-muted-foreground">Search results</h2>
            <span className="text-xs text-faint">newest first</span>
          </div>
          <div aria-live="polite">
            {stale && applied && (
              <p className="flex items-center gap-3 rounded-md border border-verdict-guide/40 bg-verdict-guide-soft px-3 py-2 text-xs">
                <span>New events since this search.</span>
                <Button variant="outline" size="sm" className="ml-auto" onClick={() => void search(applied)}>
                  Refresh
                </Button>
              </p>
            )}
            {results.state === "loading" && <EmptyNote>Searching…</EmptyNote>}
            {results.state === "failed" && (
              <p className="py-6 text-center text-[13px] text-verdict-block">Search failed: {results.message}</p>
            )}
          </div>
          {results.state === "done" && (
            <>
              <Timeline
                events={results.events}
                showAgent
                showDate
                label="Search results"
                emptyText="No events match this search."
                onPick={(event) => onOpen(event as PublicEvent)}
              />
              {results.next !== null && (
                <Button
                  variant="outline"
                  className="self-center"
                  disabled={results.loadingMore}
                  onClick={() => void loadMore()}
                >
                  Load more
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

const FIELD =
  "h-9 rounded-md border bg-card px-2.5 text-[13px] text-foreground outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring md:h-8";

function Filter({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (event: { target: { value: string } }) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select id={id} className={FIELD} value={value} onChange={onChange}>
        <option value="">Any</option>
        {children}
      </select>
    </div>
  );
}
