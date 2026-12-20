import { CheckCircle2, CircleAlert, CornerUpLeft, Gavel, Loader2, MessageSquarePlus, Paperclip, Play, SmilePlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { SessionMarkdown } from "@/components/sessions/reader/SessionMarkdown";
import { Button } from "@/components/ui/button";
import { spacePath, type Delivery, type Desk, type Message as M } from "@/lib/api/team";
import { cn } from "@/lib/utils";
import { useBlob } from "./hooks";
import { clock, Face, nameOf, openOnSite, showMentions } from "./parts";

const QUICK = ["👍", "✅", "👀", "🎉", "❤️"];

/** Where a request to an agent stands: queued, delivered, started, failed, done */
function stateOf(d: Delivery) {
  if (d.listener_failed_at) return "failed";
  if (d.completed_at) return "completed";
  if (d.started_at) return "started";
  if (d.received_at) return "delivered";
  return "queued";
}

function DeliveryLine({ d, desk, decision }: { d: Delivery; desk: Desk; decision: boolean }) {
  const { t } = useTranslation();
  const state = stateOf(d);
  const icon =
    state === "failed" ? (
      <CircleAlert className="h-3.5 w-3.5 text-danger" />
    ) : state === "completed" ? (
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
    ) : state === "started" ? (
      <Play className="h-3.5 w-3.5 text-action-text" />
    ) : state === "delivered" ? (
      <Loader2 className="h-3.5 w-3.5 animate-spin text-fg-3" />
    ) : (
      <span className="inline-flex gap-0.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <i key={i} className="h-1 w-1 animate-pulse rounded-full bg-fg-3" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </span>
    );
  const note = d.waiting ? t("team.delivery.waiting") : d.delegated ? t("team.delivery.delegated") : d.replied ? t("team.delivery.replied") : null;
  const label = decision ? (d.received_at ? t("team.delivery.synced") : t("team.delivery.pendingSync")) : t(`team.delivery.${state}`);
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-fg-3" title={[d.listener_model, d.listener_error].filter(Boolean).join(" · ")}>
      {icon}
      <span>
        {nameOf(desk, d.name)} · {label}
        {note && state !== "completed" && state !== "failed" ? ` · ${note}` : ""}
      </span>
    </span>
  );
}

function Picture({ space, id }: { space: string; id: number }) {
  const { data, isError } = useBlob(`${spacePath(space)}/chat-images/${id}`);
  if (isError) return null;
  return data ? (
    <img src={data} alt="" className="max-h-64 max-w-[320px] rounded-lg border border-border object-contain" />
  ) : (
    <div className="h-32 w-48 animate-pulse rounded-lg bg-subtle" />
  );
}

/**
 * One message of a room: who, when, the words (Markdown, with `@login` shown by name), its pictures and files, what it
 * answers, its reactions, and, for a request to agents, where each delivery stands.
 */
export function MessageItem({
  m,
  desk,
  canAct,
  replyTo,
  onReply,
  onReact,
  onTopic,
  hasTopic,
}: {
  m: M;
  desk: Desk;
  canAct: boolean;
  replyTo?: M;
  onReply: (m: M) => void;
  onReact: (m: M, emoji: string, active: boolean) => void;
  onTopic: (m: M) => void;
  hasTopic: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [picking, setPicking] = useState(false);
  const space = desk.space.login;
  const me = desk.me.login;
  const shown = m.personal_owner ? `${nameOf(desk, m.personal_owner)} · Personal AI` : nameOf(desk, m.by);
  return (
    <article id={`m-${m.id}`} className="group relative flex gap-3 rounded-lg px-3 py-2 hover:bg-subtle/50" aria-label={`${shown} ${clock(m.created_at, i18n.language)}`}>
      <Face login={m.personal_owner ?? m.by} agent={m.agent} size={32} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <header className="flex items-baseline gap-2">
          <span className="truncate text-body font-semibold text-fg-1">{shown}</span>
          {m.agent && m.model && <span className="truncate text-[11px] text-fg-3">{m.model}</span>}
          <time className="shrink-0 text-[11px] text-fg-3" dateTime={new Date(Number(m.created_at)).toISOString()}>
            {clock(m.created_at, i18n.language)}
          </time>
          {m.decision && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
              <Gavel className="h-3 w-3" />
              {t("team.message.decision")}
            </span>
          )}
        </header>
        {(m.quoted || replyTo) && (
          <a href={`#m-${m.reply_to}`} className="mt-1 block truncate border-s-2 border-border-strong ps-2 text-[12px] text-fg-3 hover:text-fg-2">
            {replyTo ? `${nameOf(desk, replyTo.by)}: ` : ""}
            {showMentions(m.quoted ?? replyTo?.text ?? "", desk)}
          </a>
        )}
        {m.forwarded_from && m.source_author && (
          <p className="mt-1 text-[12px] text-fg-3">{t("team.message.forwarded", { name: nameOf(desk, m.source_author) })}</p>
        )}
        <div className="mt-0.5 text-body text-fg-1 [overflow-wrap:anywhere]">
          <SessionMarkdown content={showMentions(m.text, desk)} />
        </div>
        {!!m.images?.length && (
          <div className="mt-2 flex flex-wrap gap-2">
            {m.images.map((id) => (
              <Picture key={id} space={space} id={id} />
            ))}
          </div>
        )}
        {!!m.files?.length && (
          <div className="mt-2 flex flex-wrap gap-2">
            {m.files.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => openOnSite(f.url.replace(/^https?:\/\/[^/]+/, ""))}
                className="inline-flex max-w-[280px] items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-[12px] text-fg-2 hover:bg-subtle"
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{f.name}</span>
                {f.size ? <span className="shrink-0 text-fg-3">{Math.max(1, Math.round(f.size / 1024))} KB</span> : null}
              </button>
            ))}
          </div>
        )}
        {m.reactions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {m.reactions.map((r) => {
              const mine = r.names.includes(me);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  disabled={!canAct}
                  aria-pressed={mine}
                  title={r.names.map((n) => nameOf(desk, n)).join(", ")}
                  onClick={() => onReact(m, r.emoji, !mine)}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[12px]",
                    mine ? "border-action/50 bg-action/10 text-fg-1" : "border-border text-fg-2 hover:bg-subtle",
                  )}
                >
                  <span>{r.emoji}</span>
                  <span>{r.names.length}</span>
                </button>
              );
            })}
          </div>
        )}
        {m.deliveries.length > 0 && (
          <div className="mt-1.5 flex flex-col gap-0.5">
            {m.deliveries.map((d) => (
              <DeliveryLine key={d.name} d={d} desk={desk} decision={m.decision} />
            ))}
          </div>
        )}
      </div>
      {canAct && (
        <div className="absolute -top-3 end-3 hidden items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5 shadow-sm group-focus-within:flex group-hover:flex">
          <Button variant="quiet" size="icon-compact" title={t("team.message.reply")} aria-label={t("team.message.reply")} onClick={() => onReply(m)}>
            <CornerUpLeft className="h-3.5 w-3.5" />
          </Button>
          <Button variant="quiet" size="icon-compact" title={t("team.message.react")} aria-label={t("team.message.react")} onClick={() => setPicking((v) => !v)}>
            <SmilePlus className="h-3.5 w-3.5" />
          </Button>
          {!hasTopic && (
            <Button variant="quiet" size="icon-compact" title={t("team.message.topic")} aria-label={t("team.message.topic")} onClick={() => onTopic(m)}>
              <MessageSquarePlus className="h-3.5 w-3.5" />
            </Button>
          )}
          {picking &&
            QUICK.map((e) => (
              <button
                key={e}
                type="button"
                className="h-7 w-7 rounded-md text-[15px] hover:bg-subtle"
                onClick={() => {
                  setPicking(false);
                  onReact(m, e, !m.reactions.find((r) => r.emoji === e)?.names.includes(me));
                }}
              >
                {e}
              </button>
            ))}
        </div>
      )}
    </article>
  );
}
