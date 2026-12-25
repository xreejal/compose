import { lazy, Suspense, useEffect, useState } from "react";
import { useGT } from "gt-react";
import { TeamWindow } from "./TeamWindow";
import { useTeams } from "./teamStore";

const CompanyChat = lazy(() => import("./CompanyChat"));
const openEvent = "compose:open-team-window";

export function openTeamWindow(projectKey?: string) {
  window.dispatchEvent(new CustomEvent(openEvent, { detail: projectKey ?? "" }));
}

// Single popped-out Team window (one team only, never spawns multiple team processes).
export function CompanyWindows() {
  const [projectKey, setProjectKey] = useState<string | null>(null);
  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Subscribes to the window custom event that pops out the single Team workspace.
  useEffect(() => {
    const open = (event: Event) => {
      const next = (event as CustomEvent<string>).detail || "";
      setProjectKey(next);
    };
    window.addEventListener(openEvent, open);
    return () => window.removeEventListener(openEvent, open);
  }, []);
  if (projectKey === null) return null;
  return <PoppedTeamWorkspace projectKey={projectKey} close={() => setProjectKey(null)} />;
}

function PoppedTeamWorkspace({ projectKey, close }: { projectKey: string; close: () => void }) {
  const gt = useGT();
  const [team] = useTeams();
  const resolvedKey = projectKey || team.selectedProjectKey || team.projects[0]?.key || "";
  if (!resolvedKey) return null;
  return (
    <TeamWindow persistent focusKey="compose-team" title={gt`Team`} onClose={close}>
      <Suspense fallback={<p className="p-6">{gt`Opening team…`}</p>}>
        <CompanyChat projectKey={resolvedKey} />
      </Suspense>
    </TeamWindow>
  );
}
