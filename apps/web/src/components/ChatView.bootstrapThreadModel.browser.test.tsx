import { scopeThreadRef } from "@compose/client-runtime/environment";
import { ThreadId } from "@compose/contracts";
import { useComposerDraftStore } from "~/composerDraftStore";
import { createMemoryHistory } from "@tanstack/react-router";
import { DEFAULT_CLIENT_SETTINGS } from "@compose/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
import "~/components/ChatView";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  CLAUDE_PROVIDER,
  CODEX_PROVIDER,
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { render } from "../../test/render";

vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

async function openBootstrapThread(codex: Record<string, unknown>) {
  const thread = { ...threadWithHistory("thread-bootstrap", 0), title: "New thread" };
  const environment = installFakeEnvironment([thread], {
    providers: [codex, CLAUDE_PROVIDER],
    acceptCommands: true,
  });
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${thread.id}`] }),
  );
  await router.load();
  const app = await render(<AppRoot router={router} />, { router: false });
  return {
    [Symbol.asyncDispose]: async () => {
      await app[Symbol.asyncDispose]();
      environment[Symbol.dispose]();
    },
  };
}

// `compose` in a folder makes one empty thread there on Codex, whether or not Codex is installed.
it("the empty thread the server made on Codex uses the agent that is set up", async () => {
  await using _app = await openBootstrapThread({
    ...CODEX_PROVIDER,
    installed: false,
    version: null,
    status: "error",
    auth: { status: "unknown" },
    message: "Codex CLI (`codex`) is not installed or not on PATH.",
    setup: { canAuthenticate: true, canInstall: true },
  });

  await expect.element(page.getByRole("button", { name: /Opus 4\.6/ })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "GPT-5.4", exact: true }))
    .not.toBeInTheDocument();
  await expect.element(page.getByText(/Codex is not set up/)).not.toBeInTheDocument();

  // The first message goes to the agent the composer shows.
  const editor = page.getByTestId("composer-editor");
  // The send needs the project, which arrives with the shell snapshot.
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  await userEvent.click(editor);
  await userEvent.keyboard("hello{Enter}");
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toContainEqual(
      expect.objectContaining({
        type: "message.dispatch",
        modelSelection: expect.objectContaining({ instanceId: CLAUDE_PROVIDER.instanceId }),
      }),
    ),
  );
});

it("keeps Codex while it is still being checked", async () => {
  // The first status before a check reads as not installed, but is not known yet.
  await using _app = await openBootstrapThread({
    ...CODEX_PROVIDER,
    installed: false,
    version: null,
    status: "warning",
    auth: { status: "unknown" },
  });

  await expect.element(page.getByRole("button", { name: "GPT-5.4", exact: true })).toBeVisible();
});

it("activates learning locally, exits, and sends only the topic with mentor context", async () => {
  await using _app = await openBootstrapThread(CODEX_PROVIDER);
  const editor = page.getByTestId("composer-editor");
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  const exit = page.getByRole("button", { name: "Exit learning mode" });
  await userEvent.click(editor);
  await userEvent.keyboard("/learn{Enter}");
  await expect.element(exit).toBeVisible();
  await expect.element(page.getByText("Learning mode", { exact: true })).toBeVisible();
  await userEvent.click(editor);
  await userEvent.keyboard("/learn off{Enter}");
  await expect.element(exit).not.toBeInTheDocument();
  expect(dispatchedCommands().some((command) => command.type === "message.dispatch")).toBe(false);
  await userEvent.click(editor);
  await userEvent.keyboard("/learn Explain the harness{Enter}");
  await expect.element(exit).toBeVisible();
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toContainEqual(
      expect.objectContaining({
        type: "message.dispatch",
        text: "Explain the harness",
        context: expect.objectContaining({ learningMode: true }),
      }),
    ),
  );
  await userEvent.click(exit);
  await expect.element(exit).not.toBeInTheDocument();
});

it("keeps learning on for a normal follow-up after repeated activation", async () => {
  await using _app = await openBootstrapThread(CODEX_PROVIDER);
  const editor = page.getByTestId("composer-editor");
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  const exit = page.getByRole("button", { name: "Exit learning mode" });
  for (let i = 0; i < 2; i++) {
    await userEvent.click(editor);
    await userEvent.keyboard("/learn{Enter}");
    await expect.element(exit).toBeVisible();
  }
  await userEvent.click(editor);
  await userEvent.keyboard("What runs first?{Enter}");
  const sent = () => dispatchedCommands().filter((command) => command.type === "message.dispatch");
  await vi.waitFor(() => expect(sent()[0]?.context?.learningMode).toBe(true));
  await userEvent.click(exit);
  await expect.element(exit).not.toBeInTheDocument();
});

// The fake environment acknowledges a send without publishing a settled run.
it("sends ordinary text without mentor context after exit", async () => {
  await using _app = await openBootstrapThread(CODEX_PROVIDER);
  const editor = page.getByTestId("composer-editor");
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  const exit = page.getByRole("button", { name: "Exit learning mode" });
  await userEvent.click(editor);
  await userEvent.keyboard("/learn{Enter}");
  await userEvent.click(exit);
  await userEvent.click(editor);
  await userEvent.keyboard("Mention /learn here{Enter}");
  const sent = () => dispatchedCommands().find((command) => command.type === "message.dispatch");
  await vi.waitFor(() => expect(sent()?.text).toBe("Mention /learn here"));
  expect(sent()?.context?.learningMode).toBeUndefined();
  await expect.element(exit).not.toBeInTheDocument();
});

it("keeps the draft and its file editable when preparing guided requests", async () => {
  await using _app = await openBootstrapThread(CODEX_PROVIDER);
  const editor = page.getByTestId("composer-editor");
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  await userEvent.click(editor);
  await userEvent.keyboard("/learn{Enter}");
  await userEvent.click(editor);
  await userEvent.keyboard("Build failed");
  const input = document.querySelector<HTMLInputElement>(
    'form[data-chat-composer-form] input[type="file"]',
  );
  const files = new DataTransfer();
  files.items.add(new File(["failure"], "build.log", { type: "text/plain" }));
  input!.files = files.files;
  input!.dispatchEvent(new Event("change", { bubbles: true }));
  const file = page.getByText("build.log").first();
  await expect.element(file).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Debug with me" }));
  await vi.waitFor(() => expect(editor.element().textContent).toContain("Help me debug"));
  await userEvent.click(page.getByRole("button", { name: "Trace this" }));
  await vi.waitFor(() =>
    expect(editor.element().textContent).toContain("Trace this through the code"),
  );
  await vi.waitFor(() => expect(editor.element().textContent).toContain("Build failed"));
  const target = scopeThreadRef(ENVIRONMENT_ID, ThreadId.make("thread-bootstrap"));
  expect(useComposerDraftStore.getState().getComposerDraft(target)?.files).toHaveLength(1);
  expect(dispatchedCommands().some((command) => command.type === "message.dispatch")).toBe(false);
  await userEvent.click(page.getByRole("button", { name: "Exit learning mode" }));
});
