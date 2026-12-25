import { useGT } from "gt-react";
import { Folder, Plus, ShieldCheck, UsersRound } from "lucide-react";
import { scopedProjectKey, scopeProjectRef } from "@compose/client-runtime/environment";
import { openCommandPalette } from "../../commandPaletteBus";
import { useProjects } from "../../state/entities";
import { Button } from "../ui/button";
import CompanyChat from "./CompanyChat";
import { useTeams } from "./teamStore";

/**
 * Single-team workspace entry: pick a project (each with its own isolated
 * persistent memory) and go straight into the project chat + Team sheet.
 */
export function TeamsPage() {
  const gt = useGT();
  const [team, save] = useTeams();
  const projects = useProjects()
    .filter((p) => !p.isScratch)
    .map((p) => ({ ...p, key: scopedProjectKey(scopeProjectRef(p.environmentId, p.id)) }));

  const activeKey =
    team.selectedProjectKey && projects.some((p) => p.key === team.selectedProjectKey)
      ? team.selectedProjectKey
      : projects.find((p) => team.projects.some((tp) => tp.key === p.key))?.key;

  if (activeKey) {
    return <CompanyChat key={activeKey} projectKey={activeKey} inline />;
  }

  return (
    <main className="flex h-dvh min-w-0 flex-1 flex-col text-sm">
      <div className="h-[var(--workspace-topbar-height)] shrink-0 [-webkit-app-region:drag]" />
      <div className="flex min-h-0 flex-1 overflow-auto scrollbar-gutter-both px-5 py-8">
        <div className="m-auto w-full max-w-lg space-y-6">
          <header className="space-y-2">
            <UsersRound className="mb-3 size-7 text-muted-foreground" aria-hidden />
            <h1 className="text-2xl font-medium tracking-tight">{gt`Team`}</h1>
            <p className="text-muted-foreground">
              {gt`One team across your device. Choose a project to open its isolated workspace and persistent memory.`}
            </p>
          </header>

          <div className="space-y-2">
            {projects.map((p) => {
              const saved = team.projects.find((tp) => tp.key === p.key);
              const hasMemory = Boolean(saved?.memory.trim());
              return (
                <button
                  key={p.key}
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border/75 bg-card/60 p-3.5 text-left transition-colors hover:border-border hover:bg-foreground/4"
                  onClick={() =>
                    save((current) => {
                      const exists = current.projects.some((tp) => tp.key === p.key);
                      return {
                        ...current,
                        selectedProjectKey: p.key,
                        projects: exists
                          ? current.projects
                          : [...current.projects, { key: p.key, memory: "" }],
                      };
                    })
                  }
                >
                  <Folder className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-foreground">{p.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {hasMemory ? gt`Memory saved · isolated` : p.workspaceRoot}
                    </span>
                  </span>
                  <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
            <Button variant="outline" onClick={() => openCommandPalette({ open: "add-project" })}>
              <Plus className="size-3.5" />
              {gt`Add a new folder`}
            </Button>
            <span className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground">
              <ShieldCheck className="size-3.5 text-success" aria-hidden />
              {gt`No cross-project memory`}
            </span>
          </div>
        </div>
      </div>
    </main>
  );
}
