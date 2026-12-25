import { useQuietThreadShells } from "../../state/entities";
import { recoverTeams, teamSessions } from "./teamSessions";
import { createContext } from "react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { scopedThreadKey } from "@compose/client-runtime/environment";
import type { ScopedThreadRef } from "@compose/contracts";

export const roles = {
  chief: "Chief of Staff",
  productManager: "Product Manager",
  product: "Product specialists",
  sweManager: "SWE Manager",
  engineering: "Engineering & testing",
} as const;
export const roleKeys = Object.keys(roles) as Array<keyof typeof roles>;

const PickModel = Schema.Struct({ instanceId: Schema.String, model: Schema.String });
export type PickModel = typeof PickModel.Type;
export const TeamModels = createContext<TeamState["models"]>(undefined);

const TeamProjectSchema = Schema.Struct({
  key: Schema.String,
  memory: Schema.String,
  memoryUpdatedAt: Schema.optional(Schema.Number),
  handledProposals: Schema.optional(Schema.Array(Schema.String)),
  threadKey: Schema.optional(Schema.String),
  fresh: Schema.optional(Schema.Boolean),
  history: Schema.optional(Schema.Array(Schema.String)),
});

const TeamStateSchema = Schema.Struct({
  models: Schema.optional(Schema.Record(Schema.String, PickModel)),
  selectedProjectKey: Schema.optional(Schema.String),
  projects: Schema.Array(TeamProjectSchema),
});

export type TeamProject = typeof TeamProjectSchema.Type;
export type TeamState = typeof TeamStateSchema.Type;

const empty: TeamState = { projects: [] };

/**
 * Single team per device (v2): no multi-company CRUD, no session linking,
 * and strictly isolated persistent memory per project.
 */
export function useTeams() {
  const [state, write] = useLocalStorage("compose:teams:v2", empty, TeamStateSchema);
  const shells = useQuietThreadShells();
  const sessions = teamSessions(state, shells);
  const save: typeof write = (change) =>
    write((current) =>
      typeof change === "function" ? change(recoverTeams(current, sessions)) : change,
    );
  return [recoverTeams(state, sessions), save, sessions] as const;
}

export function findTeamProject(state: TeamState, ref: ScopedThreadRef): TeamProject | null {
  const key = scopedThreadKey(ref);
  return state.projects.find((project) => project.threadKey === key) ?? null;
}

export function teamProjectThreadKeys(state: TeamState): Set<string> {
  const keys = new Set<string>();
  for (const project of state.projects) {
    if (project.threadKey) keys.add(project.threadKey);
  }
  return keys;
}

export function teamAssignments(team: TeamState, chief = team.models?.chief) {
  if (!chief) return team.models;
  return Object.fromEntries(roleKeys.map((key) => [key, team.models?.[key] ?? chief]));
}

const instructions = `You are the Chief of Staff. I am the founder. Lead this project. Own architecture, decisions, image generation if needed, integration and verification. Your only direct reports are the Product Manager and SWE Manager. Delegate only to these two managers, using those exact role titles. The Product Manager alone delegates research, design and requirements to Product specialists. The SWE Manager alone delegates implementation and quality checks to engineers and testers. Workers report back through their own manager. Use delegate_task with the exact providerInstanceId and model in the following assignments. Pass the assignments to both managers. Product descendants use the Product specialists selection and engineering descendants use Engineering & testing. Never launch an unassigned role. Specialists and SWEs may delegate focused subtasks within their department while retaining ownership. If nested delegation is unavailable, each manager must perform that work directly and report the limitation. Never launch specialists directly from the Chief of Staff. Check availability first and report unavailable models without substituting. Give each worker clear file ownership and acceptance checks. Write every handoff and report as one or two plain-language sentences for the person receiving it. Start with the message itself. Compose shows the sender and recipient, so omit address lines and To/From prefixes. Say what changed and what the user can do now, or what is blocked and what you need. Include the verification outcome when known. Avoid bare completion notices, task IDs and tool jargon. Pass these reporting instructions to every delegate. Reuse results, avoid duplicate work and keep existing permissions. Report actual outcomes and gaps.`;

/**
 * Builds the Chief of Staff briefing for one project only.
 * Never includes memory or context from any other project.
 */
export function briefing(team: TeamState, project: TeamProject, projectTitle?: string) {
  const models = teamAssignments(team);
  const title = projectTitle?.trim() || project.key;
  return [
    instructions,
    ...roleKeys.map((key) => roles[key] + ": " + JSON.stringify(models?.[key] ?? "Unassigned")),
    `Project boundary: Work strictly inside "${title}". Do not read, reference, or carry over context, decisions, or files from any other project.`,
    "At the end of a completed task or when durable decisions are made, add a concise bullet list headed `Suggested memory:` (1–3 short bullets) so the founder can approve saving them to this project's memory.",
    "Project memory (the only persistent memory for this project):\n" +
      (project.memory.trim() || "(empty)"),
  ].join("\n\n");
}

const SUGGESTED_MEMORY_HEADING =
  /(?:^|\n)(?:#{1,4}\s*|\*{0,2})suggested memory(?:\*{0,2})\s*:\s*\n/i;

/** Extracts concise bullet items from a trailing `Suggested memory:` block in an assistant reply. */
export function extractMemoryProposals(text: string): string[] {
  const match = SUGGESTED_MEMORY_HEADING.exec(text);
  if (!match) return [];
  const after = text.slice(match.index + match[0].length);
  const proposals: string[] = [];
  for (const rawLine of after.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      if (proposals.length > 0) break;
      continue;
    }
    const bullet = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(line);
    if (!bullet) {
      if (proposals.length > 0) break;
      continue;
    }
    const cleaned = bullet[1]!.trim();
    if (cleaned.length > 0 && proposals.length < 5) {
      proposals.push(cleaned);
    }
  }
  return proposals;
}

export function appendMemoryEntry(currentMemory: string, entry: string): string {
  const trimmed = entry.trim();
  if (!trimmed) return currentMemory;
  const formatted = trimmed.startsWith("- ") ? trimmed : `- ${trimmed}`;
  const base = currentMemory.trim();
  return base ? `${base}\n${formatted}` : formatted;
}
