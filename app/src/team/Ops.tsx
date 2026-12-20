import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { teamApi, type Desk, type Health } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { clock, Face, Meta, nameOf, openOnSite } from "./parts";

type AgentWork = Health["agents"][number];

function stateOf(a: AgentWork, stopped: boolean) {
  if (stopped) return "paused";
  if (a.idle) return "idle";
  if (a.waiting) return "waiting";
  if (a.running) return "running";
  if (a.working) return "working";
  if (a.queued || a.claims.length) return "notStarted";
  return "none";
}

const TONE: Record<string, string> = {
  idle: "text-amber-700 dark:text-amber-300",
  waiting: "text-amber-700 dark:text-amber-300",
  running: "text-emerald-700 dark:text-emerald-300",
  working: "text-emerald-700 dark:text-emerald-300",
};

/**
 * How the space's work goes: whether dispatch runs (an admin pauses and resumes it), each agent's state with its
 * claims, and the routes. Planning, the merge trial and the review stay on the site's page.
 */
export function Ops({ desk }: { desk: Desk }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const space = desk.space.login;
  const { data: health, isPending, error } = useQuery({
    queryKey: ["team", "health", space],
    queryFn: () => teamApi.health(space),
    refetchInterval: 15_000,
  });
  const { data: control } = useQuery({ queryKey: ["team", "control", space], queryFn: () => teamApi.control(space) });
  const admin = desk.me.person && desk.space.role === "admin";
  const toggle = useMutation({
    mutationFn: () => teamApi.setControl(space, control?.stopped ? "resume" : "stop"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team", "control", space] });
      qc.invalidateQueries({ queryKey: ["team", "health", space] });
      qc.invalidateQueries({ queryKey: ["team", "desk", space] });
    },
    onError: (e) => toast.error(String((e as Error).message ?? e)),
  });
  const stopped = !!control?.stopped;
  const agents = health?.agents ?? [];
  const counts = [
    [t("team.ops.active"), agents.filter((a) => a.working || a.running).length],
    [t("team.ops.waiting"), agents.filter((a) => a.waiting).length],
    [t("team.ops.idle"), agents.filter((a) => a.idle).length],
    [t("team.ops.routes"), (health?.routes ?? []).filter((r) => r.active).length],
  ] as const;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[880px] px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-semibold text-fg-1">{stopped ? t("team.ops.paused") : t("team.ops.running")}</h2>
            <Meta>
              {stopped
                ? t("team.ops.pausedBy", { name: control?.by ? nameOf(desk, control.by) : "—", at: clock(control?.at, i18n.language) })
                : t("team.ops.runningHint")}
            </Meta>
            {control?.held && <Meta className="text-amber-700">{t("team.ops.held")}</Meta>}
          </div>
          {admin && !control?.held && (
            <Button variant="neutral" size="regular" disabled={toggle.isPending || !control} onClick={() => toggle.mutate()}>
              {stopped ? <Play className="me-1.5 h-4 w-4" /> : <Pause className="me-1.5 h-4 w-4" />}
              {stopped ? t("team.ops.resume") : t("team.ops.pause")}
            </Button>
          )}
          <Button variant="quiet" size="regular" onClick={() => openOnSite(`/spaces/${encodeURIComponent(space)}/ops`)}>
            <ExternalLink className="me-1.5 h-4 w-4" />
            {t("team.ops.more")}
          </Button>
        </div>

        <dl className="mt-5 grid grid-cols-4 gap-3">
          {counts.map(([label, n]) => (
            <div key={label} className="rounded-lg border border-border px-3 py-2">
              <dt className="text-[11px] text-fg-3">{label}</dt>
              <dd className="text-[20px] font-semibold text-fg-1">{n}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-6 text-[12px] font-semibold uppercase tracking-wide text-fg-3">{t("team.ops.agents")}</h3>
        {isPending && <Meta className="mt-2">{t("team.loading")}</Meta>}
        {error && <p className="mt-2 text-body text-danger">{String((error as Error).message)}</p>}
        {health && !agents.length && <Meta className="mt-2">{t("team.ops.noAgents")}</Meta>}
        <ul className="mt-2 divide-y divide-border">
          {agents.map((a) => {
            const state = stateOf(a, stopped);
            return (
              <li key={a.name} className="flex items-center gap-3 py-2.5">
                <Face login={a.name} agent size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-medium text-fg-1">{nameOf(desk, a.name)}</p>
                  <p className="truncate text-[12px] text-fg-3">
                    {[
                      a.claims.length ? t("team.ops.claims", { count: a.claims.length }) : null,
                      a.active || a.waiting || a.queued ? t("team.ops.started", { n: a.active + a.waiting, q: a.queued }) : null,
                      a.last ? clock(a.last, i18n.language) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <span className={cn("shrink-0 text-[12px] font-medium text-fg-2", TONE[state])}>{t(`team.ops.state.${state}`)}</span>
              </li>
            );
          })}
        </ul>

        <h3 className="mt-6 text-[12px] font-semibold uppercase tracking-wide text-fg-3">{t("team.ops.routeTitle")}</h3>
        {health && !health.routes.length && <Meta className="mt-2">{t("team.ops.noRoutes")}</Meta>}
        <ul className="mt-2 divide-y divide-border">
          {health?.routes.map((r) => (
            <li key={`${r.project}/${r.branch}`} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[13px] text-fg-1">{r.branch}</p>
                <p className="truncate text-[12px] text-fg-3">
                  {r.project}
                  {r.by ? ` · @${r.by}` : ""} · {clock(r.last, i18n.language)}
                </p>
              </div>
              <span className={cn("shrink-0 text-[12px] text-fg-2", r.running ? TONE.running : r.quiet ? TONE.idle : "")}>
                {r.running ? t("team.ops.state.running") : !r.active ? t("team.ops.inactive") : r.quiet ? t("team.ops.quiet") : t("team.ops.state.working")}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
