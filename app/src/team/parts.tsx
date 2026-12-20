import { Bot } from "lucide-react";
import type { ReactNode } from "react";

import { settingsApi } from "@/lib/api/settings";
import { teamApi, type Desk } from "@/lib/api/team";
import { cn } from "@/lib/utils";

/** A login's own hue, the same on every screen */
function hue(login: string) {
  let h = 0;
  for (const c of login) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/**
 * A person (round) or an agent (rounded square), drawn here from the login: the app asks the site for nothing to
 * show a face.
 */
export function Face({ login, agent = false, size = 28, className }: { login: string; agent?: boolean; size?: number; className?: string }) {
  const letter = (login.replace(/^[^a-z0-9]+/i, "")[0] ?? "?").toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center font-semibold text-white",
        agent ? "rounded-[6px]" : "rounded-full",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: `hsl(${hue(login)} 45% ${agent ? 42 : 48}%)`,
      }}
    >
      {agent ? <Bot style={{ width: size * 0.58, height: size * 0.58 }} strokeWidth={1.75} /> : letter}
    </span>
  );
}

/** The name the space shows for a login: its display name when it has one */
export function nameOf(desk: Desk | undefined, login: string) {
  const a = desk?.agents.find((x) => x.login === login);
  if (a?.display_name) return a.display_name;
  const p = desk?.people.find((x) => x.login === login);
  return p?.display_name || login;
}

export const isAgent = (desk: Desk | undefined, login: string) => !!desk?.agents.some((a) => a.login === login);

/** A time as the reader's clock says it: today's as hours, an older one with its day */
export function clock(at: number | string | null | undefined, lang: string) {
  if (at == null) return "";
  const d = new Date(typeof at === "string" ? at : Number(at));
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(lang, { month: "short", day: "numeric" });
}

/** Opens a path of the space on the site, in the person's browser */
export async function openOnSite(path: string) {
  await settingsApi.openExternal(await teamApi.url(path));
}

/** A small muted line under a heading */
export function Meta({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[12px] leading-5 text-fg-3", className)}>{children}</p>;
}

/** Turns `@login` into the name the space shows, leaving code alone */
export function showMentions(text: string, desk: Desk | undefined) {
  return text.replace(/(`{1,3})[\s\S]*?\1|(?<![\w@])@([a-z\d-]+)(\/ai)?(?![\w/-])/gi, (token, fence, login, personal) => {
    if (fence) return token;
    if (login === "all_members" || login === "所有人") return token;
    const shown = nameOf(desk, login);
    return personal ? `@${shown} · Personal AI` : `@${shown}`;
  });
}

/** The `@login` being typed at the caret, if any: what the mention picker narrows its list by */
export function mentionAt(text: string, caret: number) {
  const m = /(?:^|\s)@([\w-]*)$/.exec(text.slice(0, caret));
  return m ? { query: m[1], start: caret - m[1].length - 1 } : null;
}
