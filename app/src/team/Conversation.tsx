import { CheckCircle2, ExternalLink, Hash, Lock, MessageSquareText, RotateCcw, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { SessionMarkdown } from "@/components/sessions/reader/SessionMarkdown";
import { Button } from "@/components/ui/button";
import { teamApi, type Desk, type Message } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { AskText } from "./AskText";
import { Composer } from "./Composer";
import { earlier, useDirect, useFeed, useReact, useSend, useTeamAction } from "./hooks";
import { MessageItem } from "./Message";
import { clock, Face, isAgent, nameOf, openOnSite } from "./parts";
import type { Selection } from "./RoomList";

/** Keeps a list scrolled to its end while it was at its end, as new messages arrive */
function useStick(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [dep]);
  const onScroll = () => {
    const el = ref.current;
    if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  return { ref, onScroll };
}

function Head({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-border px-4">
      {icon}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-body font-semibold text-fg-1">{title}</h2>
        {sub && <p className="truncate text-[11px] text-fg-3">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/**
 * A room, or one topic of it: its messages, newest at the foot, and the composer. A topic is the thread its first
 * message started; a person can name it as a subgroup, give it a lead agent, close it with a conclusion, or reopen it.
 */
export function RoomView({ desk, selection, onSelect }: { desk: Desk; selection: Extract<Selection, { kind: "room" | "topic" }>; onSelect: (s: Selection) => void }) {
  const { t } = useTranslation();
  const space = desk.space.login;
  const group = selection.kind === "room" ? selection.id : selection.group;
  const thread = selection.kind === "topic" ? selection.id : undefined;
  const room = desk.rooms.find((r) => r.id === group);
  const topic = thread ? desk.topics.find((x) => x.id === thread) : undefined;
  const { data: feed, isPending, error } = useFeed(space, group, thread);
  const [older, setOlder] = useState<Message[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  useEffect(() => {
    setOlder([]);
    setMore(null);
    setReplyTo(null);
  }, [group, thread]);
  const send = useSend(space, group);
  const react = useReact(space, group);
  const startTopic = useTeamAction(space, (m: Message) => teamApi.topicStart(space, group, m.id));
  const act = useTeamAction(space, (b: Parameters<typeof teamApi.topicAct>[2]) => teamApi.topicAct(space, thread!, b));
  const messages = useMemo(() => {
    const seen = new Set<number>();
    return [...older, ...(feed?.messages ?? [])].filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  }, [older, feed]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const topicRoots = useMemo(() => new Set(desk.topics.map((x) => x.id)), [desk.topics]);
  const { ref, onScroll } = useStick(messages.length ? messages[messages.length - 1].id : 0);
  const canAct = desk.me.person && !feed?.restricted && !desk.space.stopped;
  const hasMore = more ?? feed?.more ?? false;

  const loadEarlier = async () => {
    const first = messages[0];
    if (!first) return;
    const page = await earlier(space, group, first.id);
    setOlder((o) => [...page.messages, ...o]);
    setMore(page.more);
  };
  const fail = (e: unknown) => toast.error(String((e as Error).message ?? e));
  const [asking, setAsking] = useState<"promote" | "close" | null>(null);

  if (!room) return <p className="p-6 text-body text-fg-3">{t("team.room.gone")}</p>;
  const members = room.members?.length ?? desk.people.length;
  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label={topic ? topic.subgroup ?? topic.title : room.name}>
      {topic ? (
        <Head
          icon={<MessageSquareText className="h-4 w-4 text-fg-3" />}
          title={topic.subgroup ?? topic.title}
          sub={[room.name, topic.lead ? t("team.topic.lead", { name: nameOf(desk, topic.lead) }) : null, topic.closed_at ? t("team.topic.closed") : null]
            .filter(Boolean)
            .join(" · ")}
        >
          {canAct && !topic.closed_at && !topic.subgroup && (
            <Button
              variant="neutral"
              size="compact"
              onClick={() => setAsking("promote")}
            >
              {t("team.topic.promote")}
            </Button>
          )}
          {canAct && !topic.closed_at && (
            <Button
              variant="neutral"
              size="compact"
              onClick={() => setAsking("close")}
            >
              <CheckCircle2 className="me-1 h-3.5 w-3.5" />
              {t("team.topic.close")}
            </Button>
          )}
          {canAct && topic.closed_at && (
            <Button variant="neutral" size="compact" onClick={() => act.mutate({ action: "reopen" }, { onError: fail })}>
              <RotateCcw className="me-1 h-3.5 w-3.5" />
              {t("team.topic.reopen")}
            </Button>
          )}
          <Button variant="quiet" size="compact" onClick={() => onSelect({ kind: "room", id: group })}>
            {t("team.topic.back")}
          </Button>
        </Head>
      ) : (
        <Head
          icon={room.private ? <Lock className="h-4 w-4 text-fg-3" /> : <Hash className="h-4 w-4 text-fg-3" />}
          title={room.name}
          sub={room.context || undefined}
        >
          <span className="inline-flex items-center gap-1 text-[12px] text-fg-3" title={t("team.room.members")}>
            <Users className="h-3.5 w-3.5" />
            {members}
          </span>
          <Button
            variant="quiet"
            size="icon-compact"
            title={t("team.room.openOnSite")}
            aria-label={t("team.room.openOnSite")}
            onClick={() => openOnSite(`/spaces/${encodeURIComponent(space)}/chat?group=${group}`)}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </Head>
      )}
      {topic?.summary && (
        <div className="border-b border-border bg-subtle/50 px-4 py-2 text-[12px] text-fg-2">
          <span className="font-medium">{t("team.topic.conclusion")}</span> {topic.summary}
        </div>
      )}
      <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto py-3" role="log" aria-live="polite">
        {hasMore && (
          <div className="mb-2 text-center">
            <Button variant="quiet" size="compact" onClick={() => loadEarlier().catch(fail)}>
              {t("team.room.earlier")}
            </Button>
          </div>
        )}
        {isPending && <p className="px-6 text-body text-fg-3">{t("team.loading")}</p>}
        {error && <p className="px-6 text-body text-danger">{String((error as Error).message)}</p>}
        {feed?.restricted && <p className="px-6 text-body text-fg-3">{t("team.room.restricted")}</p>}
        {!isPending && !messages.length && !feed?.restricted && <p className="px-6 text-body text-fg-3">{t("team.room.first")}</p>}
        {messages.map((m) => (
          <MessageItem
            key={m.id}
            m={m}
            desk={desk}
            canAct={!!canAct}
            replyTo={m.reply_to ? byId.get(m.reply_to) : undefined}
            hasTopic={!!thread || topicRoots.has(m.id) || !!m.topic_id}
            onReply={setReplyTo}
            onReact={(msg, emoji, active) => react.mutate({ message: msg.id, emoji, active }, { onError: fail })}
            onTopic={(msg) =>
              startTopic.mutate(msg, {
                onSuccess: (x) => onSelect({ kind: "topic", id: (x as { id: number }).id ?? msg.id, group }),
                onError: fail,
              })
            }
          />
        ))}
      </div>
      {canAct ? (
        <Composer
          desk={desk}
          replyTo={replyTo ?? (thread ? byId.get(thread) ?? null : null)}
          onCancelReply={() => setReplyTo(null)}
          sending={send.isPending}
          placeholder={t("team.composer.placeholder", { room: topic ? topic.subgroup ?? topic.title : room.name })}
          onSend={async (d) => {
            await send.mutateAsync({ ...d, replyTo: d.replyTo ?? thread });
            setReplyTo(null);
          }}
        />
      ) : (
        <p className="shrink-0 border-t border-border px-4 py-3 text-[12px] text-fg-3">
          {desk.space.stopped ? t("team.room.stopped") : t("team.room.readOnly")}
        </p>
      )}
      {topic && (
        <AskText
          open={asking !== null}
          title={asking === "promote" ? t("team.topic.namePrompt") : t("team.topic.conclusionPrompt")}
          initial={asking === "promote" ? topic.title.slice(0, 60) : ""}
          max={asking === "promote" ? 60 : 120}
          allowEmpty={asking === "close"}
          confirm={asking === "promote" ? t("team.topic.promote") : t("team.topic.close")}
          onCancel={() => setAsking(null)}
          onAnswer={(text) => {
            const what = asking;
            setAsking(null);
            if (what === "promote") act.mutate({ action: "promote", name: text }, { onError: fail });
            else act.mutate({ action: "close", conclusion: text }, { onError: fail });
          }}
        />
      )}
    </section>
  );
}

/** A direct conversation with a person or an agent of the space, as the site's channels keep it */
export function DirectView({ desk, login }: { desk: Desk; login: string }) {
  const { t, i18n } = useTranslation();
  const { data, isPending, error, refetch } = useDirect(login);
  const [sending, setSending] = useState(false);
  const lines = data ?? [];
  const { ref, onScroll } = useStick(lines.length ? lines[lines.length - 1].id : 0);
  const agent = isAgent(desk, login);
  const info = desk.agents.find((a) => a.login === login);
  useEffect(() => {
    if (lines.length) void teamApi.directRead(login).catch(() => {});
  }, [login, lines.length]);
  const notFound = error && /404|not found/i.test(String((error as Error).message));
  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label={nameOf(desk, login)}>
      <Head
        icon={<Face login={login} agent={agent} size={24} />}
        title={nameOf(desk, login)}
        sub={info ? [info.listener?.label ?? t("team.list.autoOff"), info.bio].filter(Boolean).join(" · ") : `@${login}`}
      />
      <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-2 py-3" role="log" aria-live="polite">
        {isPending && <p className="px-4 text-body text-fg-3">{t("team.loading")}</p>}
        {(notFound || (!isPending && !lines.length)) && <p className="px-4 text-body text-fg-3">{t("team.direct.first", { name: nameOf(desk, login) })}</p>}
        {error && !notFound && <p className="px-4 text-body text-danger">{String((error as Error).message)}</p>}
        {lines.map((m) => (
          <article key={m.id} className="flex gap-3 rounded-lg px-3 py-2 hover:bg-subtle/50">
            <Face login={m.user} agent={m.user_kind === "agent"} size={28} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <header className="flex items-baseline gap-2">
                <span className="text-body font-semibold text-fg-1">{nameOf(desk, m.user)}</span>
                <time className="text-[11px] text-fg-3">{clock(m.created_at, i18n.language)}</time>
              </header>
              {m.deleted ? (
                <p className="text-body italic text-fg-3">{t("team.direct.deleted")}</p>
              ) : (
                <div className="text-body text-fg-1 [overflow-wrap:anywhere]">
                  <SessionMarkdown content={m.text ?? ""} />
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      <Composer
        desk={desk}
        allowDecision={false}
        allowFiles={false}
        sending={sending}
        placeholder={t("team.direct.placeholder", { name: nameOf(desk, login) })}
        onSend={async (d) => {
          setSending(true);
          try {
            await teamApi.directSend(login, d.text);
            await refetch();
          } finally {
            setSending(false);
          }
        }}
      />
    </section>
  );
}
