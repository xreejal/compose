import { scopedThreadKey } from "@compose/client-runtime/environment";
import type { ScopedThreadRef } from "@compose/contracts";
import { UsersRound } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useGT } from "gt-react";

import { findTeamProject, useTeams, type TeamProject, type TeamState } from "./teamStore";

const TeamWorkspace = lazy(() => import("./TeamWorkspace"));

interface ButtonProps {
  scope: ScopedThreadRef;
  started: boolean;
  insert?: (text: string) => boolean;
}

export interface TeamProps extends ButtonProps {
  team: TeamState;
  project: TeamProject;
}

export function TeamButton(props: ButtonProps) {
  const [team, , sessions] = useTeams();
  const session = sessions.find((s) => s.threadKey === scopedThreadKey(props.scope));
  const project =
    findTeamProject(team, props.scope) ?? team.projects.find((p) => p.key === session?.key);
  return project ? <SessionButton {...props} team={team} project={project} /> : null;
}

function SessionButton(props: TeamProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="inline-flex cursor-pointer shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground [-webkit-app-region:no-drag]"
        aria-label={gt`Orchestration`}
        onClick={() => setOpen(true)}
      >
        <UsersRound size={15} />
        <span className="hidden md:inline">{gt`Team views`}</span>
      </button>
      {open && (
        <Suspense fallback={<span aria-live="polite">…</span>}>
          <TeamWorkspace {...props} open={open} setOpen={setOpen} />
        </Suspense>
      )}
    </>
  );
}
