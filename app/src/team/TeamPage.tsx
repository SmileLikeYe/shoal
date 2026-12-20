import { ExternalLink, LogOut, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppPageHeader } from "@/components/shell/AppPageHeader";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/ui/page-tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TeamError } from "@/lib/api/team";
import { DirectView, RoomView } from "./Conversation";
import { Files } from "./Files";
import { Ops } from "./Ops";
import { Personal } from "./Personal";
import { useDesk, useMe, usePerson, useSignOut } from "./hooks";
import { openOnSite } from "./parts";
import { RoomInfo } from "./RoomInfo";
import { RoomList, type Selection } from "./RoomList";
import { SignIn } from "./SignIn";

const SPACE_KEY = "shoal.team.space";

/** The space last open, kept across launches */
function useKeptSpace(spaces: string[] | undefined) {
  const [space, setSpace] = useState<string | null>(() => localStorage.getItem(SPACE_KEY));
  useEffect(() => {
    if (!spaces) return;
    if (!space || !spaces.includes(space)) setSpace(spaces[0] ?? null);
  }, [spaces, space]);
  return [
    space,
    (s: string) => {
      localStorage.setItem(SPACE_KEY, s);
      setSpace(s);
    },
  ] as const;
}

/**
 * The Team tab: the person's team spaces on this computer's site, as the app's own screens. Signed in as the person
 * (not as an agent), it reads and writes what they would on the site: rooms, topics, agents, direct conversations.
 */
export function TeamPage() {
  const { t } = useTranslation();
  const { data: person, isPending } = usePerson();
  const signedIn = !!person?.login;
  const { data: me, error: meError } = useMe(signedIn);
  const spaces = me?.spaces.map((s) => s.login);
  const [space, setSpace] = useKeptSpace(spaces);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [section, setSection] = useState<"chat" | "files" | "ops" | "personal">("chat");
  const group = selected?.kind === "room" ? selected.id : selected?.kind === "topic" ? selected.group : undefined;
  const { data: desk, error: deskError } = useDesk(signedIn ? space : null, group);
  const signOut = useSignOut();

  // the first room, once the space is read; a room that went away sends the page back to it
  useEffect(() => {
    if (!desk) return;
    const gone =
      (selected?.kind === "room" && !desk.rooms.some((r) => r.id === selected.id)) ||
      (selected?.kind === "topic" && !desk.rooms.some((r) => r.id === selected.group));
    if (!selected || gone) {
      const first = [...desk.rooms].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.at ?? 0) - (a.at ?? 0))[0];
      setSelected(first ? { kind: "room", id: first.id } : null);
    }
  }, [desk, selected]);
  useEffect(() => setSelected(null), [space]);

  const header = (
    <AppPageHeader
      icon={<UsersRound className="h-4 w-4" strokeWidth={1.5} />}
      title={t("team.title")}
      subtitle={signedIn ? t("team.subtitle", { login: person!.login }) : t("team.subtitleOut")}
      actions={
        signedIn && (
          <div className="flex items-center gap-1.5">
            {spaces && spaces.length > 1 && space && (
              <Select value={space} onValueChange={setSpace}>
                <SelectTrigger className="h-8 w-[180px]" aria-label={t("team.space")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spaces.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {space && (
              <Button
                variant="quiet"
                size="icon-compact"
                title={t("team.openOnSite")}
                aria-label={t("team.openOnSite")}
                onClick={() => openOnSite(`/spaces/${encodeURIComponent(space)}/chat`)}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            )}
            <Button
              variant="quiet"
              size="icon-compact"
              title={t("team.signOut")}
              aria-label={t("team.signOut")}
              onClick={() => signOut.mutate()}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        )
      }
    />
  );

  if (isPending) return header;
  if (!signedIn || (meError instanceof TeamError && meError.signedOut)) {
    return (
      <>
        {header}
        <SignIn site={person?.site ?? ""} />
      </>
    );
  }
  if (me && !me.spaces.length) {
    return (
      <>
        {header}
        <div id="main-content" className="mx-auto mt-16 max-w-[460px] px-6">
          <h2 className="text-[18px] font-semibold text-fg-1">{t("team.none.title")}</h2>
          <p className="mt-2 text-body text-fg-2">{t("team.none.body")}</p>
          {me.invitations.length > 0 && (
            <p className="mt-3 text-body text-fg-2">{t("team.none.invited", { spaces: me.invitations.map((i) => i.login).join(", ") })}</p>
          )}
          <Button className="mt-4" variant="neutral" size="regular" onClick={() => openOnSite("/spaces/new")}>
            {t("team.none.create")}
          </Button>
        </div>
      </>
    );
  }
  const failed = meError ?? deskError;
  return (
    <>
      {header}
      {desk && (
        <div className="shrink-0 border-b border-border px-5">
          <PageTabs
            aria-label={t("team.sections")}
            size="sm"
            value={section}
            onValueChange={setSection}
            items={[
              { value: "chat", label: t("team.section.chat") },
              { value: "files", label: t("team.section.files") },
              { value: "ops", label: t("team.section.ops") },
              {
                value: "personal",
                label: desk.pending_personal ? `${t("team.section.personal")} · ${desk.pending_personal}` : t("team.section.personal"),
              },
            ]}
          />
        </div>
      )}
      <div id="main-content" className="flex min-h-0 flex-1">
        {failed && !desk ? (
          <p className="p-6 text-body text-danger" role="alert">
            {String((failed as Error).message)}
          </p>
        ) : !desk ? (
          <p className="p-6 text-body text-fg-3">{t("team.loading")}</p>
        ) : section !== "chat" ? (
          section === "files" ? (
            <Files desk={desk} />
          ) : section === "ops" ? (
            <Ops desk={desk} />
          ) : (
            <Personal desk={desk} />
          )
        ) : (
          <>
            <RoomList desk={desk} selected={selected} onSelect={setSelected} />
            {selected?.kind === "direct" ? (
              <DirectView key={selected.login} desk={desk} login={selected.login} />
            ) : selected ? (
              <>
                <RoomView key={`${selected.kind}-${selected.id}`} desk={desk} selection={selected} onSelect={setSelected} />
                {selected.kind === "room" && <RoomInfo desk={desk} group={selected.id} />}
              </>
            ) : (
              <p className="p-6 text-body text-fg-3">{t("team.room.none")}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}
