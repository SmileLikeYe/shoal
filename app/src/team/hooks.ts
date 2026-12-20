import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { teamApi, TeamError, type Desk, type Feed, type SignInAsked } from "@/lib/api/team";

/** How often the open space is asked whether anything it shows changed; the site answers `{version}` while not. */
export const DESK_POLL_MS = 2000;
/** While the window is hidden, much less often */
export const DESK_IDLE_MS = 15000;

export const personKey = ["team", "person"] as const;
export const meKey = ["team", "me"] as const;
const deskKey = (space: string) => ["team", "desk", space] as const;
const feedKey = (space: string, group: number, thread?: number) => ["team", "feed", space, group, thread ?? 0] as const;

/** Who the app is signed in as on this computer's site */
export function usePerson() {
  return useQuery({ queryKey: personKey, queryFn: teamApi.person, staleTime: 60_000 });
}

/** The person and their team spaces; a session the site ended sends the page back to signing in */
export function useMe(enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: meKey,
    queryFn: async () => {
      try {
        return await teamApi.me();
      } catch (e) {
        if (e instanceof TeamError && e.signedOut) qc.invalidateQueries({ queryKey: personKey });
        throw e;
      }
    },
    enabled,
    staleTime: 60_000,
    retry: (n, e) => !(e instanceof TeamError && e.status < 500) && n < 2,
  });
}

/**
 * Signing the app in as its person: a code to show, then asking every few seconds whether it was approved in the
 * browser. `start` asks for a code; the hook stops asking once it is answered or lapses.
 */
export function useSignIn() {
  const qc = useQueryClient();
  const [asked, setAsked] = useState<SignInAsked | null>(null);
  const [state, setState] = useState<"idle" | "waiting" | "declined" | "lapsed" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!asked) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      try {
        const a = await teamApi.signInPoll();
        if (stop) return;
        if (a.state === "pending") return void setTimeout(tick, 3000);
        setAsked(null);
        if (a.state === "approved") {
          setState("idle");
          await qc.invalidateQueries({ queryKey: ["team"] });
        } else setState(a.state);
      } catch (e) {
        setAsked(null);
        setState("failed");
        setError(String(e));
      }
    };
    const first = setTimeout(tick, 3000);
    return () => {
      stop = true;
      clearTimeout(first);
    };
  }, [asked, qc]);
  const start = async () => {
    setError(null);
    try {
      const a = await teamApi.signIn();
      setAsked(a);
      setState("waiting");
      return a;
    } catch (e) {
      setState("failed");
      setError(String(e));
      return null;
    }
  };
  const cancel = () => {
    setAsked(null);
    setState("idle");
  };
  return { asked, state, error, start, cancel };
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: teamApi.signOut,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team"] }),
  });
}

function useVisible() {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  useEffect(() => {
    const on = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return visible;
}

/**
 * One space as one reading (`GET /api/spaces/:space/desk`), asked again every couple of seconds with the version
 * it has: the site answers the version alone while nothing changed, and the whole reading when something did.
 */
export function useDesk(space: string | null, group?: number) {
  const qc = useQueryClient();
  const visible = useVisible();
  const last = useRef<Desk | null>(null);
  useEffect(() => {
    last.current = null;
  }, [space, group]);
  return useQuery({
    queryKey: space ? [...deskKey(space), group ?? 0] : ["team", "desk", "none"],
    enabled: !!space,
    queryFn: async () => {
      const kept = last.current;
      const read = await teamApi.desk(space!, group, kept?.version);
      if ("rooms" in read) {
        // something changed: the open room's messages are read again too
        if (kept && group) qc.invalidateQueries({ queryKey: ["team", "feed", space!, group] });
        last.current = read as Desk;
        return read as Desk;
      }
      return kept!;
    },
    refetchInterval: visible ? DESK_POLL_MS : DESK_IDLE_MS,
    retry: (n, e) => !(e instanceof TeamError && e.status < 500) && n < 2,
    // another room of the same space: what was shown stays until its reading comes
    placeholderData: (previous) => (previous?.space.login === space ? previous : undefined),
  });
}

/** A room's last fifty messages (or one thread of it) */
export function useFeed(space: string | null, group: number | null, thread?: number) {
  return useQuery<Feed>({
    queryKey: space && group ? feedKey(space, group, thread) : ["team", "feed", "none"],
    enabled: !!space && !!group,
    queryFn: () => teamApi.feed(space!, group!, { thread }),
    staleTime: 1000,
  });
}

/** Earlier messages, a page at a time, before the first one shown */
export async function earlier(space: string, group: number, before: number) {
  return teamApi.feed(space, group, { before });
}

/** Sends a message and reads the room again at once */
export function useSend(space: string, group: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (m: { text: string; replyTo?: number; decision?: boolean; files?: string[]; context?: number[] }) =>
      m.files?.length
        ? teamApi.sendWithFiles(space, group, m.text, m.files, m.replyTo)
        : teamApi.send(space, group, { text: m.text, reply_to: m.replyTo, decision: m.decision || undefined, context: m.context }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team", "feed", space, group] });
      qc.invalidateQueries({ queryKey: deskKey(space) });
    },
  });
}

export function useReact(space: string, group: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (r: { message: number; emoji: string; active: boolean }) => teamApi.react(space, group, r.message, r.emoji, r.active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team", "feed", space, group] }),
  });
}

/** Any action of the space that changes what the desk shows: the desk and the room are read again after it */
export function useTeamAction<A>(space: string, act: (a: A) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: act,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: deskKey(space) });
      qc.invalidateQueries({ queryKey: ["team", "feed", space] });
    },
  });
}

/** A picture of the space, fetched through the shell once and kept */
export function useBlob(path: string | null) {
  return useQuery({
    queryKey: ["team", "blob", path],
    enabled: !!path,
    queryFn: () => teamApi.blob(path!),
    staleTime: Infinity,
    gcTime: 10 * 60_000,
  });
}

/** A direct conversation, read again every few seconds while it is open */
export function useDirect(login: string | null) {
  const visible = useVisible();
  return useQuery({
    queryKey: ["team", "direct", login],
    enabled: !!login,
    // a conversation nobody started yet is empty, not an error: the first message starts it
    queryFn: () =>
      teamApi.direct(login!).catch((e: unknown) => {
        if (e instanceof TeamError && e.status === 404) return [];
        throw e;
      }),
    refetchInterval: visible ? 3000 : 20000,
  });
}
