import { Pin, PinOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { teamApi, type Desk } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { useTeamAction } from "./hooks";
import { Face, Meta, nameOf } from "./parts";

/**
 * A room's own facts, beside it: what it is about, who is in it, which agents take its requests. The person pins it
 * for themself, renames it if they made it (or run the space), and puts their own agents in or out.
 */
export function RoomInfo({ desk, group }: { desk: Desk; group: number }) {
  const { t } = useTranslation();
  const space = desk.space.login;
  const room = desk.rooms.find((r) => r.id === group);
  const [name, setName] = useState(room?.name ?? "");
  const [context, setContext] = useState(room?.context ?? "");
  useEffect(() => {
    setName(room?.name ?? "");
    setContext(room?.context ?? "");
  }, [room?.id, room?.name, room?.context]);
  const fail = (e: unknown) => toast.error(String((e as Error).message ?? e));
  const pin = useTeamAction(space, (pinned: boolean) => teamApi.roomSettings(space, group, { pinned }));
  const save = useTeamAction(space, () => teamApi.roomSettings(space, group, { name: name.trim(), context }));
  const agent = useTeamAction(space, (a: { login: string; on: boolean }) => teamApi.roomAgent(space, group, a.login, a.on));
  if (!room) return null;
  const inRoom = (id: number) => room.agent_ids === null || room.agent_ids.includes(id);
  const people = room.members ?? desk.people.map((p) => p.login);
  const changed = name.trim() !== room.name || context !== room.context;
  return (
    <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-s border-border px-4 py-4 xl:block" aria-label={t("team.info.label")}>
      <div className="flex items-center justify-between">
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-fg-3">{t("team.info.about")}</h3>
        {desk.me.person && (
          <Button variant="quiet" size="compact" onClick={() => pin.mutate(!room.pinned, { onError: fail })}>
            {room.pinned ? <PinOff className="me-1 h-3.5 w-3.5" /> : <Pin className="me-1 h-3.5 w-3.5" />}
            {room.pinned ? t("team.info.unpin") : t("team.info.pin")}
          </Button>
        )}
      </div>
      {desk.me.person ? (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(undefined, { onError: fail, onSuccess: () => toast.success(t("team.info.saved")) });
          }}
        >
          <input
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            aria-label={t("team.info.name")}
            className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-body text-fg-1 outline-none focus:border-action"
          />
          <textarea
            value={context}
            maxLength={2000}
            rows={4}
            onChange={(e) => setContext(e.target.value)}
            placeholder={t("team.info.contextHint")}
            aria-label={t("team.info.context")}
            className="w-full resize-y rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13px] text-fg-1 outline-none focus:border-action"
          />
          {changed && (
            <Button type="submit" variant="neutral" size="compact" disabled={save.isPending || !name.trim()}>
              {t("team.info.save")}
            </Button>
          )}
        </form>
      ) : (
        <Meta className="mt-2">{room.context || t("team.info.noContext")}</Meta>
      )}

      <h3 className="mt-6 text-[12px] font-semibold uppercase tracking-wide text-fg-3">{t("team.info.agents")}</h3>
      {room.members ? (
        <Meta className="mt-1">{t("team.info.peopleOnly")}</Meta>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {desk.agents.map((a) => {
            const mine = a.owner === desk.me.login;
            return (
              <li key={a.id} className="flex items-center gap-2">
                <Face login={a.login} agent size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-fg-1">{a.display_name || a.login}</span>
                  <span className="block truncate text-[11px] text-fg-3">{a.owner ? nameOf(desk, a.owner) : ""}</span>
                </span>
                {mine && desk.me.person ? (
                  <Switch
                    checked={inRoom(a.id)}
                    aria-label={t("team.info.agentIn", { name: a.display_name || a.login })}
                    onCheckedChange={(on) => agent.mutate({ login: a.login, on }, { onError: fail })}
                  />
                ) : (
                  <span className="text-[11px] text-fg-3">{inRoom(a.id) ? t("team.info.in") : t("team.info.out")}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h3 className="mt-6 text-[12px] font-semibold uppercase tracking-wide text-fg-3">
        {t("team.info.people", { count: people.length })}
      </h3>
      <ul className="mt-2 space-y-1.5">
        {people.map((login) => (
          <li key={login} className="flex items-center gap-2">
            <Face login={login} size={22} />
            <span className="truncate text-[13px] text-fg-1">{nameOf(desk, login)}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
