import { useQuietThreadShells } from "../../state/entities";
import { recoverTeams, teamSessions } from "./teamSessions";
import { createContext, useEffect, useSyncExternalStore } from "react";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { scopedThreadKey } from "@compose/client-runtime/environment";
import type { ScopedThreadRef } from "@compose/contracts";
import { resolvePrimaryEnvironmentHttpUrl } from "../../environments/primary/target";

import { TEAM_ROLE_LABELS as roles } from "@compose/contracts";
export { roles };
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

const STORAGE_KEY = "compose:teams:v2";
const TEAMS_API_PATH = "/api/teams";
const decodeTeamStateJson = Schema.decodeUnknownOption(Schema.fromJsonString(TeamStateSchema));
const decodeTeamState = Schema.decodeUnknownOption(TeamStateSchema);
const empty: TeamState = { projects: [] };

function isTeamStateEmpty(state: TeamState): boolean {
  return (
    state.projects.length === 0 &&
    !state.selectedProjectKey &&
    (!state.models || Object.keys(state.models).length === 0)
  );
}

function readLocalCache(): TeamState {
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    return Option.getOrElse(decodeTeamStateJson(raw), () => empty);
  } catch {
    return empty;
  }
}

function writeLocalCache(state: TeamState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or storage access errors; server SQLite is the source of truth.
  }
}

function teamsApiUrl(): string {
  try {
    return resolvePrimaryEnvironmentHttpUrl(TEAMS_API_PATH);
  } catch {
    return TEAMS_API_PATH;
  }
}

// Module-level store so all mounted Team consumers stay consistent and server writes serialize.
let storeState: TeamState = readLocalCache();
let hasHydratedFromServer = false;
let hydrationInFlight: Promise<void> | null = null;
let persistChain: Promise<void> = Promise.resolve();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistState: TeamState | null = null;
let localMutationVersion = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): TeamState {
  return storeState;
}

function pushStateToServer(state: TeamState): Promise<void> {
  persistChain = persistChain
    .catch(() => undefined)
    .then(async () => {
      try {
        const response = await fetch(teamsApiUrl(), {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(state),
        });
        if (!response.ok) return;
        const data: unknown = await response.json();
        const decoded = decodeTeamState(data);
        if (Option.isSome(decoded)) {
          writeLocalCache(decoded.value);
        }
      } catch {
        // Offline or non-server test environment: keep local cache intact.
      }
    });
  return persistChain;
}

function schedulePersist(next: TeamState): void {
  pendingPersistState = next;
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const snapshot = pendingPersistState;
    pendingPersistState = null;
    if (snapshot !== null) void pushStateToServer(snapshot);
  }, 150);
}

function ensureHydratedFromServer(): void {
  if (typeof window === "undefined" || hasHydratedFromServer || hydrationInFlight !== null) return;
  const versionAtStart = localMutationVersion;
  hydrationInFlight = (async () => {
    try {
      const response = await fetch(teamsApiUrl(), {
        method: "GET",
        credentials: "include",
      });
      if (!response.ok) {
        hasHydratedFromServer = true;
        return;
      }
      const data: unknown = await response.json();
      const decoded = decodeTeamState(data);
      if (Option.isNone(decoded)) {
        hasHydratedFromServer = true;
        return;
      }
      const serverState = decoded.value;
      // Avoid overwriting edits made while the initial GET was in flight.
      if (localMutationVersion !== versionAtStart) {
        hasHydratedFromServer = true;
        return;
      }
      if (isTeamStateEmpty(serverState) && !isTeamStateEmpty(storeState)) {
        // One-time automatic migration from localStorage["compose:teams:v2"] to SQLite.
        hasHydratedFromServer = true;
        await pushStateToServer(storeState);
        return;
      }
      storeState = serverState;
      writeLocalCache(serverState);
      hasHydratedFromServer = true;
      emit();
    } catch {
      // Offline or test harness without /api/teams: keep local cache active.
    } finally {
      hydrationInFlight = null;
    }
  })();
}

function writeTeamState(change: TeamState | ((current: TeamState) => TeamState)): void {
  const next = typeof change === "function" ? change(storeState) : change;
  if (Object.is(next, storeState)) return;
  localMutationVersion += 1;
  storeState = next;
  writeLocalCache(next);
  emit();
  schedulePersist(next);
}

/**
 * Single team per environment backed by SQLite (`/api/teams`) with localStorage
 * cache and automatic one-time migration from `compose:teams:v2`.
 */
export function useTeams() {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => empty);
  const shells = useQuietThreadShells();
  const sessions = teamSessions(state, shells);
  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- One-time hydration from server SQLite /api/teams store.
  useEffect(() => {
    ensureHydratedFromServer();
  }, []);
  const save = (change: TeamState | ((current: TeamState) => TeamState)) =>
    writeTeamState((current) => {
      const recovered = recoverTeams(current, teamSessions(current, shells));
      return typeof change === "function" ? change(recovered) : change;
    });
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

const instructions = `You are the Chief of Staff. I am the founder. Lead this project. Own architecture, decisions, image generation if needed, integration and verification. Your only direct reports are the Product Manager and SWE Manager. Start exactly one of each manager with delegate_task in async mode using those exact roles. Use orchestrator_capabilities.teamManagers to find existing managers and compose_thread_send to reuse them. Have managers coordinate directly with each other using compose_thread_send. Only escalate decisions that need you. Never use native subagents or separate top-level threads for Team work. The Product Manager alone delegates research, design and requirements to Product specialists. The SWE Manager alone delegates implementation and quality checks to engineers and testers. Workers report back through their own manager. Use delegate_task with the exact providerInstanceId and model in the following assignments. Pass the assignments to both managers. Product descendants use the Product specialists selection and engineering descendants use Engineering & testing. Never launch an unassigned role. Workers cannot delegate. Managers assign all work in their department. If nested delegation is unavailable, each manager must perform that work directly and report the limitation. Never launch specialists directly from the Chief of Staff. Check availability first and report unavailable models without substituting. Give each worker clear file ownership and acceptance checks. Write every handoff and report as one or two plain-language sentences for the person receiving it. Start with the message itself. Compose shows the sender and recipient, so omit address lines and To/From prefixes. Say what changed and what the user can do now, or what is blocked and what you need. Include the verification outcome when known. Avoid bare completion notices, task IDs and tool jargon. Pass these reporting instructions to every delegate. Reuse results, avoid duplicate work and keep existing permissions. Report actual outcomes and gaps.`;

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
