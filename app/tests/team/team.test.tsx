import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import i18n from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@/i18n/locales";
import { mentionAt, showMentions } from "@/team/parts";
import { TeamPage } from "@/team/TeamPage";
import { aDesk, aMessage, fakeTeam } from "../msw/team";
import { createTestQueryClient } from "../utils/testQueryClient";

vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const page = () =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <TeamPage />
    </QueryClientProvider>,
  );

beforeEach(async () => {
  localStorage.clear();
  // the page's own words, as a person reads them (this file's i18n only)
  i18n.addResourceBundle("en", "translation", en, true, true);
  await i18n.changeLanguage("en");
});

describe("the Team tab", () => {
  it("asks the person to sign in as themself, shows the code, and opens the space once it is approved", async () => {
    const team = fakeTeam({ login: null });
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with the browser" }));
    expect(await screen.findByText("WXYZ-1234")).toBeTruthy();
    expect(team.sent("open_external")[0]).toEqual({ url: "https://shoal.example/desktop/WXYZ-1234" });
    team.signIn = "approved";
    expect(await screen.findByRole("button", { name: /general/ }, { timeout: 6000 })).toBeTruthy();
  }, 10_000);

  it("lists the rooms, agents and people, and shows a room's messages with mentions by name and where each request stands", async () => {
    fakeTeam({
      messages: [
        aMessage(1, { text: "@ada-claude please look at the logs" }),
        aMessage(2, {
          by: "ada-claude",
          agent: true,
          text: "Looking now",
          deliveries: [],
        }),
        aMessage(3, {
          text: "@ada-claude and once more",
          deliveries: [
            {
              message_id: 3,
              name: "ada-claude",
              received_at: Date.now(),
              started_at: Date.now(),
              completed_at: null,
              completion_id: null,
              before_listener: false,
              listener_client: "claude-code",
              listener_model: null,
              listener_tokens: null,
              listener_error: null,
              listener_failed_at: null,
              replied: null,
              delegated: null,
              waiting: null,
            },
          ],
        }),
      ],
    });
    page();
    const log = await screen.findByRole("log");
    await within(log).findByText(/please look at the logs/);
    expect(within(log).getByText(/@Ada's Claude please look/)).toBeTruthy();
    expect(within(log).getByText(/Ada's Claude · working/)).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Rooms, agents and conversations" });
    expect(within(nav).getByText("Grace")).toBeTruthy();
    expect(within(nav).getByText(/^Listening/)).toBeTruthy();
  });

  it("sends what the person writes, with Enter, as their own message", async () => {
    const team = fakeTeam();
    page();
    const box = await screen.findByRole("textbox", { name: "Message general" });
    fireEvent.change(box, { target: { value: "Hello lab", selectionStart: 9 } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(team.asked.some((a) => a.method === "POST" && a.json?.text === "Hello lab")).toBe(true));
    expect(await screen.findByText("Hello lab")).toBeTruthy();
  });

  it("offers the space's agents and people after @, and puts the chosen login in", async () => {
    fakeTeam();
    page();
    const box = (await screen.findByRole("textbox", { name: "Message general" })) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "ask @ad", selectionStart: 7 } });
    const list = await screen.findByRole("listbox", { name: "Mention" });
    expect(within(list).queryByText("Grace")).toBeNull();
    fireEvent.mouseDown(within(list).getByText("Ada's Claude"));
    expect(box.value).toBe("ask @ada-claude ");
  });

  it("leaves typing into the app's terminals off until the person turns it on", async () => {
    const team = fakeTeam();
    page();
    const toggle = await screen.findByRole("switch", { name: "Type the team's prompts into the app's terminals" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    await waitFor(() => expect(team.sent("shoal_set_team_delivery")).toEqual([{ on: true }]));
  });

  it("turns this computer's agent's listener on, read-only unless full trust was chosen", async () => {
    const team = fakeTeam();
    page();
    const listen = await screen.findByRole("button", { name: "Listen" });
    await waitFor(() => expect(listen).not.toBeDisabled());
    fireEvent.click(listen);
    await waitFor(() =>
      expect(team.sent("shoal_standby").find((a) => a.action === "on")).toEqual({
        space: "lab",
        action: "on",
        client: "claude-code",
        trust: "read-only",
      }),
    );
  });

  it("shows the team's files, and a Markdown file as it reads", async () => {
    fakeTeam();
    page();
    fireEvent.click(await screen.findByRole("tab", { name: "Files" }));
    expect(await screen.findByText("notes")).toBeTruthy();
    fireEvent.click(screen.getByText("plan.md"));
    expect(await screen.findByText("Ship on Friday")).toBeTruthy();
  });

  it("shows how the work goes, and lets an admin pause it", async () => {
    const team = fakeTeam();
    page();
    fireEvent.click(await screen.findByRole("tab", { name: "Work" }));
    expect(await screen.findByText("In progress")).toBeTruthy();
    const pause = await screen.findByRole("button", { name: "Pause work" });
    await waitFor(() => expect(pause).not.toBeDisabled());
    fireEvent.click(pause);
    await waitFor(() => expect(team.stopped).toBe(true));
    expect(await screen.findByRole("button", { name: "Resume work" })).toBeTruthy();
  });

  it("lets the person answer what waits for them at their Personal Agent", async () => {
    const team = fakeTeam();
    page();
    fireEvent.click(await screen.findByRole("tab", { name: "Personal Agents" }));
    expect(await screen.findByText("When is the review?")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Reply to Grace" }), { target: { value: "Friday at ten" } });
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(team.forms).toEqual([[["action", "answer"], ["reply", "5"], ["text", "Friday at ten"]]]));
  });

  it("opens a conversation nobody started as empty, and the first message starts it", async () => {
    const team = fakeTeam();
    page();
    fireEvent.click(await screen.findByText("Grace"));
    expect(await screen.findByText("No messages with Grace yet.")).toBeTruthy();
    expect(screen.queryByText(/You have no direct messages/)).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Message Grace"), { target: { value: "hello" } });
    fireEvent.keyDown(screen.getByPlaceholderText("Message Grace"), { key: "Enter" });
    expect(await screen.findByText("hello")).toBeTruthy();
    expect(team.direct.map((m) => m.text)).toEqual(["hello"]);
  });
});

describe("mentions", () => {
  it("are shown by the name the space gives, never inside code", () => {
    const desk = aDesk();
    expect(showMentions("hi @ada-claude and @grace, `@ada-claude` stays", desk)).toBe("hi @Ada's Claude and @Grace, `@ada-claude` stays");
    expect(showMentions("@all_members heads up", desk)).toBe("@all_members heads up");
  });

  it("are picked up as they are typed", () => {
    expect(mentionAt("ask @ad", 7)).toEqual({ query: "ad", start: 4 });
    expect(mentionAt("mail a@b", 8)).toBeNull();
    expect(mentionAt("@", 1)).toEqual({ query: "", start: 0 });
  });
});
