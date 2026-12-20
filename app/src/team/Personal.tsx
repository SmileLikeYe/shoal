import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Lock, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { SessionMarkdown } from "@/components/sessions/reader/SessionMarkdown";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/ui/page-tabs";
import { teamApi, type Desk, type Exchange, type PersonalChat } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Composer } from "./Composer";
import { clock, Face, Meta, nameOf } from "./parts";

const box = "w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13px] text-fg-1 outline-none focus:border-action";

function usePersonal(space: string, owner: string) {
  const key = ["team", "personal", space, owner];
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: () => teamApi.personal(space, owner),
    // while an answer is being worked out, sooner
    refetchInterval: (q) => {
      const d = q.state.data as PersonalChat | undefined;
      const all = [...(d?.exchanges ?? []), ...(d?.waiting ?? [])];
      return all.some((x) => x.working) ? 2500 : 12_000;
    },
  });
  const act = useMutation({
    mutationFn: (fields: [string, string][]) => teamApi.personalDo(space, owner, fields),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toast.error(String((e as Error).message ?? e)),
  });
  return { ...query, act };
}

function Turn({ desk, q, owner }: { desk: Desk; q: Exchange; owner: string }) {
  const { t, i18n } = useTranslation();
  return (
    <article className="space-y-2 py-2">
      <div className="flex gap-3">
        <Face login={q.asker} size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-fg-3">
            <b className="text-fg-1">{nameOf(desk, q.asker)}</b> · {clock(q.created_at, i18n.language)}
          </p>
          <div className="text-body text-fg-1">
            <SessionMarkdown content={q.question} />
          </div>
          {q.working && <Meta>{t("team.personal.checking")}</Meta>}
          {q.waiting && <Meta>{t("team.personal.passed", { name: nameOf(desk, owner) })}</Meta>}
        </div>
      </div>
      {q.quote && (
        <div className="flex gap-3 ps-6">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-subtle">
            <Bot className="h-4 w-4 text-fg-2" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-fg-3">{q.generated ? t("team.personal.aiReply") : t("team.personal.quoted")}</p>
            <div className="text-body text-fg-1">
              <SessionMarkdown content={q.quote} />
            </div>
          </div>
        </div>
      )}
      {q.answer && (
        <div className="flex gap-3 ps-6">
          <Face login={owner} size={28} />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-fg-3">{t("team.personal.personalReply", { name: nameOf(desk, owner) })}</p>
            <div className="text-body text-fg-1">
              <SessionMarkdown content={q.answer} />
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

/** A teammate's Personal Agent, as the person asks it: their own questions only, and what answered them */
function Asking({ desk, owner }: { desk: Desk; owner: string }) {
  const { t } = useTranslation();
  const space = desk.space.login;
  const { data, isPending, error, act } = usePersonal(space, owner);
  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label={t("team.personal.of", { name: nameOf(desk, owner) })}>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
        <h2 className="flex-1 truncate text-body font-semibold text-fg-1">{t("team.personal.of", { name: nameOf(desk, owner) })}</h2>
        {data && <span className="text-[12px] text-fg-3">{t(`team.personal.status.${data.status}`)}</span>}
      </div>
      <p className="flex items-center gap-1.5 border-b border-border bg-subtle/50 px-4 py-1.5 text-[12px] text-fg-3">
        <Lock className="h-3 w-3" />
        {t("team.personal.private", { name: nameOf(desk, owner) })}
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2" role="log">
        {isPending && <Meta>{t("team.loading")}</Meta>}
        {error && <p className="text-body text-danger">{String((error as Error).message)}</p>}
        {data && !data.exchanges?.length && <Meta>{t("team.personal.start")}</Meta>}
        {data?.exchanges?.map((q) => <Turn key={q.id} desk={desk} q={q} owner={owner} />)}
      </div>
      {data?.enabled ? (
        <Composer
          desk={desk}
          allowDecision={false}
          allowFiles={false}
          sending={act.isPending}
          placeholder={t("team.personal.ask", { name: nameOf(desk, owner) })}
          onSend={(d) => act.mutateAsync([["action", "ask"], ["text", d.text]])}
        />
      ) : (
        data && <Meta className="border-t border-border px-4 py-3">{t("team.personal.off")}</Meta>
      )}
    </section>
  );
}

/** The person's own Personal Agent: what waits for their reply, what was answered, memories, instructions, its agent */
function Mine({ desk }: { desk: Desk }) {
  const { t } = useTranslation();
  const space = desk.space.login;
  const owner = desk.me.login;
  const { data, isPending, error, act } = usePersonal(space, owner);
  const [tab, setTab] = useState<"inbox" | "answered" | "memories" | "settings">("inbox");
  const [reply, setReply] = useState<Record<number, string>>({});
  const [memory, setMemory] = useState({ text: "", labels: "", shared: true });
  const [prefs, setPrefs] = useState({ profile: "", handoff: "", allow_chat: true });
  useEffect(() => {
    if (data?.instructions) setPrefs(data.instructions);
  }, [data?.instructions]);
  const waiting = data?.waiting ?? [];
  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label={t("team.personal.mine")}>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
        <h2 className="flex-1 truncate text-body font-semibold text-fg-1">{t("team.personal.mine")}</h2>
        {data && <span className="text-[12px] text-fg-3">{t(`team.personal.status.${data.status}`)}</span>}
      </div>
      <div className="px-4 pt-2">
        <PageTabs
          aria-label={t("team.personal.mine")}
          size="sm"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "inbox", label: `${t("team.personal.inbox")}${waiting.length ? ` · ${waiting.length}` : ""}` },
            { value: "answered", label: t("team.personal.answered") },
            { value: "memories", label: t("team.personal.memories") },
            { value: "settings", label: t("team.personal.settings") },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {isPending && <Meta>{t("team.loading")}</Meta>}
        {error && <p className="text-body text-danger">{String((error as Error).message)}</p>}
        {data && tab === "inbox" && (
          <>
            {!waiting.length && <Meta>{t("team.personal.nothingWaits")}</Meta>}
            {waiting.map((q) => (
              <div key={q.id} className="border-b border-border pb-3">
                <Turn desk={desk} q={q} owner={owner} />
                {!q.working && (
                  <form
                    className="flex gap-2 ps-10"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = reply[q.id]?.trim();
                      if (text) act.mutate([["action", "answer"], ["reply", String(q.id)], ["text", text]]);
                    }}
                  >
                    <input
                      className={box}
                      value={reply[q.id] ?? ""}
                      maxLength={1000}
                      onChange={(e) => setReply((r) => ({ ...r, [q.id]: e.target.value }))}
                      placeholder={t("team.personal.replyHint")}
                      aria-label={t("team.personal.replyTo", { name: nameOf(desk, q.asker) })}
                    />
                    <Button type="submit" variant="neutral" size="compact" disabled={act.isPending || !reply[q.id]?.trim()}>
                      {t("team.personal.reply")}
                    </Button>
                  </form>
                )}
              </div>
            ))}
          </>
        )}
        {data && tab === "answered" && (
          <>
            {!data.answered?.length && <Meta>{t("team.personal.noneAnswered")}</Meta>}
            {data.answered?.map((q) => <Turn key={q.id} desk={desk} q={q} owner={owner} />)}
          </>
        )}
        {data && tab === "memories" && (
          <>
            <form
              className="mb-4 space-y-2 rounded-lg border border-border p-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!memory.text.trim()) return;
                act.mutate(
                  [
                    ["action", "save-memory"],
                    ["text", memory.text.trim()],
                    ["labels", memory.labels],
                    ...(memory.shared ? ([["shared", "1"]] as [string, string][]) : []),
                  ],
                  { onSuccess: () => setMemory({ text: "", labels: "", shared: true }) },
                );
              }}
            >
              <textarea
                className={box}
                rows={2}
                maxLength={2000}
                value={memory.text}
                onChange={(e) => setMemory((m) => ({ ...m, text: e.target.value }))}
                placeholder={t("team.personal.memoryHint")}
                aria-label={t("team.personal.newMemory")}
              />
              <div className="flex items-center gap-2">
                <input
                  className={cn(box, "flex-1")}
                  value={memory.labels}
                  onChange={(e) => setMemory((m) => ({ ...m, labels: e.target.value }))}
                  placeholder={t("team.personal.labels")}
                  aria-label={t("team.personal.labels")}
                />
                <label className="flex items-center gap-1.5 text-[12px] text-fg-2">
                  <input type="checkbox" checked={memory.shared} onChange={(e) => setMemory((m) => ({ ...m, shared: e.target.checked }))} />
                  {t("team.personal.shared")}
                </label>
                <Button type="submit" variant="neutral" size="compact" disabled={act.isPending || !memory.text.trim()}>
                  {t("team.personal.addMemory")}
                </Button>
              </div>
            </form>
            {!data.memories?.length && <Meta>{t("team.personal.noMemories")}</Meta>}
            <ul className="divide-y divide-border">
              {data.memories?.map((m) => (
                <li key={m.id} className="group flex items-start gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-body text-fg-1">{m.body}</p>
                    <p className="text-[11px] text-fg-3">
                      {[m.shared ? t("team.personal.shared") : t("team.personal.private_"), ...m.labels].join(" · ")}
                    </p>
                  </div>
                  <Button
                    variant="quiet"
                    size="icon-compact"
                    className="invisible group-hover:visible"
                    aria-label={t("team.personal.deleteMemory")}
                    onClick={() => act.mutate([["action", "delete-memory"], ["id", String(m.id)]])}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {data && tab === "settings" && (
          <div className="max-w-[560px] space-y-5">
            <section>
              <h3 className="text-[13px] font-semibold text-fg-1">{t("team.personal.agent")}</h3>
              <Meta>{t("team.personal.agentHint")}</Meta>
              <div className="mt-2 space-y-1.5">
                {!data.agents?.length && <Meta>{t("team.personal.noAgents")}</Meta>}
                {data.agents?.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-[13px] text-fg-1">
                    <input
                      type="radio"
                      name="pa-agent"
                      checked={a.chosen}
                      onChange={() => act.mutate([["action", "enable"], ["agent", a.id]])}
                    />
                    @{a.login} · {a.client}
                    {a.model ? ` · ${a.model}` : ""}
                  </label>
                ))}
                {data.enabled && (
                  <Button variant="quiet" size="compact" onClick={() => act.mutate([["action", "disable"]])}>
                    {t("team.personal.disable")}
                  </Button>
                )}
              </div>
            </section>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                act.mutate(
                  [
                    ["action", "instructions"],
                    ["profile", prefs.profile],
                    ["handoff", prefs.handoff],
                    ["allow_chat", prefs.allow_chat ? "1" : "0"],
                  ],
                  { onSuccess: () => toast.success(t("team.info.saved")) },
                );
              }}
            >
              <h3 className="text-[13px] font-semibold text-fg-1">{t("team.personal.instructions")}</h3>
              <label className="flex items-center gap-2 text-[13px] text-fg-1">
                <input type="checkbox" checked={prefs.allow_chat} onChange={(e) => setPrefs((p) => ({ ...p, allow_chat: e.target.checked }))} />
                {t("team.personal.allowChat")}
              </label>
              <label className="block text-[12px] text-fg-2">
                {t("team.personal.profile")}
                <textarea className={box} rows={3} maxLength={1000} value={prefs.profile} onChange={(e) => setPrefs((p) => ({ ...p, profile: e.target.value }))} />
              </label>
              <label className="block text-[12px] text-fg-2">
                {t("team.personal.handoff")}
                <textarea className={box} rows={2} maxLength={500} value={prefs.handoff} onChange={(e) => setPrefs((p) => ({ ...p, handoff: e.target.value }))} />
              </label>
              <Button type="submit" variant="neutral" size="compact" disabled={act.isPending}>
                {t("team.info.save")}
              </Button>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}

/** Personal Agents: the person's own, and each teammate's they can ask */
export function Personal({ desk }: { desk: Desk }) {
  const { t } = useTranslation();
  const me = desk.me.login;
  const [who, setWho] = useState<string>(me);
  const others = desk.people.filter((p) => p.login !== me);
  return (
    <div className="flex min-h-0 flex-1">
      <nav className="w-[240px] shrink-0 overflow-y-auto border-e border-border p-2" aria-label={t("team.personal.title")}>
        {[me, ...others.map((p) => p.login)].map((login) => (
          <button
            key={login}
            type="button"
            onClick={() => setWho(login)}
            aria-current={who === login ? "page" : undefined}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-body",
              who === login ? "bg-subtle text-fg-1" : "text-fg-2 hover:bg-subtle/70",
            )}
          >
            <Face login={login} size={22} />
            <span className="truncate">{login === me ? t("team.personal.mine") : nameOf(desk, login)}</span>
            {login === me && desk.pending_personal > 0 && (
              <span className="ms-auto rounded-full bg-amber-500/20 px-1.5 text-[11px] text-amber-800 dark:text-amber-200">{desk.pending_personal}</span>
            )}
          </button>
        ))}
      </nav>
      {who === me ? <Mine desk={desk} /> : <Asking key={who} desk={desk} owner={who} />}
    </div>
  );
}
