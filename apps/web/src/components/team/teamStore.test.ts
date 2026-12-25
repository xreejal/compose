import { EnvironmentId, ThreadId } from "@compose/contracts";
import { scopeThreadRef, scopedThreadKey } from "@compose/client-runtime/environment";
import { expect, it } from "vite-plus/test";
import {
  appendMemoryEntry,
  briefing,
  extractMemoryProposals,
  findTeamProject,
  teamProjectThreadKeys,
  type TeamState,
} from "./teamStore";

it("matches only the exact project thread key and keeps project memory isolated", () => {
  const ref = scopeThreadRef(EnvironmentId.make("one"), ThreadId.make("thread-a"));
  const threadKey = scopedThreadKey(ref);
  const alpha = { key: "alpha", memory: "Alpha uses SQLite.", threadKey };
  const beta = { key: "beta", memory: "Beta uses Postgres." };
  const state: TeamState = {
    models: { chief: { instanceId: "codex", model: "gpt-6.3-astra" } },
    selectedProjectKey: "alpha",
    projects: [alpha, beta],
  };

  expect(findTeamProject(state, ref)).toEqual(alpha);
  expect(
    findTeamProject(state, scopeThreadRef(EnvironmentId.make("two"), ref.threadId)),
  ).toBeNull();
  expect(teamProjectThreadKeys(state)).toEqual(new Set([threadKey]));

  const alphaBrief = briefing(state, alpha, "Alpha");
  expect(alphaBrief).toContain("Alpha uses SQLite.");
  expect(alphaBrief).not.toContain("Beta uses Postgres.");
  expect(alphaBrief).toContain('Work strictly inside "Alpha"');

  const betaBrief = briefing(state, beta, "Beta");
  expect(betaBrief).toContain("Beta uses Postgres.");
  expect(betaBrief).not.toContain("Alpha uses SQLite.");
});

it("extracts concise bullets under Suggested memory and appends cleanly", () => {
  const reply = [
    "Implemented the parser and checked tests.",
    "",
    "Suggested memory:",
    "- Keep exports reversible",
    "- Default to obsidian parchment tokens",
    "",
    "Let me know if you want to adjust spacing.",
  ].join("\n");

  expect(extractMemoryProposals(reply)).toEqual([
    "Keep exports reversible",
    "Default to obsidian parchment tokens",
  ]);
  expect(extractMemoryProposals("Nothing durable here.")).toEqual([]);
  expect(appendMemoryEntry("", "Keep exports reversible")).toBe("- Keep exports reversible");
  expect(appendMemoryEntry("- Existing", "New rule")).toBe("- Existing\n- New rule");
});
