import { expect, it } from "vite-plus/test";
import {
  buildCompanyNames,
  buildChatSections,
  conversationEntries,
  summarizeEntryText,
} from "./teamPresentation";

it("combines the worker reply, report and completion notice only in overview", () => {
  const text = "The engineer finished server.mjs. The editor now exports MP4 files with audio.";
  const message = {
    id: "m",
    kind: "message",
    from: "swe",
    to: "chief",
    at: "2026-12-22T14:09:45Z",
    text,
  };
  const report = { ...message, id: "r", kind: "result", at: "2026-12-22T14:09:48Z" };
  const notice = {
    ...report,
    id: "n",
    kind: "message",
    coveredByResult: true,
    text:
      "Delegated task node:delegated-task:xyz in child thread thread:delegated-123 [completed]:\n" +
      text,
  };
  const other = { ...message, id: "other", to: "tester" };
  expect(conversationEntries([message, other, report, notice])).toEqual([
    { ...report, at: message.at },
    other,
  ]);
  expect(summarizeEntryText(notice.text, "message").summary).toBe(text);
  expect(conversationEntries([message, message])).toHaveLength(2);
});
it("keeps complete sentences and surfaces a later blocker", () => {
  const first = "The editor now runs at 127.0.0.1:3000.";
  const second =
    "The export includes audio when the source contains a soundtrack, and the original files stay available so you can try different edits without affecting the originals.";
  expect(
    summarizeEntryText("Completed. " + first + " " + second + " I updated the notes.", "result")
      .summary,
  ).toBe(first + " " + second);
  expect(summarizeEntryText(first + " " + second + " Verification failed.", "result").summary).toBe(
    first + " Verification failed.",
  );
});

it("shows one addressed handoff, preserves context and keeps original messages intact", () => {
  const message = {
    id: "m",
    kind: "message",
    from: "chief",
    to: "manager",
    at: "2026-12-22T14:09:45Z",
    text: "To SWE Manager from Chief of Staff. Build the editor.",
  };
  const assignment = { ...message, id: "a", kind: "assignment", text: "Build the editor." };
  expect(conversationEntries([message, assignment])).toEqual([assignment]);
  expect(conversationEntries([assignment, message])).toEqual([assignment]);
  expect(conversationEntries([message])[0]?.text).toBe("Build the editor.");
  expect(message.text).toMatch(/^To SWE Manager/);
  expect(
    conversationEntries([
      { ...message, text: "Chief to SWE Manager after Product review: label timestamps." },
    ])[0]?.text,
  ).toBe("After Product review, label timestamps.");
  const founder = { ...message, from: "user" };
  const instruction = { ...message, text: "To deploy, run the tests." };
  expect(conversationEntries([founder, instruction])).toEqual([founder, instruction]);
});

it("keeps direct manager coordination separate from reports and assignments", () => {
  const root = { id: "root", parentId: null, name: "Chief of Staff", status: "running", model: "" };
  const members = [
    root,
    { ...root, id: "pm", parentId: "root", name: "Product Manager" },
    { ...root, id: "em", parentId: "root", name: "SWE Manager" },
  ];
  const msg = {
    id: "ask",
    at: "2026-12-22T14:09:45Z",
    kind: "message",
    from: "pm",
    to: "em",
    text: "Can we ship?",
  };
  const entries = [
    msg,
    { ...msg, id: "reply", from: "em", to: "pm", text: "Yes." },
    { ...msg, id: "report", to: "root" },
  ];
  const { metaById, displayMemberById } = buildCompanyNames(members, entries);
  const rooms = buildChatSections(members, entries, metaById, displayMemberById, (key) => key);
  const room = rooms
    .find((s) => s.id === "hq")
    ?.channels.find((c) => c.slug === "manager-coordination");
  expect(room?.label).toBe("Product Manager ↔ SWE Manager");
  expect(room?.count).toBe(2);
  expect(entries.filter((entry) => room?.matches(entry, (key) => key))).toEqual(
    entries.slice(0, 2),
  );
});
