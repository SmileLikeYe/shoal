import { open } from "@tauri-apps/plugin-dialog";
import { Gavel, Paperclip, SendHorizontal, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import type { Desk, Message } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Face, mentionAt, nameOf } from "./parts";

export interface Draft {
  text: string;
  replyTo?: number;
  decision?: boolean;
  files?: string[];
}

/**
 * Where the person writes to a room: `@` opens the list of the space's agents and people (and everyone), a reply says
 * what it answers, a decision is the person's own announcement, and files from this computer go along.
 * Enter sends; Shift+Enter starts a new line.
 */
export function Composer({
  desk,
  replyTo,
  onCancelReply,
  onSend,
  sending,
  placeholder,
  allowDecision = true,
  allowFiles = true,
}: {
  desk: Desk;
  replyTo?: Message | null;
  onCancelReply?: () => void;
  onSend: (d: Draft) => Promise<unknown>;
  sending: boolean;
  placeholder: string;
  allowDecision?: boolean;
  allowFiles?: boolean;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [decision, setDecision] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null);
  const [pick, setPick] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);

  const candidates = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    const all = [
      ...desk.agents.map((a) => ({ login: a.login, shown: a.display_name || a.login, agent: true, note: a.listener?.label ?? "" })),
      ...desk.people.filter((p) => p.login !== desk.me.login).map((p) => ({ login: p.login, shown: p.display_name || p.login, agent: false, note: "" })),
      { login: "all_members", shown: t("team.composer.everyone"), agent: false, note: "" },
    ];
    return all.filter((c) => !q || c.login.toLowerCase().startsWith(q) || c.shown.toLowerCase().includes(q)).slice(0, 8);
  }, [mention, desk, t]);

  const place = (login: string) => {
    if (!mention) return;
    const before = text.slice(0, mention.start);
    const after = text.slice(box.current?.selectionStart ?? text.length);
    const next = `${before}@${login} ${after}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const at = before.length + login.length + 2;
      box.current?.setSelectionRange(at, at);
      box.current?.focus();
    });
  };

  const send = async () => {
    const words = text.trim();
    if ((!words && !files.length) || sending) return;
    try {
      await onSend({ text: words, replyTo: replyTo?.id, decision: decision || undefined, files: files.length ? files : undefined });
      setText("");
      setFiles([]);
      setDecision(false);
    } catch (e) {
      toast.error(String((e as Error).message ?? e));
    }
  };

  const attach = async () => {
    const picked = await open({ multiple: true, directory: false });
    if (!picked) return;
    setFiles((f) => [...f, ...(Array.isArray(picked) ? picked : [picked])].slice(0, 4));
  };

  return (
    <div className="shrink-0 border-t border-border px-4 pb-3 pt-2">
      {replyTo && (
        <div className="mb-1.5 flex items-center gap-2 text-[12px] text-fg-3">
          <span className="truncate">
            {t("team.composer.replying", { name: nameOf(desk, replyTo.by) })}: {replyTo.text.slice(0, 80)}
          </span>
          <Button variant="quiet" size="icon-compact" aria-label={t("team.composer.cancelReply")} onClick={onCancelReply}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      {files.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {files.map((f) => (
            <span key={f} className="inline-flex max-w-[240px] items-center gap-1 rounded-full bg-subtle px-2 py-0.5 text-[12px] text-fg-2">
              <Paperclip className="h-3 w-3" />
              <span className="truncate">{f.split(/[\\/]/).pop()}</span>
              <button type="button" aria-label={t("team.composer.removeFile")} onClick={() => setFiles((x) => x.filter((y) => y !== f))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative rounded-xl border border-border-strong bg-surface focus-within:border-action">
        {mention && candidates.length > 0 && (
          <ul role="listbox" aria-label={t("team.composer.mention")} className="absolute bottom-full start-0 z-10 mb-1 w-72 overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-lg">
            {candidates.map((c, i) => (
              <li
                key={c.login}
                role="option"
                aria-selected={i === pick}
                onMouseDown={(e) => {
                  e.preventDefault();
                  place(c.login);
                }}
                className={cn("flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-body", i === pick ? "bg-subtle" : "hover:bg-subtle/70")}
              >
                <Face login={c.login} agent={c.agent} size={20} />
                <span className="truncate text-fg-1">{c.shown}</span>
                <span className="ms-auto truncate text-[11px] text-fg-3">{c.login === "all_members" ? "" : `@${c.login}`}</span>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={box}
          value={text}
          rows={Math.min(8, Math.max(2, text.split("\n").length))}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setMention(mentionAt(e.target.value, e.target.selectionStart));
            setPick(0);
          }}
          onKeyDown={(e) => {
            if (mention && candidates.length) {
              if (e.key === "ArrowDown") return e.preventDefault(), setPick((p) => (p + 1) % candidates.length);
              if (e.key === "ArrowUp") return e.preventDefault(), setPick((p) => (p - 1 + candidates.length) % candidates.length);
              if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), place(candidates[pick].login);
              if (e.key === "Escape") return e.preventDefault(), e.stopPropagation(), setMention(null);
            }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          className="block w-full resize-none bg-transparent px-3 pt-2.5 text-body text-fg-1 outline-none placeholder:text-fg-3"
        />
        <div className="flex items-center gap-1 px-2 pb-2">
          {allowFiles && (
            <Button variant="quiet" size="icon-compact" title={t("team.composer.attach")} aria-label={t("team.composer.attach")} onClick={attach}>
              <Paperclip className="h-4 w-4" />
            </Button>
          )}
          {allowDecision && desk.me.person && (
            <Button
              variant="quiet"
              size="compact"
              aria-pressed={decision}
              title={t("team.composer.decisionHint")}
              onClick={() => setDecision((d) => !d)}
              className={cn(decision && "bg-amber-500/15 text-amber-700 dark:text-amber-300")}
            >
              <Gavel className="me-1 h-3.5 w-3.5" />
              {t("team.composer.decision")}
            </Button>
          )}
          <span className="ms-auto text-[11px] text-fg-3">{t("team.composer.keys")}</span>
          <Button variant="solid" size="compact" disabled={sending || (!text.trim() && !files.length)} onClick={() => void send()}>
            <SendHorizontal className="me-1 h-3.5 w-3.5" />
            {t("team.composer.send")}
          </Button>
        </div>
      </div>
    </div>
  );
}
