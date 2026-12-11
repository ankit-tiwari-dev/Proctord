"use client";

import type { ReactNode } from "react";
import { type DashboardSnapshot, formatUptime } from "@/lib/events";
import { CommandLine, PageBody, PageHead, Panel } from "./page-parts";

export type Health = { version?: string; uptimeSeconds?: number };

const AGENTS = [
  ["Claude Code", "claude"],
  ["Codex", "codex"],
  ["OpenCode", "opencode"],
  ["All three", "all"],
] as const;

const CODE = "rounded bg-muted px-1 py-px font-mono text-[12px] break-all";

function State({ good, children }: { good: boolean; children: ReactNode }) {
  return (
    <span className={good ? "font-medium text-verdict-ok" : "font-medium text-verdict-ask"}>
      <span className="mr-1.5 inline-block size-1.5 rounded-full bg-current align-middle" aria-hidden="true" />
      {children}
    </span>
  );
}

export default function Project({
  snapshot,
  health,
  connected,
  backendReachable,
  onCopy,
}: {
  snapshot: DashboardSnapshot;
  health: Health | null;
  connected: boolean;
  backendReachable: boolean;
  onCopy: (text: string, label: string) => void;
}) {
  const source = snapshot.source;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHead title="Project" />
      <PageBody lede="Which project this dashboard is watching, and how to connect your agents to it.">
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <Panel title="This dashboard" labelledBy="project-this">
            <dl
              className="grid grid-cols-[minmax(0,120px)_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[13px]"
              data-testid="project-facts"
            >
              <dt className="text-muted-foreground">Project</dt>
              <dd>{source ? <code className={CODE}>{source.projectPath}</code> : "Not loaded yet"}</dd>
              <dt className="text-muted-foreground">Audit log</dt>
              <dd className="leading-relaxed">
                {source?.available ? (
                  <>
                    <State good>Found</State>, <code className={CODE}>{source.databasePath}</code>
                  </>
                ) : source ? (
                  <>
                    <State good={false}>Not found</State> at <code className={CODE}>{source.databasePath}</code>. Run{" "}
                    <code className={CODE}>proctord init</code> and <code className={CODE}>proctord start</code> in that
                    project, or restart the backend with <code className={CODE}>--project &lt;path&gt;</code>.
                  </>
                ) : (
                  "Not loaded yet"
                )}
              </dd>
              <dt className="text-muted-foreground">Calls recorded</dt>
              <dd>
                {snapshot.counts.toolCalls.toLocaleString()} in {snapshot.sessions.length} session
                {snapshot.sessions.length === 1 ? "" : "s"}
              </dd>
              <dt className="text-muted-foreground">Live updates</dt>
              <dd>{connected ? <State good>Connected</State> : <State good={false}>Reconnecting</State>}</dd>
              <dt className="text-muted-foreground">Backend</dt>
              <dd>
                {backendReachable && health ? (
                  <>
                    Version {health.version ?? "unknown"}
                    {health.uptimeSeconds !== undefined && `, running ${formatUptime(health.uptimeSeconds)}`}
                  </>
                ) : (
                  <State good={false}>Not reachable</State>
                )}
              </dd>
            </dl>
          </Panel>
          <Panel title="Connect an agent" labelledBy="project-connect" testId="connect-agent">
            <p className="text-[13px] text-muted-foreground">
              Run one of these in the project folder. It installs Proctord&apos;s hooks into that agent&apos;s settings
              for this project only.
            </p>
            {AGENTS.map(([label, agent]) => (
              <CommandLine key={agent} label={label} command={`proctord init --agent ${agent}`} onCopy={onCopy} />
            ))}
          </Panel>
        </div>
      </PageBody>
    </div>
  );
}
