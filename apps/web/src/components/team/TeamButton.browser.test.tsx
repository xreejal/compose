import {
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2ThreadLaunchInput,
} from "@compose/contracts";
import * as Effect from "effect/Effect";
import { createMemoryHistory } from "@tanstack/react-router";
import { DEFAULT_CLIENT_SETTINGS } from "@compose/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { AppRoot } from "~/AppRoot";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import * as primaryAuth from "~/environments/primary/auth";
import { getRouter } from "~/router";
import "~/components/ChatView";
import {
  ENVIRONMENT_ID,
  answerRpc,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";

vi.mock("~/environments/primary/auth", { spy: true });

vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

it("opens orchestration and connects it to the active thread log", async () => {
  const thread = threadWithHistory("team-preview", 1);
  const worker = { ...threadWithHistory("worker", 1), providerSubagentOf: thread.id };
  let reject = true;
  using _environment = installFakeEnvironment([thread, worker], {
    acceptCommands: true,
    holdCommand: (command) => reject && command.type === "message.dispatch",
  });
  using _auth = vi
    .spyOn(primaryAuth, "resolveInitialServerAuthGateState")
    .mockResolvedValue({ status: "authenticated" });
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  await page.viewport(1400, 900);
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${thread.id}`] }),
  );
  await router.load();
  await using _app = await render(<AppRoot router={router} />, { router: false });
  await expect.element(page.getByText(`Answer 0 for ${thread.id}.`)).toBeVisible();
  expect(page.getByRole("button", { name: "Orchestration" }).query()).toBeNull();
  await page.getByRole("link", { name: "Teams", exact: true }).click();
  // Single-team landing: no company creation form, go straight into a project.
  expect(page.getByLabelText("Company name").query()).toBeNull();
  await page.getByRole("button", { name: /^render / }).click();

  // Open the 3-tab Team sheet and configure all 5 roles via Compose's real searchable picker.
  await page.getByRole("button", { name: "Team sheet" }).click();
  for (const role of [
    "Chief of Staff",
    "Product Manager",
    "Product specialists",
    "SWE Manager",
    "Engineering & testing",
  ]) {
    const trigger = page.getByRole("button", { name: role, exact: true });
    await expect
      .element(trigger)
      .toHaveTextContent(role === "Chief of Staff" ? "Project default" : "Same as Chief");
    await trigger.click();
    const search = page.getByPlaceholder("Search models...");
    await expect.element(search).toBeVisible();
    const target = role === "Chief of Staff" ? "GPT-5.5" : "GPT-5.4";
    await search.fill(target);
    await page.getByRole("option", { name: new RegExp(target) }).click();
    await expect.element(search).not.toBeInTheDocument();
  }

  // Memory tab is strictly isolated to this project only.
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await expect.element(page.getByText(/Isolated to render only/i)).toBeVisible();
  await page.getByLabelText("Project memory").fill("Keep exports reversible");

  // Views tab stays clean and explains how to activate project views before the first message.
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await expect.element(page.getByRole("button", { name: /Org chart/ })).toBeDisabled();
  await page.getByRole("button", { name: "Close team sheet" }).click();

  // Launching sends the isolated project memory + chosen role models.
  const launches: OrchestrationV2ThreadLaunchInput[] = [];
  using _launch = answerRpc(
    ORCHESTRATION_V2_WS_METHODS.launchThread,
    (input: OrchestrationV2ThreadLaunchInput) => {
      launches.push(input);
      return Effect.succeed({ threadId: input.threadId, resumed: false });
    },
  );
  const box = page.getByLabelText("Message Chief of Staff", { exact: true });
  await box.fill("Ship the editor");
  const send = page.getByRole("button", { name: "Send", exact: true });
  await expect.element(send).toBeEnabled();
  await send.click();
  await vi.waitFor(() => expect(launches).toHaveLength(1));
  expect(launches[0]?.group?.id).toEqual("team-project-render");
  expect(launches[0]?.initialMessage?.text).toContain("Keep exports reversible");
  expect(launches[0]?.initialMessage?.text).toContain('Work strictly inside "render"');
  expect(launches[0]?.initialMessage?.text).toContain("Founder’s goal: Ship the editor");
  expect(launches[0]?.initialMessage?.text).toContain("gpt-5.5");
  expect(launches[0]?.initialMessage?.text).toContain("gpt-5.4");
  expect(launches[0]?.modelSelection.model).toBe("gpt-5.5");
  await vi.waitFor(() =>
    expect(localStorage.getItem("compose:teams:v2")).toContain(launches[0]!.threadId!),
  );
  const chat = page.getByRole("log", { name: "Chief of Staff conversation" });
  await vi.waitFor(() => expect(chat.element().textContent).toContain("Ship the editor"));
  await vi.waitFor(() =>
    expect(chat.element().textContent).not.toContain("Keep exports reversible"),
  );
  const created = threadWithHistory(launches[0]!.threadId!, 1);
  using _synced = installFakeEnvironment(
    [
      thread,
      worker,
      {
        ...created,
        group: launches[0]!.group,
        items: created.items.map((item) =>
          item.type === "user_message"
            ? {
                ...item,
                messageId: launches[0]!.initialMessage!.messageId!,
                text: launches[0]!.initialMessage!.text,
              }
            : item,
        ),
      },
    ],
    { acceptCommands: true },
  );
  await vi.waitFor(() =>
    expect(chat.element().textContent).toContain("Answer 0 for " + created.id),
  );
  expect(chat.element().textContent).not.toContain("Keep exports reversible");

  // Starting fresh clears the thread key while keeping isolated project memory intact.
  await page.getByRole("button", { name: "Start fresh" }).click();
  await vi.waitFor(() => {
    const stored = JSON.parse(localStorage.getItem("compose:teams:v2") ?? "{}") as {
      projects?: Array<{ memory?: string; threadKey?: string }>;
    };
    expect(stored.projects?.[0]?.threadKey).toBeUndefined();
    expect(stored.projects?.[0]?.memory).toContain("Keep exports reversible");
  });

  await page.getByRole("button", { name: "Team sessions" }).click();
  await page.getByRole("link", { name: new RegExp(created.title) }).click();
  await vi.waitFor(() =>
    expect(chat.element().textContent).toContain("Answer 0 for " + created.id),
  );
  await page.getByRole("button", { name: "Org chart", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Chat log", exact: true })).toBeVisible();
});
