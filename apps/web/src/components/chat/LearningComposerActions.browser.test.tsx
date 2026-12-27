import { useRef, useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { LearningComposerActions } from "./LearningComposerActions";

it("prepares editable requests, preserves the draft, and exits without sending", async () => {
  const send = vi.fn();
  function Composer() {
    const [active, setActive] = useState(false);
    const [draft, setDraft] = useState("Existing draft [citation]");
    const editor = useRef<HTMLTextAreaElement>(null);
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <button type="button" onClick={() => setActive(true)}>
          Learn
        </button>
        <LearningComposerActions
          active={active}
          canInsert
          onExit={() => setActive(false)}
          onInsert={(text) => {
            setDraft((previous) => `${previous}\n\n${text}`);
            editor.current?.focus();
          }}
        />
        <textarea
          aria-label="Message"
          ref={editor}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit">Send</button>
      </form>
    );
  }
  await using screen = await render(<Composer />);
  expect(screen.getByRole("button", { name: "Debug with me" }).query()).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Learn" }));
  const debug = screen.getByRole("button", { name: "Debug with me" });
  debug.element().focus();
  await userEvent.keyboard("{Enter}");
  expect((screen.getByLabelText("Message").element() as HTMLTextAreaElement).value).toContain(
    "Existing draft [citation]\n\nHelp me debug:",
  );
  expect(document.activeElement).toBe(screen.getByLabelText("Message").element());
  await userEvent.click(screen.getByRole("button", { name: "Trace this" }));
  expect((screen.getByLabelText("Message").element() as HTMLTextAreaElement).value).toContain(
    "Trace this through the code",
  );
  expect(send).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Exit learning mode" }));
  expect(screen.getByRole("button", { name: "Trace this" }).query()).toBeNull();
  expect((screen.getByLabelText("Message").element() as HTMLTextAreaElement).value).toContain(
    "Help me debug:",
  );
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(send).toHaveBeenCalledTimes(1);
});

it("hides request actions while insertion is unavailable", async () => {
  await using screen = await render(
    <LearningComposerActions active canInsert={false} onInsert={vi.fn()} onExit={vi.fn()} />,
  );
  expect(screen.getByRole("button", { name: "Debug with me" }).query()).toBeNull();
  expect(screen.getByRole("button", { name: "Exit learning mode" }).element()).toBeVisible();
});
