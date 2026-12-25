import {
  scopedProjectKey,
  scopeProjectRef,
  scopedThreadKey,
  scopeThreadRef,
} from "@compose/client-runtime/environment";
import type { EnvironmentThreadShell } from "@compose/client-runtime/state/shell";
import type { TeamState } from "./teamStore";

type SessionShell = Pick<
  EnvironmentThreadShell,
  "environmentId" | "id" | "projectId" | "group" | "archivedAt" | "createdAt" | "title"
>;

export function teamSessions(state: TeamState, shells: readonly SessionShell[]) {
  const saved = new Map(state.projects.map((p) => [p.key, p]));
  return shells
    .flatMap((t) => {
      if (t.archivedAt !== null) return [];
      const key = scopedProjectKey(scopeProjectRef(t.environmentId, t.projectId));
      const threadKey = scopedThreadKey(scopeThreadRef(t.environmentId, t.id));
      const project = saved.get(key);
      if (
        t.group?.id !== `team-${t.projectId}` &&
        project?.threadKey !== threadKey &&
        !project?.history?.includes(threadKey)
      )
        return [];
      return [{ key, threadKey, title: t.title, createdAt: t.createdAt }];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function recoverTeams(
  state: TeamState,
  sessions: ReturnType<typeof teamSessions>,
): TeamState {
  const projects = new Map(state.projects.map((p) => [p.key, p]));
  for (const { key, threadKey } of sessions) {
    const project = projects.get(key);
    if (!project?.threadKey && !project?.fresh) {
      projects.set(key, { memory: "", ...project, key, threadKey });
    }
  }
  return { ...state, projects: [...projects.values()] };
}

export function selectSession(state: TeamState, key: string, threadKey: string): TeamState {
  return {
    ...state,
    selectedProjectKey: key,
    projects: state.projects.map((p) => (p.key === key ? { ...p, threadKey, fresh: false } : p)),
  };
}
