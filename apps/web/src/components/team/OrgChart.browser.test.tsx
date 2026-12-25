import { TeamModels } from "./teamStore";
import "~/index.css";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { OrgChart } from "./OrgChart";
import { TeamViews } from "./TeamViews";
import type { Entry, Member } from "./useTeam";

it("renders Astra as Chief of Staff, glows active communication arrows, and shows messages on click", async () => {
  await page.viewport(1100, 820);

  const now = new Date().toISOString();
  const old = "2025-01-01T10:00:00.000Z";

  const members: Member[] = [
    {
      id: "root",
      parentId: null,
      name: "Build video export",
      model: "gpt-6.3-astra",
      status: "running",
    },
    {
      id: "pm",
      parentId: "root",
      name: "Product Manager",
      model: "gpt-6.3-astra",
      status: "completed",
    },
    {
      id: "em",
      parentId: "root",
      name: "Engineering Manager",
      model: "gpt-6.3-astra",
      status: "running",
    },
    {
      id: "video",
      parentId: "em",
      name: "Video Engineer",
      model: "gemini-4-hydrogen",
      status: "running",
    },
    {
      id: "backend",
      parentId: "em",
      name: "Backend Engineer",
      model: "gemini-4-hydrogen",
      status: "waiting",
    },
  ];

  const entries: Entry[] = [
    {
      id: "e1",
      at: old,
      from: "root",
      to: "pm",
      kind: "assignment",
      text: "Define export acceptance criteria.",
    },
    {
      id: "e2",
      at: now,
      from: "root",
      to: "em",
      kind: "assignment",
      text: "Coordinate hardware-accelerated export pipeline.",
    },
    {
      id: "e3",
      at: now,
      from: "video",
      to: "backend",
      kind: "message",
      text: "Can your API return an async export jobId?",
    },
    {
      id: "e4",
      at: now,
      from: "backend",
      to: "video",
      kind: "message",
      text: "Yes, returning { jobId, status } from POST /exports.",
    },
  ];

  const onSelect = vi.fn();
  const onOpenLog = vi.fn();

  function Harness() {
    const [selected, setSelected] = useState<string | null>(null);
    return (
      <div className="p-4">
        <OrgChart
          members={members}
          entries={entries}
          selected={selected}
          onSelect={(id) => {
            setSelected(id);
            onSelect(id);
          }}
          onOpenLog={onOpenLog}
        />
      </div>
    );
  }

  await using _app = await render(<Harness />);

  // Astra appears as Chief of Staff at the top of the org chart
  await expect.element(page.getByText("Chief of Staff")).toBeVisible();
  await expect.element(page.getByRole("treeitem", { name: /Chief of Staff.*Astra/ })).toBeVisible();
  await expect.element(page.getByText("Engineering Manager")).toBeVisible();
  await expect.element(page.getByText("Video Engineer")).toBeVisible();
  await expect.element(page.getByText("Backend Engineer")).toBeVisible();

  // Active communication arrows glow; old completed branch does not glow
  await vi.waitFor(() => {
    const activeEdge = document.querySelector('[data-org-edge="em::root"]');
    const peerEdge = document.querySelector('[data-org-edge="backend::video"]');
    const inactiveEdge = document.querySelector('[data-org-edge="pm::root"]');
    expect(activeEdge?.getAttribute("data-org-active")).toBe("true");
    expect(peerEdge?.getAttribute("data-org-active")).toBe("true");
    expect(inactiveEdge?.getAttribute("data-org-active")).toBe("false");
  });

  // Clicking the peer communication pill shows their messages inline
  await page
    .getByRole("button", { name: /Messages between Backend Engineer and Video Engineer/ })
    .click();

  await expect.element(page.getByText("Can your API return an async export jobId?")).toBeVisible();
  await expect
    .element(page.getByText("Yes, returning { jobId, status } from POST /exports."))
    .toBeVisible();

  // Clicking a member card shows that member's messages inline
  await page.getByRole("treeitem", { name: /Engineering Manager/ }).click();
  expect(onSelect).toHaveBeenCalledWith("em");
  await expect
    .element(page.getByText("Coordinate hardware-accelerated export pipeline."))
    .toBeVisible();
});

it("normalizes raw subagent titles and IDs into readable company roles and numbered SWEs", async () => {
  await page.viewport(1200, 860);
  const now = new Date().toISOString();

  const members: Member[] = [
    {
      id: "root",
      parentId: null,
      name: "Build video export",
      model: "gpt-6.3-astra",
      status: "running",
    },
    {
      id: "pm",
      parentId: "root",
      name: "Subagent: Coordinate product discovery and requirements",
      model: "gpt-6.3-astra",
      status: "running",
    },
    {
      id: "em",
      parentId: "root",
      name: "Subagent: Coordinate engineering implementation",
      model: "gpt-6.3-astra",
      status: "running",
    },
    {
      id: "res",
      parentId: "pm",
      name: "Subagent: Research user export workflows",
      model: "gemini-4-hydrogen",
      status: "running",
    },
    {
      id: "des",
      parentId: "pm",
      name: "Subagent: Design export dialog UI",
      model: "gemini-4-hydrogen",
      status: "running",
    },
    {
      id: "qa",
      parentId: "em",
      name: "Subagent: Write export regression tests",
      model: "gemini-4-hydrogen",
      status: "running",
    },
    {
      id: "w1",
      parentId: "em",
      name: "worker-a1b2c3d4",
      model: "gemini-4-hydrogen",
      status: "running",
    },
    {
      id: "w2",
      parentId: "em",
      name: "Subagent: Implement export queue endpoint",
      model: "gemini-4-hydrogen",
      status: "running",
    },
  ];

  const entries: Entry[] = [
    {
      id: "a1",
      at: now,
      from: "em",
      to: "w1",
      kind: "assignment",
      text: "Implement timeline trimming and report to Engineering Manager.",
    },
  ];

  await using _app = await render(
    <div className="p-4">
      <OrgChart
        members={members}
        entries={entries}
        selected={null}
        onSelect={vi.fn()}
        onOpenLog={vi.fn()}
      />
    </div>,
  );

  await expect.element(page.getByRole("treeitem", { name: /Chief of Staff.*Astra/ })).toBeVisible();
  await expect.element(page.getByText("Product Manager", { exact: true })).toBeVisible();
  await expect.element(page.getByText("SWE Manager", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Product Research", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Design", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Software Test", { exact: true })).toBeVisible();
  await expect.element(page.getByText("SWE 1", { exact: true })).toBeVisible();
  await expect.element(page.getByText("SWE 2", { exact: true })).toBeVisible();
});

it("groups flat reports under Helium Product and Sol SWE managers", async () => {
  await page.viewport(1240, 860);
  const now = new Date().toISOString();

  const members: Member[] = [
    {
      id: "root",
      parentId: null,
      name: "In-app agent orchestration mode",
      model: "gpt-6.3-astra",
      reasoning: "high",
      status: "completed",
    },
    {
      id: "req",
      parentId: "root",
      name: "Requirements",
      model: "gpt-6.3-astra",
      status: "idle",
    },
    {
      id: "s1",
      parentId: "root",
      name: "Subagent: Connect live Compose team data",
      model: "gemini-4-hydrogen",
      reasoning: "medium",
      status: "completed",
    },
    {
      id: "s2",
      parentId: "root",
      name: "Subagent: Implement on-demand office window",
      model: "gemini-4-hydrogen",
      reasoning: "medium",
      status: "completed",
    },
    {
      id: "des",
      parentId: "root",
      name: "Subagent: Model Compose town buildings and chibi workers",
      model: "gemini-4-hydrogen",
      reasoning: "medium",
      status: "completed",
    },
  ];

  const entries: Entry[] = [
    {
      id: "e1",
      at: now,
      from: "root",
      to: "s1",
      kind: "assignment",
      text: "Wire useTeam to Compose orchestration store.",
    },
    {
      id: "e2",
      at: now,
      from: "root",
      to: "des",
      kind: "assignment",
      text: "Build 3D town models.",
    },
  ];

  await using _app = await render(
    <div className="p-4">
      <TeamModels.Provider
        value={{
          productManager: { instanceId: "antigravity", model: "gemini-helium" },
          product: { instanceId: "antigravity", model: "gemini-helium" },
          sweManager: { instanceId: "codex", model: "gpt-6.2-sol" },
        }}
      >
        <OrgChart
          members={members}
          entries={entries}
          selected={null}
          onSelect={vi.fn()}
          onOpenLog={vi.fn()}
        />
      </TeamModels.Provider>
    </div>,
  );

  await expect.element(page.getByRole("treeitem", { name: /Chief of Staff.*Astra/ })).toBeVisible();
  await expect.element(page.getByText("Product Manager", { exact: true })).toBeVisible();
  await expect.element(page.getByText("SWE Manager", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("treeitem", { name: /Product Manager.*Helium/ }))
    .toBeVisible();
  await expect.element(page.getByText("GPT Sol").first()).toBeVisible();
  for (const name of [/Requirements.*Helium/, /Design.*Helium/, /SWE 1.*Hydrogen/])
    await expect.element(page.getByRole("treeitem", { name })).toBeVisible();
  await expect.element(page.getByText("Hydrogen · Medium").first()).toBeVisible();

  // Clicking SWE Manager opens SWE department messages without navigating away
  await page.getByRole("treeitem", { name: /SWE Manager/ }).click();
  await expect
    .element(page.getByText("Wire useTeam to Compose orchestration store."))
    .toBeVisible();

  // Ensure no child cards overlap vertically on the same tier
  const cardRects = Array.from(document.querySelectorAll("[data-org-node-id]")).map((el) =>
    el.getBoundingClientRect(),
  );
  for (let i = 0; i < cardRects.length; i += 1) {
    for (let j = i + 1; j < cardRects.length; j += 1) {
      const a = cardRects[i]!;
      const b = cardRects[j]!;
      const overlapsX = a.left < b.right && b.left < a.right;
      const overlapsY = a.top < b.bottom && b.top < a.bottom;
      expect(overlapsX && overlapsY).toBe(false);
    }
  }
});

it("renders mini subagents under SWEs and provides a human-readable Chat Overview with expandable details", async () => {
  await page.viewport(1240, 860);
  const now = new Date().toISOString();

  const members: Member[] = [
    {
      id: "root",
      parentId: null,
      name: "Build export",
      model: "gpt-6.3-astra",
      reasoning: "high",
      status: "running",
    },
    {
      id: "em",
      parentId: "root",
      name: "SWE Manager",
      model: "gpt-6.2-sol",
      reasoning: "medium",
      status: "running",
    },
    {
      id: "swe1",
      parentId: "em",
      name: "Subagent: Implement export worker",
      model: "gemini-4-hydrogen",
      reasoning: "medium",
      status: "running",
    },
    {
      id: "mini1",
      parentId: "swe1",
      name: "Subagent: Check ffmpeg exit codes",
      model: "gemini-4-hydrogen",
      reasoning: "medium",
      status: "running",
    },
  ];

  const longMessage =
    "Finished wiring the export worker queue and retry state. " +
    "All edge cases around cancellation and stalled processes are handled cleanly. " +
    "Here is the full technical breakdown across four modules and updated integration checks so nothing regresses in CI or desktop builds.";

  const entries: Entry[] = [
    {
      id: "m1",
      at: now,
      from: "em",
      to: "swe1",
      kind: "assignment",
      text: longMessage,
    },
    {
      id: "c1",
      at: now,
      from: "swe1",
      kind: "command",
      text: "pnpm test src/export.test.ts",
    },
    {
      id: "c2",
      at: now,
      from: "swe1",
      kind: "command_result",
      text: "[exit 0]\n3 passed",
    },
  ];

  function Harness() {
    const [view, setView] = useState<"org" | "log">("org");
    const [selected, setSelected] = useState<string | null>(null);
    return (
      <div className="p-4">
        <div className="mb-3 flex gap-2">
          <button type="button" onClick={() => setView("org")}>
            Org tab
          </button>
          <button type="button" onClick={() => setView("log")}>
            Chat tab
          </button>
        </div>
        <TeamViews
          members={members}
          entries={entries}
          selected={selected}
          onSelect={setSelected}
          view={view}
          onView={setView}
        />
      </div>
    );
  }

  await using _app = await render(<Harness />);

  // Mini subagent appears nested under SWE 1
  await expect.element(page.getByText("Mini Agent")).toBeVisible();
  await expect.element(page.getByText("Mini Test")).toBeVisible();

  // Switch to human-readable Chat Overview with hierarchical conversation rooms
  await page.getByRole("button", { name: "Chat tab" }).click();
  await expect.element(page.getByText("00 · Leadership")).toBeVisible();
  await expect.element(page.getByText("02 · Engineering")).toBeVisible();
  await expect.element(page.getByText("03 · Sub-agents")).toBeVisible();
  await expect.element(page.getByText("04 · Delivery")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /Founder ↔ Chief of Staff/ }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /Chief of Staff ↔ Managers/ }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: /SWE Manager ↔ SWEs/ })).toBeVisible();
  await expect.element(page.getByRole("button", { name: /SWEs ↔ Sub-agents/ })).toBeVisible();
  await expect.element(page.getByRole("button", { name: /SWE ↔ Mini Test/ })).toBeVisible();

  await expect.element(page.getByText(/Finished wiring the export worker queue/)).toBeVisible();
  await expect.element(page.getByText(/ran the tests. 3 tests passed/)).toBeVisible();

  // Clicking a specific channel filters to that channel's conversation
  await page.getByRole("button", { name: /Builds & Tests/ }).click();
  await expect.element(page.getByText(/ran the tests. 3 tests passed/)).toBeVisible();
  await page.getByRole("button", { name: /All conversations \d+/ }).click();

  // Further details are hidden until requested
  expect(document.body.textContent).not.toContain("pnpm test src/export.test.ts");
  await page.getByRole("button", { name: "Show details" }).first().click();
  await expect.element(page.getByText("pnpm test src/export.test.ts")).toBeVisible();

  // Detailed log mode shows raw log entries directly
  await page.getByRole("button", { name: "Detailed log" }).click();
  await expect.element(page.getByText("[exit 0] 3 passed")).toBeVisible();
});

it("keeps only the two existing managers under the chief when the original run was flat", async () => {
  const members: Member[] = [
    ["root", null, "Research a consistent daily income"],
    ["pm", "root", "Product Manager — recurring demand"],
    ["em", "root", "SWE Manager — product feasibility"],
    ["research", "root", "Product specialist — online recurring research"],
    ["testing", "root", "Engineering and testing — income validation"],
    ["child", "testing", "Check assumptions"],
  ].map(([id, parentId, name]) => ({
    id: id!,
    parentId: parentId ?? null,
    name: name!,
    model: "test",
    status: "completed",
  }));
  await using _app = await render(
    <OrgChart
      members={members}
      entries={[
        {
          id: "a",
          from: "root",
          to: "research",
          kind: "assignment",
          text: "Research options",
          at: new Date().toISOString(),
        },
      ]}
      selected={null}
      onSelect={vi.fn()}
      onOpenLog={vi.fn()}
    />,
  );
  const reports = (id: string) =>
    Array.from(document.querySelectorAll('[data-org-parent-id="' + id + '"]'), (el) =>
      el.getAttribute("data-org-node-id"),
    ).sort();
  expect(reports("root")).toEqual(["em", "pm"]);
  expect(reports("pm")).toEqual(["research"]);
  expect(reports("em")).toEqual(["testing"]);
  expect(reports("testing")).toEqual(["child"]);
  await expect.element(page.getByText("SWE Manager", { exact: true })).toBeVisible();
});
