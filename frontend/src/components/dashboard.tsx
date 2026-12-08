"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clock3,
  FolderCog,
  LayoutDashboard,
  type LucideIcon,
  Menu,
  Moon,
  ShieldCheck,
  SquareTerminal,
  Sun,
  X,
} from "lucide-react";
import { THEME_KEY, type Theme, otherTheme, storedTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import {
  type DashboardSnapshot,
  type Page,
  type ProjectSummary,
  approvalRequests,
  auditReadProblem,
  isForProject,
  pageFromHash,
  projectFromSearch,
  projectName,
  projectQuery,
} from "../lib/events";
import { createRefreshQueue } from "../lib/refresh-queue";
import Overview from "./overview";
import Project, { type Health } from "./project";
import Rules from "./rules";
import Sessions from "./sessions";
import Waiting from "./waiting";

const EMPTY: DashboardSnapshot = {
  events: [],
  sessions: [],
  counts: {
    toolCalls: 0,
    blockedCalls: 0,
    reviewCalls: 0,
    activeSessions: 0,
    totalEvents: 0,
    usage: null,
    usageRecorded: true,
  },
  approvals: { windowMs: 0, events: [] },
};
const API_ORIGIN =
  process.env.NEXT_PUBLIC_BACKEND_API_ORIGIN ||
  (process.env.NODE_ENV === "development" ? "http://127.0.0.1:45820" : "");
const NAV_GROUPS = ["Monitor", "Govern", "Setup"] as const;
const NAV: { id: Page; label: string; group: (typeof NAV_GROUPS)[number] }[] = [
  { id: "overview", label: "Overview", group: "Monitor" },
  { id: "waiting", label: "Waiting on you", group: "Monitor" },
  { id: "sessions", label: "Sessions", group: "Monitor" },
  { id: "rules", label: "Rules", group: "Govern" },
  { id: "project", label: "Project", group: "Setup" },
];

const ICONS: Record<Page, LucideIcon> = {
  overview: LayoutDashboard,
  waiting: Clock3,
  sessions: SquareTerminal,
  rules: ShieldCheck,
  project: FolderCog,
};

export default function Dashboard() {
  const [page, setPage] = useState<Page>("overview");
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [readProblem, setReadProblem] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [connected, setConnected] = useState(false);
  const [backendReachable, setBackendReachable] = useState(false);
  const [checked, setChecked] = useState(false);
  const [toast, setToast] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>("dark");
  const [now, setNow] = useState(() => Date.now());
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const pickedRef = useRef<string | null>(null);
  const shownRef = useRef<string | null>(null);
  const showProjectRef = useRef<(id: string | null) => void>(() => {});
  const shownId = pickedId ?? projects[0]?.id ?? null;
  shownRef.current = shownId;

  // The page is exported static, so the saved theme is read after the first paint; dark is the default either way.
  useEffect(() => {
    setTheme(storedTheme(window.localStorage.getItem(THEME_KEY)));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  function switchTheme() {
    const next = otherTheme(theme);
    setTheme(next);
    window.localStorage.setItem(THEME_KEY, next);
  }

  // The page lives in the address hash, so reload and Back keep the developer where they were.
  useEffect(() => {
    const sync = () => {
      setPage(pageFromHash(window.location.hash));
      setMobileOpen(false);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout>;
    let disposed = false;
    // The backend sends one frame per new audit row, so a burst coalesces into one fetch in flight and one after it.
    const snapshotQueue = createRefreshQueue({
      fetch: async (): Promise<
        { missing: true } | { missing: false; state: DashboardSnapshot | null; problem: string | null }
      > => {
        const picked = pickedRef.current;
        const response = await fetch(`${API_ORIGIN}/api/dashboard/state${projectQuery(picked)}`, { cache: "no-store" });
        if (response.status === 404 && picked) return { missing: true };
        // The log exists but cannot be read: say why rather than show empty lists that look like nothing needs you.
        const problem = response.status === 503 ? auditReadProblem(503, await response.json().catch(() => null)) : null;
        if (!response.ok && problem === null) throw new Error("Dashboard API unavailable");
        const state = problem === null ? ((await response.json()) as DashboardSnapshot) : null;
        return { missing: false, state, problem };
      },
      apply: (result) => {
        if (result.missing) {
          // A bookmark to a project this backend no longer watches opens the first one.
          window.history.replaceState(null, "", window.location.pathname + window.location.hash);
          showProject(null);
          return;
        }
        if (result.state) setSnapshot(result.state);
        setReadProblem(result.problem);
        setBackendReachable(true);
        setNow(Date.now());
      },
      onError: () => setBackendReachable(false),
      onSettled: () => setChecked(true),
    });
    // Health and the project list change rarely, so they load on start, on (re)connect, on a project switch and every 30 s.
    const metaQueue = createRefreshQueue({
      fetch: () =>
        Promise.all([
          fetch(`${API_ORIGIN}/api/health`, { cache: "no-store" })
            .then((r) => r.json() as Promise<Health>)
            .catch(() => null),
          fetch(`${API_ORIGIN}/api/projects`, { cache: "no-store" })
            .then((r) => (r.ok ? (r.json() as Promise<{ projects: ProjectSummary[] }>) : { projects: [] }))
            .catch(() => ({ projects: [] })),
        ]),
      apply: ([status, list]) => {
        setHealth(status);
        setProjects(list.projects);
      },
    });
    const showProject = (id: string | null) => {
      if (id === pickedRef.current) return;
      pickedRef.current = id;
      setPickedId(id);
      snapshotQueue.invalidate();
      metaQueue.trigger();
    };
    showProjectRef.current = showProject;
    // The picked project lives in ?project=, so reload and Back keep it, and reading it first makes the first fetch ask for it.
    pickedRef.current = projectFromSearch(window.location.search);
    setPickedId(pickedRef.current);
    const syncProject = () => showProject(projectFromSearch(window.location.search));
    window.addEventListener("popstate", syncProject);
    const metaTimer = setInterval(() => metaQueue.trigger(), 30_000);
    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host =
        process.env.NEXT_PUBLIC_BACKEND_WS_HOST ||
        (process.env.NODE_ENV === "development" ? "127.0.0.1:45820" : window.location.host);
      try {
        socket = new WebSocket(`${protocol}//${host}/ws/events`);
        socket.onopen = () => {
          if (!disposed) {
            setConnected(true);
            snapshotQueue.trigger();
            metaQueue.trigger();
          }
        };
        socket.onmessage = (message) => {
          try {
            const event = JSON.parse(message.data);
            if (
              ["agent_tool_executing", "agent_tool_completed", "agent_session_updated"].includes(event.type) &&
              isForProject(event, shownRef.current)
            )
              snapshotQueue.trigger();
          } catch {
            /* Ignore malformed telemetry frames. */
          }
        };
        socket.onclose = () => {
          if (!disposed) {
            setConnected(false);
            // A closed socket usually means the backend stopped; the failed fetch is what shows the offline banner.
            snapshotQueue.trigger();
            retry = setTimeout(connect, 2000);
          }
        };
        socket.onerror = () => socket?.close();
      } catch {
        if (!disposed) retry = setTimeout(connect, 2000);
      }
    };
    snapshotQueue.trigger();
    metaQueue.trigger();
    connect();
    return () => {
      disposed = true;
      snapshotQueue.dispose();
      metaQueue.dispose();
      clearTimeout(retry);
      clearInterval(metaTimer);
      window.removeEventListener("popstate", syncProject);
      socket?.close();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  function copy(text: string, label: string) {
    void navigator.clipboard
      .writeText(text)
      .then(() => setToast(`${label} copied.`))
      .catch(() => setToast("Clipboard access is unavailable."));
  }

  function pickProject(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("project", id);
    window.history.pushState(null, "", url);
    setSnapshot(EMPTY);
    setReadProblem(null);
    showProjectRef.current(id);
  }

  const open = approvalRequests(snapshot, now).open;

  return (
    <div className="pd flex min-h-screen flex-col md:flex-row">
      <nav
        className="flex shrink-0 flex-col border-b border-sidebar-border bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-[210px] md:border-r md:border-b-0"
        aria-label="Main"
        data-testid="sidebar"
      >
        <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
          <div
            className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-[#8b7cf6] to-[#4f8cff] text-xs font-bold text-white"
            aria-hidden="true"
          >
            P
          </div>
          <strong className="flex-1 text-[15px] font-bold text-foreground">Proctord</strong>
          <button
            type="button"
            className="grid size-11 place-items-center rounded-md text-muted-foreground hover:bg-sidebar-accent md:hidden"
            aria-expanded={mobileOpen}
            aria-controls="pd-menu"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            <span className="sr-only">{mobileOpen ? "Close menu" : "Open menu"}</span>
          </button>
        </div>
        <div id="pd-menu" className={cn("flex-1 flex-col gap-4 px-2.5 pb-3 md:flex", mobileOpen ? "flex" : "hidden")}>
          {projects.length <= 1 && (
            <span
              className="mx-0.5 flex items-center gap-2 truncate rounded-lg border bg-card px-2.5 py-1.5 text-[12.5px] text-foreground"
              title={snapshot.source?.projectPath}
            >
              <span className="size-1.5 shrink-0 rounded-full bg-verdict-ok" aria-hidden="true" />
              {projectName(snapshot.source?.projectPath) || "No project"}
            </span>
          )}
          {projects.length > 1 && (
            <div className="flex flex-col gap-1.5 px-1">
              <label htmlFor="pd-project" className="text-xs font-medium text-muted-foreground">
                Project
              </label>
              <select
                id="pd-project"
                data-testid="project-select"
                className="h-11 rounded-md border border-input bg-background px-2 text-sm md:h-9"
                value={shownId ?? ""}
                onChange={(event) => pickProject(event.target.value)}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.available ? project.name : `${project.name} (no audit log)`}
                  </option>
                ))}
              </select>
            </div>
          )}
          {NAV_GROUPS.map((group) => (
            <div className="flex flex-col gap-0.5" key={group}>
              <span className="px-2.5 pb-1 text-[10.5px] font-semibold tracking-[0.09em] text-faint uppercase">
                {group}
              </span>
              {NAV.filter((item) => item.group === group).map((item) => {
                const Icon = ICONS[item.id];
                const current = page === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    data-testid={`nav-${item.id}`}
                    aria-current={current ? "page" : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex h-11 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors md:h-8",
                      current
                        ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_2px_0_0_var(--primary)]"
                        : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
                    )}
                  >
                    <Icon className={cn("size-4", current && "text-primary")} aria-hidden="true" />
                    {item.label}
                    {item.id === "sessions" && snapshot.sessions.length > 0 && (
                      <span className="ml-auto rounded-[5px] bg-primary/20 px-1.5 text-[11px] font-semibold text-primary dark:text-[#c4bbff]">
                        {snapshot.sessions.length}
                        <span className="sr-only"> sessions</span>
                      </span>
                    )}
                    {item.id === "waiting" && open > 0 && (
                      <span className="ml-auto rounded-[5px] bg-verdict-ask-soft px-1.5 text-[11px] font-semibold text-verdict-ask">
                        {open}
                        <span className="sr-only"> with no record {open === 1 ? "it" : "they"} ran</span>
                      </span>
                    )}
                  </a>
                );
              })}
            </div>
          ))}
          <div className="mt-auto flex flex-col gap-0.5 border-t border-sidebar-border px-2.5 pt-3 text-[11.5px] text-faint">
            <span className="flex items-center gap-2" data-testid="backend-health">
              <span
                className={cn("size-1.5 rounded-full", backendReachable ? "bg-verdict-ok" : "bg-verdict-block")}
                aria-hidden="true"
              />
              {backendReachable ? "Backend reachable" : checked ? "Backend not reachable" : "Checking backend"}
            </span>
            <span>{snapshot.counts.totalEvents.toLocaleString()} events stored locally</span>
            <button
              type="button"
              data-testid="theme-toggle"
              onClick={switchTheme}
              className="mt-2 flex items-center gap-2 rounded-md py-1 text-sidebar-foreground hover:text-foreground"
            >
              {theme === "dark" ? (
                <Sun className="size-3.5" aria-hidden="true" />
              ) : (
                <Moon className="size-3.5" aria-hidden="true" />
              )}
              {theme === "dark" ? "Light theme" : "Dark theme"}
            </button>
          </div>
        </div>
      </nav>

      <main className="flex min-w-0 flex-1 flex-col md:h-screen md:overflow-hidden">
        <div className="flex flex-col gap-3 empty:hidden [&:not(:empty)]:p-4">
          {checked && !backendReachable && (
            <Notice tone="block" role="alert" testId="backend-unreachable">
              Can&apos;t reach the Proctord backend. Showing the last data loaded and retrying on its own. Your agents
              are still supervised: rules run in the CLI, not in this page.
            </Notice>
          )}
          {backendReachable && readProblem && (
            <Notice tone="block" role="alert" title={`Can't read the audit log: ${readProblem}`}>
              The backend reads{" "}
              <code className="font-mono">{snapshot.source?.databasePath ?? ".proctord/audit.db"}</code> and retries on
              its own. Your agents are still supervised: rules run in the CLI, not in this page.
            </Notice>
          )}
          {backendReachable && !readProblem && snapshot.source && !snapshot.source.available && page !== "project" && (
            <Notice tone="ask" role="status" title="No audit log found">
              The backend reads <code className="font-mono">{snapshot.source.databasePath}</code>. Run{" "}
              <code className="font-mono">proctord init</code> and <code className="font-mono">proctord start</code> in
              that project, or restart the backend with <code className="font-mono">--project &lt;path&gt;</code>.
            </Notice>
          )}
        </div>
        {page === "overview" && !readProblem && (
          <Overview
            snapshot={snapshot}
            connected={connected}
            backendReachable={backendReachable}
            checked={checked}
            onCopy={copy}
          />
        )}
        {page === "sessions" && !readProblem && (
          <Sessions
            key={shownId ?? ""}
            snapshot={snapshot}
            now={now}
            apiOrigin={API_ORIGIN}
            projectId={shownId}
            onCopy={copy}
          />
        )}
        {page === "waiting" && !readProblem && <Waiting snapshot={snapshot} now={now} />}
        {page === "rules" && !readProblem && <Rules snapshot={snapshot} onCopy={copy} />}
        {page === "project" && (
          <Project
            snapshot={snapshot}
            health={health}
            connected={connected}
            backendReachable={backendReachable}
            onCopy={copy}
          />
        )}
      </main>
      {toast && (
        <div
          role="status"
          data-testid="toast"
          className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg"
        >
          <Check className="size-4 text-emerald-500" aria-hidden="true" />
          {toast}
        </div>
      )}
    </div>
  );
}

function Notice({
  tone,
  role,
  title,
  testId,
  children,
}: {
  tone: "block" | "ask";
  role: "alert" | "status";
  title?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      data-testid={testId}
      className={cn(
        "flex gap-3 rounded-lg border px-4 py-3 text-sm text-foreground",
        tone === "block"
          ? "border-verdict-block/40 bg-verdict-block-soft"
          : "border-verdict-ask/40 bg-verdict-ask-soft",
      )}
    >
      <AlertTriangle
        className={cn("mt-0.5 size-4", tone === "block" ? "text-verdict-block" : "text-verdict-ask")}
        aria-hidden="true"
      />
      <div className="flex flex-col gap-1">
        {title && <strong className="font-semibold">{title}</strong>}
        <p className="leading-relaxed">{children}</p>
      </div>
    </div>
  );
}
