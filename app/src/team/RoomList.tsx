import { Hash, Lock, MessageSquareText, Pin, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { teamApi, type Desk, type ListenerState } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useTeamAction } from "./hooks";
import { clock, Face, nameOf, showMentions } from "./parts";
import { ThisComputer } from "./ThisComputer";

/** What the middle of the page shows */
export type Selection =
  | { kind: "room"; id: number }
  | { kind: "topic"; id: number; group: number }
  | { kind: "direct"; login: string };

export const sameSelection = (a: Selection | null, b: Selection) =>
  !!a && a.kind === b.kind && (a.kind === "direct" ? a.login === (b as { login: string }).login : a.id === (b as { id: number }).id);

const LAMP: Record<ListenerState, string> = {
  listening: "bg-emerald-500",
  busy: "bg-amber-500",
  offline: "bg-fg-3/40",
  disabled: "bg-transparent border border-fg-3/40",
  mismatch: "bg-transparent border border-amber-500",
};

function Row({ selected, onClick, children, title }: { selected: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-current={selected ? "page" : undefined}
      className={cn(
        "flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start transition-colors",
        selected ? "bg-subtle text-fg-1" : "text-fg-2 hover:bg-subtle/70 hover:text-fg-1",
      )}
    >
      {children}
    </button>
  );
}

function Heading({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-1 mt-4 flex items-center justify-between px-2.5 first:mt-1">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-fg-3">{children}</h3>
      {action}
    </div>
  );
}

/**
 * The space's directory: its rooms (pinned first, each with its named topics under it), its agents with their
 * listeners, and the person's direct conversations. The newest first within each.
 */
export function RoomList({ desk, selected, onSelect }: { desk: Desk; selected: Selection | null; onSelect: (s: Selection) => void }) {
  const { t, i18n } = useTranslation();
  const space = desk.space.login;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const create = useTeamAction(space, (n: string) => teamApi.createRoom(space, n));
  const rooms = [...desk.rooms].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.at ?? 0) - (a.at ?? 0));
  const conversations = desk.conversations?.direct ?? [];
  const talked = new Set(conversations.map((c) => c.login));
  const others = [
    ...desk.people.filter((p) => p.login !== desk.me.login && !talked.has(p.login)).map((p) => p.login),
  ];
  const submit = async () => {
    const n = name.trim();
    if (!n) return setNaming(false);
    try {
      const room = (await create.mutateAsync(n)) as { id: number };
      setNaming(false);
      setName("");
      onSelect({ kind: "room", id: room.id });
    } catch (e) {
      toast.error(String((e as Error).message ?? e));
    }
  };
  return (
    <nav aria-label={t("team.list.label")} className="flex w-[264px] shrink-0 flex-col border-e border-border">
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-2">
        <Heading
          action={
            desk.me.person && (
              <Button variant="quiet" size="icon-compact" aria-label={t("team.list.newRoom")} title={t("team.list.newRoom")} onClick={() => setNaming(true)}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            )
          }
        >
          {t("team.list.rooms")}
        </Heading>
        {naming && (
          <form
            className="mb-1 px-1"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <input
              autoFocus
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => !name.trim() && setNaming(false)}
              onKeyDown={(e) => e.key === "Escape" && setNaming(false)}
              placeholder={t("team.list.roomName")}
              aria-label={t("team.list.roomName")}
              className="h-8 w-full rounded-md border border-border-strong bg-surface px-2.5 text-body text-fg-1 outline-none focus:border-action"
            />
          </form>
        )}
        {rooms.map((r) => {
          const topics = desk.topics.filter((x) => x.group === r.id && x.subgroup && !x.closed_at);
          return (
            <div key={r.id}>
              <Row selected={selected?.kind === "room" && selected.id === r.id} onClick={() => onSelect({ kind: "room", id: r.id })}>
                {r.private ? <Lock className="h-4 w-4 shrink-0 text-fg-3" /> : <Hash className="h-4 w-4 shrink-0 text-fg-3" />}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-body font-medium">{r.name}</span>
                    {r.pinned && <Pin className="h-3 w-3 shrink-0 text-fg-3" aria-label={t("team.list.pinned")} />}
                    <span className="ms-auto shrink-0 text-[11px] text-fg-3">{clock(r.at, i18n.language)}</span>
                  </span>
                  <span className="block truncate text-[12px] text-fg-3">
                    {r.preview
                      ? `${r.sender ? nameOf(desk, r.sender) + " · " : ""}${showMentions(r.preview, desk)}`
                      : t("team.list.empty")}
                  </span>
                </span>
              </Row>
              {topics.map((x) => (
                <Row key={x.id} selected={selected?.kind === "topic" && selected.id === x.id} onClick={() => onSelect({ kind: "topic", id: x.id, group: r.id })}>
                  <MessageSquareText className="ms-4 h-3.5 w-3.5 shrink-0 text-fg-3" />
                  <span className="truncate text-[13px]">{x.subgroup}</span>
                </Row>
              ))}
            </div>
          );
        })}

        <Heading>{t("team.list.agents")}</Heading>
        {desk.agents.length === 0 && <p className="px-2.5 text-[12px] text-fg-3">{t("team.list.noAgents")}</p>}
        {desk.agents.map((a) => (
          <Row
            key={a.login}
            title={[a.listener?.label, a.listener?.title].filter(Boolean).join(" · ")}
            selected={selected?.kind === "direct" && selected.login === a.login}
            onClick={() => onSelect({ kind: "direct", login: a.login })}
          >
            <span className="relative">
              <Face login={a.login} agent size={24} />
              <span
                className={cn("absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg-app,white)]", LAMP[a.listener?.state ?? "disabled"])}
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body">{a.display_name || a.login}</span>
              <span className="block truncate text-[11px] text-fg-3">
                {a.listener ? a.listener.label : t("team.list.autoOff")}
                {a.owner ? ` · ${nameOf(desk, a.owner)}` : ""}
              </span>
            </span>
          </Row>
        ))}

        {desk.me.person && (
          <>
            <Heading>{t("team.list.direct")}</Heading>
            {conversations
              .filter((c) => !isAgentLogin(desk, c.login))
              .map((c) => (
                <Row key={c.login} selected={selected?.kind === "direct" && selected.login === c.login} onClick={() => onSelect({ kind: "direct", login: c.login })}>
                  <Face login={c.login} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className={cn("truncate text-body", c.unread && "font-semibold text-fg-1")}>{nameOf(desk, c.login)}</span>
                      <span className="ms-auto shrink-0 text-[11px] text-fg-3">{clock(c.at, i18n.language)}</span>
                    </span>
                    <span className="block truncate text-[12px] text-fg-3">{c.text}</span>
                  </span>
                </Row>
              ))}
            {others.map((login) => (
              <Row key={login} selected={selected?.kind === "direct" && selected.login === login} onClick={() => onSelect({ kind: "direct", login })}>
                <Face login={login} size={24} />
                <span className="truncate text-body">{nameOf(desk, login)}</span>
              </Row>
            ))}
          </>
        )}
      </div>
      <ThisComputer desk={desk} />
    </nav>
  );
}

const isAgentLogin = (desk: Desk, login: string) => desk.agents.some((a) => a.login === login);
