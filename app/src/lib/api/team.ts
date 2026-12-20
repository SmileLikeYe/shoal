import { invoke } from "@tauri-apps/api/core";

/**
 * A team space, as the person signed in through the app reaches it. Every request goes through the shell
 * (`shoal_link::team`), which sends it to this computer's site with the person's own session and refuses any path
 * that is not a team space's. The shapes below are the site's (`src/team-desk-api.ts`, `src/team-chat.ts` …).
 */

/** Who the app is signed in as on this computer's site, as `shoal_link::person::Person` */
export interface Person {
  site: string;
  login: string | null;
}

/** A sign-in waiting for its person: the code they approve in their browser */
export interface SignInAsked {
  userCode: string;
  verificationUri: string;
  expiresIn: number;
}

export type SignInAnswer =
  | { state: "pending" }
  | { state: "approved"; login: string }
  | { state: "declined" }
  | { state: "lapsed" };

/** One answer of the site: its status and its JSON (or text); `location` where a form sent it on */
export interface TeamAnswer<T = unknown> {
  status: number;
  json: T | null;
  text: string | null;
  location: string | null;
}

/** The site said no: its status and its own words */
export class TeamError extends Error {
  constructor(
    public status: number,
    message: string,
    public signedOut = false,
  ) {
    super(message);
  }
}

export interface Me {
  login: string;
  avatar_url: string;
  html_url: string;
  spaces: { login: string; description: string; role: string; avatar_url: string }[];
  invitations: { login: string; description: string; role: string }[];
}

export interface Room {
  id: number;
  name: string;
  context: string;
  pinned: boolean;
  private: boolean;
  members: string[] | null;
  agent_ids: number[] | null;
  project: string | null;
  latest: number;
  at: number | null;
  sender: string | null;
  personal_owner: string | null;
  preview: string | null;
}

export interface Topic {
  id: number;
  group: number;
  title: string;
  subgroup: string | null;
  lead: string | null;
  agents: string[];
  count: number;
  latest: number;
  at: number;
  preview: string;
  closed_at: number | null;
  summary: string | null;
}

export type ListenerState = "listening" | "busy" | "offline" | "disabled" | "mismatch";

export interface TeamAgent {
  id: number;
  login: string;
  display_name: string | null;
  owner: string | null;
  bio: string;
  guest: boolean;
  avatar_url: string;
  listener: { state: ListenerState; label: string; trust: string; title: string } | null;
}

export interface TeamPerson {
  login: string;
  role: string;
  display_name: string | null;
  avatar_url: string;
}

export interface Conversation {
  login: string;
  at: number;
  text: string;
  unread?: boolean;
}

export interface Desk {
  version: string;
  space: { login: string; role: string | null; stopped: boolean; avatar_url: string };
  me: { login: string; person: boolean };
  rooms: Room[];
  topics: Topic[];
  agents: TeamAgent[];
  people: TeamPerson[];
  projects: { name: string; description: string; private: boolean }[];
  conversations: { direct: Conversation[]; personal: Conversation[] } | null;
  pending_personal: number;
}

export interface Delivery {
  message_id: number;
  name: string;
  received_at: number | null;
  started_at: number | null;
  completed_at: number | null;
  completion_id: number | null;
  before_listener: boolean;
  listener_client: string | null;
  listener_model: string | null;
  listener_tokens: number | null;
  listener_error: string | null;
  listener_failed_at: number | null;
  replied: boolean | null;
  delegated: boolean | null;
  waiting: boolean | null;
}

export interface ChatFile {
  id: number;
  name: string;
  size: number;
  url: string;
  type?: string;
}

export interface Message {
  id: number;
  by: string;
  agent: boolean;
  agent_enabled: boolean;
  text: string;
  created_at: number;
  reply_to: number | null;
  topic_id: number | null;
  personal_owner: string | null;
  images: number[] | null;
  files: ChatFile[] | null;
  model: string | null;
  quoted: string | null;
  decision: boolean;
  asker: string | null;
  forwarded_from: number | null;
  source_group: number | null;
  source_author: string | null;
  reference_ids: number[];
  reactions: { emoji: string; names: string[] }[];
  deliveries: Delivery[];
}

export interface Feed {
  restricted: boolean;
  thread: number | null;
  more: boolean;
  messages: Message[];
}

/** What `shoal standby SPACE status --json` says of a listener on this computer */
export interface StandbyStatus {
  name: string;
  space: string;
  online: boolean | null;
  running: boolean;
  pid: number | null;
  started_at: number | null;
  client: string;
  trust: "read-only" | "full";
  busy: boolean | null;
  current: { type: string; id: number; since: number } | null;
  prompt: { id: number; session: string; source: string; since: number } | null;
  queued: number;
  sessions: { uploaded: number; mapped: number };
  last_error: { message: string; at: number } | null;
  service: { installed: boolean; loaded: boolean; running: boolean; pid: number | null } | null;
  here: boolean;
}

/** A folder of the team's files, as `GET /api/spaces/:space/team-files` reads it */
export interface Library {
  sha: string | null;
  folders: string[];
  files: { name: string; size: number; url: string }[];
  context: string | null;
  readonly: string[];
  storage?: { used: number; limit: number } | null;
}

/** What `GET /api/spaces/:space/health` says of the space's work */
export interface Health {
  stopped: boolean;
  agents: {
    name: string;
    last: number;
    active: number;
    waiting: number;
    queued: number;
    idle: boolean;
    running: boolean;
    working: boolean;
    claims: { project: string; issue: number; branch: string }[];
    group?: number | null;
    message?: number | null;
  }[];
  routes: { project: string; branch: string; sha: string; by: string | null; last: number; active: boolean; quiet: boolean; running: boolean }[];
}

export interface Control {
  stopped: boolean;
  at?: number;
  by?: string;
  receipts: { name: string; received_at: number | null }[];
  held: string | null;
}

/** One question to a Personal Agent, with what answered it */
export interface Exchange {
  id: number;
  asker: string;
  question: string;
  created_at: number;
  deadline: number;
  quote: string | null;
  answer: string | null;
  generated: boolean;
  memory_id: number | null;
  working: boolean;
  waiting: boolean;
}

export interface PersonalChat {
  self: boolean;
  owner: string;
  enabled: boolean;
  client: string | null;
  status: "online" | "busy" | "offline" | "off";
  /** a teammate's own questions, oldest first */
  exchanges?: Exchange[];
  /** the owner's: waiting for their reply, and answered, newest first */
  waiting?: Exchange[];
  answered?: Exchange[];
  memories?: { id: number; body: string; labels: string[]; shared: boolean; created_at: number | null; citations: number }[];
  instructions?: { profile: string; handoff: string; allow_chat: boolean };
  agents?: { id: string; login: string; client: string; model: string | null; busy: boolean; chosen: boolean }[];
}

/** A message of a direct conversation, as the channels give it (`channels/src`) */
export interface DirectMessage {
  id: number;
  user: string;
  user_kind: "human" | "agent" | string;
  owner?: string;
  text: string | null;
  images?: string[];
  files?: { name: string; size?: number; url: string }[];
  reactions?: unknown;
  created_at: string;
  deleted?: boolean;
}

async function answer<T>(promise: Promise<TeamAnswer<T>>): Promise<TeamAnswer<T>> {
  const a = await promise;
  if (a.status === 401) {
    const said = (a.json as { message?: string } | null)?.message;
    throw new TeamError(401, said ?? "signed out", true);
  }
  return a;
}

/** The body of a success, or the site's refusal as a [`TeamError`] */
async function ok<T>(promise: Promise<TeamAnswer<T>>): Promise<T> {
  const a = await answer(promise);
  if (a.status >= 400) {
    const said = (a.json as { message?: string } | null)?.message ?? a.text ?? `${a.status}`;
    throw new TeamError(a.status, said);
  }
  return a.json as T;
}

const request = <T>(method: string, path: string, json?: unknown, form?: [string, string][]) =>
  invoke<TeamAnswer<T>>("shoal_team_request", { ask: { method, path, json: json ?? null, form: form ?? null } });

const enc = encodeURIComponent;
export const spacePath = (space: string) => `/api/spaces/${enc(space)}`;

export const teamApi = {
  person: () => invoke<Person>("shoal_person"),
  signIn: () => invoke<SignInAsked>("shoal_person_sign_in"),
  signInPoll: () => invoke<SignInAnswer>("shoal_person_sign_in_poll"),
  signOut: () => invoke<void>("shoal_person_sign_out"),
  /** The site's address for a team space path, to open in the browser */
  url: (path: string) => invoke<string>("shoal_team_url", { path }),
  /** A picture or file of the space as a `data:` URL */
  blob: (path: string) => invoke<string>("shoal_team_blob", { path }),

  get: <T>(path: string) => ok<T>(request<T>("GET", path)),
  post: <T>(path: string, json?: unknown) => ok<T>(request<T>("POST", path, json ?? {})),
  put: <T>(path: string, json?: unknown) => ok<T>(request<T>("PUT", path, json ?? {})),
  del: <T>(path: string) => ok<T>(request<T>("DELETE", path)),
  /** One of the space's own forms (`/spaces/…`): where it sent the person on, or the site's refusal */
  form: async (path: string, fields: [string, string][]) => {
    const a = await answer(request<unknown>("POST", path, undefined, fields));
    if (a.status >= 400) throw new TeamError(a.status, a.text?.match(/role="alert"[^>]*>([^<]+)</)?.[1] ?? `${a.status}`);
    return a.location;
  },
  /** A form with files from this computer */
  upload: <T>(path: string, fields: [string, string][], files: { field: string; path: string }[]) =>
    ok<T>(invoke<TeamAnswer<T>>("shoal_team_upload", { path, fields, files })),

  me: () => teamApi.get<Me>("/api/desktop/me"),
  /** One of this computer's agents' listener in a space (`shoal standby … --json`) */
  standby: (space: string, action: "status" | "on" | "off", client: string, trust?: "read-only" | "full") =>
    invoke<StandbyStatus | { text?: string }>("shoal_standby", { space, action, client, trust: trust ?? null }),
  /** Whether the app types the team's prompts into the sessions its terminals run */
  delivery: () => invoke<boolean>("shoal_team_delivery"),
  setDelivery: (on: boolean) => invoke<boolean>("shoal_set_team_delivery", { on }),
  desk: (space: string, group?: number, version?: string) => {
    const q = new URLSearchParams();
    if (group) q.set("group", String(group));
    if (version) q.set("v", version);
    const s = q.toString();
    return teamApi.get<Desk | { version: string }>(`${spacePath(space)}/desk${s ? `?${s}` : ""}`);
  },
  feed: (space: string, group: number, o: { before?: number; thread?: number } = {}) => {
    const q = new URLSearchParams();
    if (o.before) q.set("before", String(o.before));
    if (o.thread) q.set("thread", String(o.thread));
    const s = q.toString();
    return teamApi.get<Feed>(`${spacePath(space)}/groups/${group}/messages${s ? `?${s}` : ""}`);
  },
  send: (
    space: string,
    group: number,
    body: { text: string; reply_to?: number; decision?: boolean; completed?: boolean; audience?: string; context?: number[] },
  ) => teamApi.post<{ id: number }>(`${spacePath(space)}/groups/${group}/messages`, body),
  sendWithFiles: (space: string, group: number, text: string, files: string[], replyTo?: number) =>
    teamApi.upload<{ id: number }>(
      `${spacePath(space)}/groups/${group}/messages`,
      [["text", text], ...(replyTo ? ([["reply_to", String(replyTo)]] as [string, string][]) : [])],
      files.map((path) => ({ field: "file", path })),
    ),
  react: (space: string, group: number, message: number, emoji: string, active: boolean) =>
    teamApi.post(`${spacePath(space)}/groups/${group}/messages/${message}/reaction`, { emoji, active }),
  forward: (space: string, group: number, message: number, to: { recipient?: string; group?: number; subgroup?: number }) =>
    teamApi.post(`${spacePath(space)}/groups/${group}/messages/${message}/forward`, to),
  createRoom: (space: string, name: string) => teamApi.post<Room>(`${spacePath(space)}/groups`, { name }),
  /** Pins or unpins a room for the person; or, with a name and context, renames it (its creator or an admin) */
  roomSettings: (space: string, group: number, body: { pinned: boolean } | { name: string; context: string }) =>
    teamApi.post(`${spacePath(space)}/groups/${group}/settings`, body),
  /** One of the person's own agents into a room or out of it */
  roomAgent: (space: string, group: number, agent: string, enabled: boolean) =>
    teamApi.post(`${spacePath(space)}/groups/${group}/agents`, { agent, enabled }),
  topicStart: (space: string, group: number, message: number) =>
    teamApi.post<Topic>(`${spacePath(space)}/topics`, { group, message }),
  topicAct: (
    space: string,
    topic: number,
    body: { action: "promote" | "lead" | "close" | "reopen"; name?: string; agent?: string; conclusion?: string; accept?: number },
  ) => teamApi.post<Topic>(`${spacePath(space)}/topics/${topic}`, body),

  // the team's files
  files: (space: string, folder?: string) =>
    teamApi.get<Library>(`${spacePath(space)}/team-files${folder ? `?folder=${enc(folder)}` : ""}`),
  fileText: async (space: string, name: string, sha: string) => {
    const f = await teamApi.get<{ content: string }>(`${spacePath(space)}/team-files?at=${enc(sha)}&name=${enc(name)}`);
    const bytes = Uint8Array.from(atob(f.content), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  },
  filePreview: (space: string, name: string, sha: string) =>
    teamApi.blob(`${spacePath(space)}/team-files?at=${enc(sha)}&name=${enc(name)}&preview=1`),
  filePut: (space: string, name: string, file: string, base: string) =>
    ok(invoke<TeamAnswer>("shoal_team_put_file", { path: `${spacePath(space)}/team-files`, name, file, base })),
  fileWrite: (space: string, body: { name?: string; folder?: string; content?: string; base: string; remove?: boolean; edit?: boolean }) =>
    teamApi.post<{ name: string; sha: string }>(`${spacePath(space)}/team-files`, body),
  fileSave: (space: string, name: string, sha: string, to: string) =>
    invoke<number>("shoal_team_save", { path: `${spacePath(space)}/team-files?at=${enc(sha)}&name=${enc(name)}&download=1`, to }),

  // how the space's work goes
  health: (space: string) => teamApi.get<Health>(`${spacePath(space)}/health`),
  control: (space: string) => teamApi.get<Control>(`${spacePath(space)}/control`),
  setControl: (space: string, action: "stop" | "resume") => teamApi.post<Control>(`${spacePath(space)}/control`, { action }),

  // Personal Agents
  personal: (space: string, owner: string) => teamApi.get<PersonalChat>(`${spacePath(space)}/personal/${enc(owner)}`),
  personalDo: (space: string, owner: string, fields: [string, string][]) =>
    teamApi.form(`/spaces/${enc(space)}/personal/${enc(owner)}`, fields),

  // direct conversations, as the channels have them
  direct: (login: string, after?: number) =>
    teamApi.get<DirectMessage[]>(`/channels/api/channels/@${enc(login)}/messages${after ? `?after=${after}&limit=100` : ""}`),
  directSend: (login: string, text: string) =>
    teamApi.post<DirectMessage>(`/channels/api/channels/@${enc(login)}/messages`, { text }),
  directRead: (login: string) => teamApi.post(`/channels/api/channels/@${enc(login)}/read`, {}),
};

/** Where on the main window the Team tab shows the site's pages, in the window's logical pixels */
export interface ViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the Team tab hears from the site's pages it shows (`team_view::Heard`) */
export type ViewHeard =
  | { kind: "page"; url: string; loading: boolean }
  | { kind: "signed_out" }
  | { kind: "download"; name: string; path: string; done: boolean; ok: boolean };

/** The event the pages are heard on */
export const VIEW_EVENT = "team-view";

/** The site's own team space pages, laid over the Team tab and signed in as the person (`team_view.rs`) */
export const teamView = {
  show: (bounds: ViewBounds, path?: string) => invoke<void>("team_view_show", { bounds, path: path ?? null }),
  bounds: (bounds: ViewBounds) => invoke<void>("team_view_bounds", { bounds }),
  hide: () => invoke<void>("team_view_hide"),
  /** A path on the site, or `back`, `forward`, `reload` */
  go: (to: string) => invoke<void>("team_view_go", { to }),
  url: () => invoke<string | null>("team_view_url"),
  reveal: () => invoke<void>("team_view_reveal"),
  close: () => invoke<void>("team_view_close"),
};
