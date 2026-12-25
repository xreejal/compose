import { EnvironmentId, ProjectId, ThreadId } from "@compose/contracts";
import { expect, it } from "vite-plus/test";
import { recoverTeams, selectSession, teamSessions } from "./teamSessions";

const projectId = ProjectId.make("project");
const shell = {
  environmentId: EnvironmentId.make("local"),
  projectId,
  id: ThreadId.make("first"),
  title: "Renamed",
  group: { id: "team-project", name: "Team" },
  archivedAt: null,
  createdAt: "2026-12-01T00:00:00Z",
};
it("recovers the latest team per environment, preserving old sessions without matching ordinary titles", () => {
  const sessions = teamSessions({ projects: [] }, [
    shell,
    { ...shell, id: ThreadId.make("second"), createdAt: "2026-12-02T00:00:00Z" },
    { ...shell, environmentId: EnvironmentId.make("other") },
    { ...shell, id: ThreadId.make("normal"), title: "project · Team", group: null },
    { ...shell, id: ThreadId.make("archived"), archivedAt: shell.createdAt },
  ]);
  expect(sessions).toHaveLength(3);
  const state = recoverTeams({ projects: [] }, sessions);
  expect(state.projects).toHaveLength(2);
  const latest = sessions[0]!;
  expect(state.projects[0]?.threadKey).toEqual(latest.threadKey);
  const old = sessions.find((s) => s.key === latest.key && s.threadKey !== latest.threadKey)!;
  const selected = selectSession(state, old.key, old.threadKey);
  expect(recoverTeams(selected, sessions).projects[0]?.threadKey).toBe(old.threadKey);
  const fresh = { key: old.key, memory: "remember", fresh: true };
  expect(recoverTeams({ projects: [fresh] }, sessions).projects[0]).toEqual(fresh);
});
