import { http, HttpResponse } from "msw";
import type { Desk, Message, PersonalChat, StandbyStatus, TeamAnswer } from "@/lib/api/team";
import { server } from "./server";

const TAURI = "http://tauri.local";
const SITE = "https://shoal.example";

/** A message of a room: by ada, now, saying nothing in particular */
export const aMessage = (id: number, over: Partial<Message> = {}): Message => ({
  id,
  by: "ada",
  agent: false,
  agent_enabled: false,
  text: `message ${id}`,
  created_at: Date.now() - 60_000,
  reply_to: null,
  topic_id: null,
  personal_owner: null,
  images: null,
  files: null,
  model: null,
  quoted: null,
  decision: false,
  asker: null,
  forwarded_from: null,
  source_group: null,
  source_author: null,
  reference_ids: [],
  reactions: [],
  deliveries: [],
  ...over,
});

/** The lab space as ada reads it: one room, one agent of hers listening, one teammate */
export const aDesk = (over: Partial<Desk> = {}): Desk => ({
  version: "v1",
  space: { login: "lab", role: "admin", stopped: false, avatar_url: "" },
  me: { login: "ada", person: true },
  rooms: [
    {
      id: 7,
      name: "general",
      context: "Where the lab talks",
      pinned: false,
      private: false,
      members: null,
      agent_ids: null,
      project: null,
      latest: 2,
      at: Date.now() - 60_000,
      sender: "ada",
      preview: "message 2",
      personal_owner: null,
    },
  ],
  topics: [],
  agents: [
    {
      id: 31,
      login: "ada-claude",
      display_name: "Ada's Claude",
      owner: "ada",
      bio: "",
      guest: false,
      avatar_url: "",
      listener: { state: "listening", label: "Listening", trust: "read-only", title: "" },
    },
  ],
  people: [
    { login: "ada", role: "admin", display_name: "Ada", avatar_url: "" },
    { login: "grace", role: "member", display_name: "Grace", avatar_url: "" },
  ],
  projects: [],
  conversations: { direct: [], personal: [] },
  pending_personal: 0,
  ...over,
});

const ok = <T,>(json: T, status = 200): TeamAnswer<T> => ({ status, json, text: null, location: null });

/**
 * A stand-in for the shell's person and their team spaces: who is signed in (`login`, null while nobody is), what the
 * space and its room hold, and every command the page sent (`calls`), with the requests it asked of the site
 * (`asked`).
 */
export function fakeTeam(start: { login?: string | null; desk?: Desk; messages?: Message[] } = {}) {
  const backend = {
    login: start.login === undefined ? "ada" : start.login,
    desk: start.desk ?? aDesk(),
    messages: start.messages ?? [aMessage(1), aMessage(2)],
    delivery: false,
    standby: null as StandbyStatus | null,
    signIn: "pending" as "pending" | "approved",
    stopped: false,
    forms: [] as [string, string][][],
    direct: [] as { id: number; user: string; user_kind: string; text: string; created_at: number }[],
    personal: {
      self: true,
      owner: "ada",
      enabled: true,
      client: "claude-code",
      status: "online",
      waiting: [
        { id: 5, asker: "grace", question: "When is the review?", created_at: Date.now(), deadline: 0, quote: null, answer: null, generated: false, memory_id: null, working: false, waiting: true },
      ],
      answered: [],
      memories: [],
      instructions: { profile: "", handoff: "", allow_chat: true },
      agents: [],
    } as PersonalChat,
    calls: [] as [command: string, args: any][],
    asked: [] as { method: string; path: string; json: any }[],
    sent: (command: string) => backend.calls.filter(([n]) => n === command).map(([, a]) => a),
  };
  const answer = (command: string, work: (args: any) => unknown) =>
    http.post(`${TAURI}/${command}`, async ({ request }) => {
      const args = await request.json().catch(() => ({}));
      backend.calls.push([command, args]);
      return HttpResponse.json((work(args) ?? null) as never);
    });
  const site = (ask: { method: string; path: string; json: any; form?: [string, string][] }): TeamAnswer => {
    backend.asked.push(ask);
    if (!backend.login) return { status: 401, json: { signed_out: true }, text: null, location: null };
    const path = ask.path.split("?")[0];
    if (path === "/api/desktop/me")
      return ok({ login: backend.login, avatar_url: "", html_url: `${SITE}/${backend.login}`, spaces: [{ login: "lab", description: "", role: "admin", avatar_url: "" }], invitations: [] });
    if (path === "/api/spaces/lab/desk") return ok(backend.desk);
    if (path === "/api/spaces/lab/groups/7/messages" && ask.method === "GET")
      return ok({ restricted: false, thread: null, more: false, messages: backend.messages });
    if (path === "/api/spaces/lab/groups/7/messages" && ask.method === "POST") {
      const id = backend.messages.length + 1;
      backend.messages = [...backend.messages, aMessage(id, { text: ask.json.text, decision: !!ask.json.decision })];
      return ok({ id }, 201);
    }
    if (/^\/api\/spaces\/lab\/groups\/7\/messages\/\d+\/reaction$/.test(path)) return ok({ ok: true });
    if (path === "/api/spaces/lab/groups/7/settings") return ok({ id: 7, ...ask.json });
    if (path === "/channels/api/channels/@grace/messages" && ask.method === "POST") {
      const m = { id: backend.direct.length + 1, user: "ada", user_kind: "human", text: ask.json.text, created_at: Date.now() };
      backend.direct.push(m);
      return ok(m, 201);
    }
    // a conversation nobody started is a 404, as the channels answer it
    if (path === "/channels/api/channels/@grace/messages")
      return backend.direct.length ? ok(backend.direct) : { status: 404, json: { message: "You have no direct messages with grace yet." }, text: null, location: null };
    if (path.startsWith("/channels/api/channels/@")) return ok([]);
    if (path === "/api/spaces/lab/team-files" && ask.method === "GET") {
      const q = new URLSearchParams(ask.path.split("?")[1] ?? "");
      if (q.has("name")) return ok({ name: q.get("name"), sha: "s1", encoding: "base64", content: btoa("# Plan\n\nShip on Friday") });
      return ok({ sha: "s1", folders: ["notes"], files: [{ name: "plan.md", size: 2048, url: "" }], context: null, readonly: [] });
    }
    if (path === "/api/spaces/lab/team-files" && ask.method === "POST") return ok({ name: ask.json.name ?? ask.json.folder, sha: "s2" }, 201);
    if (path === "/api/spaces/lab/health")
      return ok({
        stopped: backend.stopped,
        agents: [{ name: "ada-claude", last: Date.now(), active: 1, waiting: 0, queued: 0, idle: false, running: false, working: true, claims: [] }],
        routes: [],
      });
    if (path === "/api/spaces/lab/control" && ask.method === "GET") return ok({ stopped: backend.stopped, receipts: [], held: null });
    if (path === "/api/spaces/lab/control") {
      backend.stopped = ask.json.action === "stop";
      return ok({ stopped: backend.stopped, receipts: [], held: null });
    }
    if (path === "/api/spaces/lab/personal/ada") return ok(backend.personal);
    if (path === "/spaces/lab/personal/ada" && ask.method === "POST") {
      backend.forms.push((ask as unknown as { form: [string, string][] }).form);
      return { status: 200, json: null, text: "", location: "/spaces/lab/personal/ada" };
    }
    return { status: 404, json: { message: "Not found." }, text: null, location: null };
  };
  server.use(
    answer("shoal_person", () => ({ site: SITE, login: backend.login })),
    answer("shoal_person_sign_in", () => ({ userCode: "WXYZ-1234", verificationUri: `${SITE}/desktop/WXYZ-1234`, expiresIn: 900 })),
    answer("shoal_person_sign_in_poll", () => {
      if (backend.signIn !== "approved") return { state: "pending" };
      backend.login = "ada";
      return { state: "approved", login: "ada" };
    }),
    answer("shoal_person_sign_out", () => {
      backend.login = null;
    }),
    answer("shoal_team_request", ({ ask }) => site(ask)),
    answer("shoal_team_url", ({ path }) => `${SITE}${path}`),
    answer("shoal_team_blob", () => "data:image/png;base64,UE5H"),
    answer("shoal_team_delivery", () => backend.delivery),
    answer("shoal_set_team_delivery", ({ on }) => (backend.delivery = on)),
    answer("shoal_standby", ({ action }) => {
      if (action === "on") backend.standby = { ...aStandby(), running: true };
      if (action === "off") backend.standby = { ...aStandby(), running: false };
      return backend.standby ?? aStandby();
    }),
    answer("shoal_link", () => ({
      site: SITE,
      device: "studio",
      operator: null,
      agents: [{ login: "ada-claude", app: "claude", client: "Claude Code", kit: "claude-code", workspace: null, key: true }],
    })),
    answer("open_external", () => null),
  );
  return backend;
}

export const aStandby = (): StandbyStatus => ({
  name: "ada-claude",
  space: "lab",
  online: false,
  running: false,
  pid: null,
  started_at: null,
  client: "claude-code",
  trust: "read-only",
  busy: null,
  current: null,
  prompt: null,
  queued: 0,
  sessions: { uploaded: 0, mapped: 0 },
  last_error: null,
  service: null,
  here: true,
});
