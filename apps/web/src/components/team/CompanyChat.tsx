import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "../../workspaceTitlebar";
import { lazy, Suspense, useLayoutEffect, useState } from "react";
import { threadRuntimeIsActive } from "@compose/client-runtime/state/models";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  ArrowUpRight,
  BookmarkPlus,
  Check,
  ChevronDown,
  Folder,
  MessagesSquare,
  Network,
  PanelsTopLeft,
  Plus,
  RotateCcw,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@compose/contracts";
import {
  scopedProjectKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@compose/client-runtime/environment";
import { cn, newThreadId } from "../../lib/utils";
import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useEnvironmentScope } from "../../state/session";
import { useProjects, useQuietThreadShells, useThreadProjection } from "../../state/entities";
import { openCommandPalette } from "../../commandPaletteBus";
import ChatView from "../ChatView";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { recordRecentModelFamilyPick } from "../chat/modelFamilyShortcuts";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { openTeamWindow } from "./CompanyWindows";
import type { TeamChatIntegration } from "./teamChatIntegration";
import {
  appendMemoryEntry,
  briefing,
  extractMemoryProposals,
  roleKeys,
  roles,
  teamAssignments,
  useTeams,
  type TeamProject,
  type TeamState,
} from "./teamStore";
import { useTeamModels } from "./useTeamModels";
import { chiefConversation, chiefMessage } from "./teamConversation";

const TeamWorkspace = lazy(() => import("./TeamWorkspace"));

type SheetTab = "roles" | "memory" | "views";

function formatUpdatedAt(ts: number | undefined): string | null {
  if (!ts) return null;
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function CompanyChat({
  projectKey,
  inline = false,
}: {
  projectKey: string;
  inline?: boolean;
}) {
  const gt = useGT();
  const [team, save] = useTeams();
  const navigate = useNavigate();
  const projects = useProjects()
    .filter((p) => !p.isScratch)
    .map((p) => ({ ...p, key: scopedProjectKey(scopeProjectRef(p.environmentId, p.id)) }));
  const shells = useQuietThreadShells(true);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>("roles");
  const [viewsOpen, setViewsOpen] = useState(false);
  const [viewsView, setViewsView] = useState<"org" | "log">("org");
  const [draftSeq, setDraftSeq] = useState(0);

  const project: TeamProject = team.projects.find((p) => p.key === projectKey) ?? {
    key: projectKey,
    memory: "",
  };
  const source = projects.find((p) => p.key === projectKey);
  const threadKey = project.threadKey ?? "";
  const thread = shells.find(
    (t) =>
      t.archivedAt === null &&
      t.projectId === source?.id &&
      t.environmentId === source?.environmentId &&
      scopedThreadKey(scopeThreadRef(t.environmentId, t.id)) === threadKey,
  );
  const scope = thread ? scopeThreadRef(thread.environmentId, thread.id) : null;
  const projection = useThreadProjection(scope)?.projection;
  const lines = chiefConversation(projection);

  const { environmentId, instanceEntries, modelOptionsByInstance, chosen, chief } = useTeamModels(
    team,
    source,
  );

  const needsInput =
    thread?.hasPendingApprovals ||
    thread?.hasPendingUserInput ||
    thread?.pendingSubagentRequest != null;
  const running = threadRuntimeIsActive(thread?.runtime) || thread?.latestRun?.status === "running";
  const canSend = useEnvironmentScope(source?.environmentId ?? null, AuthOrchestrationOperateScope);

  const draftId = source
    ? DraftId.make(`team:${source.environmentId}:${source.id}:${draftSeq}`)
    : null;
  const teamGroup = source ? { id: `team-${source.id}`, name: "Team" } : undefined;
  const draftThreadId = useComposerDraftStore((store) =>
    draftId ? (store.getDraftSession(draftId)?.threadId ?? null) : null,
  );

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Ensures the isolated Team draft exists in composerDraftStore before ChatView mounts it.
  useLayoutEffect(() => {
    if (!source || !draftId || !teamGroup || scope) return;
    const store = useComposerDraftStore.getState();
    const existing = store.getDraftSession(draftId);
    if (!existing) {
      const projectRef = scopeProjectRef(source.environmentId, source.id);
      store.setLogicalProjectDraftThreadId(projectKey, projectRef, draftId, {
        threadId: newThreadId(),
        group: teamGroup,
      });
    }
    if (chief?.selection) {
      const draft = store.getComposerDraft(draftId);
      if (!draft?.activeProvider) {
        store.setModelSelection(draftId, chief.selection);
      }
    }
  }, [source, draftId, teamGroup, scope, projectKey, chief?.selection]);

  const handledSet = new Set(project.handledProposals ?? []);
  const latestProposals = (() => {
    const proposals: string[] = [];
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]!;
      if (line.founder || line.streaming) continue;
      for (const candidate of extractMemoryProposals(line.text)) {
        if (!handledSet.has(candidate) && !proposals.includes(candidate)) {
          proposals.push(candidate);
        }
      }
      if (proposals.length > 0) break;
    }
    return proposals;
  })();

  function updateTeam(change: (current: TeamState) => TeamState) {
    save(change);
  }

  function updateProject(change: (current: TeamProject) => TeamProject) {
    updateTeam((current) => {
      const exists = current.projects.some((p) => p.key === projectKey);
      const projectsList = exists
        ? current.projects.map((p) => (p.key === projectKey ? change(p) : p))
        : [...current.projects, change(project)];
      return {
        ...current,
        selectedProjectKey: current.selectedProjectKey ?? projectKey,
        projects: projectsList,
      };
    });
  }

  function selectProject(nextKey: string) {
    updateTeam((current) => {
      const exists = current.projects.some((p) => p.key === nextKey);
      return {
        ...current,
        selectedProjectKey: nextKey,
        projects: exists ? current.projects : [...current.projects, { key: nextKey, memory: "" }],
      };
    });
  }

  function approveProposal(proposal: string) {
    updateProject((p) => ({
      ...p,
      memory: appendMemoryEntry(p.memory, proposal),
      memoryUpdatedAt: Date.now(),
      handledProposals: [...(p.handledProposals ?? []), proposal],
    }));
  }

  function dismissProposal(proposal: string) {
    updateProject((p) => ({
      ...p,
      handledProposals: [...(p.handledProposals ?? []), proposal],
    }));
  }

  function startFreshKeepMemory() {
    updateProject((p) => {
      const { threadKey: _old, ...rest } = p;
      const history = threadKey ? [...new Set([...(p.history ?? []), threadKey])] : p.history;
      return { ...rest, fresh: true, ...(history ? { history } : {}) };
    });
    setDraftSeq((n) => n + 1);
  }

  const updatedLabel = formatUpdatedAt(project.memoryUpdatedAt);
  const projectLabel = source?.title ?? gt`Unavailable project`;

  const teamIntegration: TeamChatIntegration | undefined = source
    ? {
        hideHeader: true,
        ...(teamGroup ? { group: teamGroup } : {}),
        title: gt`${{ title: source.title }} · Team`,
        transformMessageText: ({ text, modelSelection, isFirstMessage }) => {
          const context = briefing(
            { ...team, models: teamAssignments(team, modelSelection) },
            project,
            source.title,
          );
          return chiefMessage(isFirstMessage ? [] : lines, context, text);
        },
        onThreadCreated: (ref: ScopedThreadRef) => {
          const nextThreadKey = scopedThreadKey(ref);
          updateProject((p) => ({ ...p, fresh: false, threadKey: nextThreadKey }));
        },
        emptyState: {
          title: projectLabel,
          subtitle: gt`One team with isolated persistent memory for this project only.`,
        },
      }
    : undefined;

  return (
    <main className="flex h-dvh min-h-0 min-w-0 flex-1 flex-col text-sm">
      <header
        className={cn(
          "flex min-h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-2 border-b border-border/65 px-3",
          inline && COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <UsersRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">{gt`Team`}</span>
          <span className="text-muted-foreground/50">/</span>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-w-0 max-w-60"
                  aria-label={gt`Switch project`}
                />
              }
            >
              <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate">{projectLabel}</span>
              <ChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            </MenuTrigger>
            <MenuPopup align="start">
              {projects.map((p) => (
                <MenuItem key={p.key} onClick={() => selectProject(p.key)}>
                  <Folder className="size-3.5 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  {p.key === projectKey ? <Check className="size-3.5" aria-hidden /> : null}
                </MenuItem>
              ))}
              <MenuItem onClick={() => openCommandPalette({ open: "add-project" })}>
                <Plus className="size-3.5 text-muted-foreground" aria-hidden />
                <span>{gt`Add project folder…`}</span>
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {scope && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={gt`Org chart`}
              onClick={() => {
                setViewsView("org");
                setViewsOpen(true);
              }}
            >
              <Network className="size-3.5" />
              <span className="hidden sm:inline">{gt`Org chart`}</span>
            </Button>
          )}
          {threadKey ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={!canSend}
              title={gt`Start a fresh chat while keeping this project’s memory`}
              onClick={startFreshKeepMemory}
            >
              <RotateCcw className="size-3.5" />
              <span className="hidden md:inline">{gt`Start fresh`}</span>
            </Button>
          ) : null}
          {scope ? (
            <Button
              size="icon-sm"
              variant={needsInput ? "default" : "ghost"}
              title={gt`Open full chat`}
              aria-label={needsInput ? gt`Review request` : gt`Open full chat`}
              onClick={() => {
                void navigate({ to: "/$environmentId/$threadId", params: scope });
                window.focus();
              }}
            >
              <ArrowUpRight />
            </Button>
          ) : null}
          {inline ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Pop out team`}
              title={gt`Pop out team`}
              onClick={() => openTeamWindow(projectKey)}
            >
              <PanelsTopLeft />
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={sheetOpen ? "secondary" : "ghost"}
            aria-expanded={sheetOpen}
            onClick={() => setSheetOpen((open) => !open)}
          >
            {running ? <span aria-hidden className="size-1.5 rounded-full bg-success" /> : null}
            <span>{gt`Team sheet`}</span>
            {latestProposals.length > 0 ? (
              <span className="rounded-full bg-foreground/12 px-1.5 py-0.5 font-mono text-3xs tabular-nums">
                {latestProposals.length}
              </span>
            ) : null}
          </Button>
        </div>
      </header>

      {latestProposals.length > 0 && (
        <section
          aria-label={gt`Suggested memory`}
          className="shrink-0 border-b border-border/60 bg-card/60 px-4 py-2"
        >
          <div className="mx-auto flex max-w-(--chat-content-max-width) flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-2xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <BookmarkPlus className="size-3.5" aria-hidden />
                {gt`Save to ${projectLabel} memory?`}
              </span>
              <button
                type="button"
                className="cursor-pointer hover:text-foreground"
                onClick={() => {
                  setSheetTab("memory");
                  setSheetOpen(true);
                }}
              >
                {gt`Edit memory`}
              </button>
            </div>
            <div className="space-y-1">
              {latestProposals.map((proposal) => (
                <div key={proposal} className="flex items-start gap-2 text-xs">
                  <span className="min-w-0 flex-1 text-foreground">{proposal}</span>
                  <Button size="xs" variant="outline" onClick={() => approveProposal(proposal)}>
                    <Check className="size-3" />
                    {gt`Save`}
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={gt`Dismiss suggestion`}
                    onClick={() => dismissProposal(proposal)}
                  >
                    <X className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {scope && teamIntegration ? (
            <ChatView
              key={threadKey}
              environmentId={scope.environmentId}
              threadId={scope.threadId}
              routeKind="server"
              team={teamIntegration}
            />
          ) : source && draftId && draftThreadId && teamIntegration ? (
            <ChatView
              key={draftId}
              environmentId={source.environmentId}
              threadId={draftThreadId}
              routeKind="draft"
              draftId={draftId}
              team={teamIntegration}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-5 text-center">
              <p className="text-sm text-muted-foreground">{gt`Unavailable project`}</p>
            </div>
          )}
        </div>

        {/* Slim 3-tab slide-over Team sheet (Roles · Memory · Views) */}
        {sheetOpen && (
          <aside
            aria-label={gt`Team sheet`}
            className="flex w-80 max-w-full shrink-0 flex-col border-l border-border/65 bg-popover/75"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
              <div className="flex items-center gap-0.5 rounded-lg bg-foreground/4 p-0.5">
                {(["roles", "memory", "views"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={cn(
                      "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      sheetTab === tab
                        ? "bg-foreground/12 text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setSheetTab(tab)}
                  >
                    {tab === "roles" ? gt`Roles` : tab === "memory" ? gt`Memory` : gt`Views`}
                  </button>
                ))}
              </div>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Close team sheet`}
                onClick={() => setSheetOpen(false)}
              >
                <X className="size-3.5" />
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
              {sheetTab === "roles" && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {gt`Model changes apply to new turns. Current turns keep their model. Unset roles inherit Chief of Staff.`}
                  </p>
                  {roleKeys.map((roleKey) => {
                    const selected = chosen(roleKey);
                    const hasOverride = team.models?.[roleKey] !== undefined;
                    const isUnavailable = hasOverride && !selected;
                    const fallbackId = instanceEntries[0]?.instanceId;
                    const defaultLabel =
                      roleKey === "chief" ? gt`Project default` : gt`Same as Chief`;
                    return (
                      <div
                        key={roleKey}
                        className="space-y-1.5 rounded-lg border border-border/65 bg-foreground/2 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                            <span
                              aria-hidden
                              className={cn(
                                "size-1.5 rounded-full",
                                roleKey === "chief" && running
                                  ? "bg-success"
                                  : "bg-muted-foreground/40",
                              )}
                            />
                            {roles[roleKey]}
                          </span>
                          {hasOverride ? (
                            <button
                              type="button"
                              className="cursor-pointer text-2xs text-muted-foreground hover:text-foreground"
                              onClick={() =>
                                updateTeam((current) => {
                                  const models = { ...current.models };
                                  delete models[roleKey];
                                  return { ...current, models };
                                })
                              }
                            >
                              {gt`Reset`}
                            </button>
                          ) : null}
                        </div>
                        {instanceEntries.length > 0 && fallbackId ? (
                          <ProviderModelPicker
                            environmentId={environmentId}
                            activeInstanceId={selected?.selection.instanceId ?? fallbackId}
                            model={selected?.selection.model ?? ""}
                            lockedProvider={null}
                            instanceEntries={instanceEntries}
                            modelOptionsByInstance={modelOptionsByInstance}
                            triggerAriaLabel={roles[roleKey]}
                            {...(selected
                              ? {}
                              : {
                                  triggerLabel: isUnavailable
                                    ? gt`Unavailable · choose another`
                                    : defaultLabel,
                                })}
                            onInstanceModelChange={(instanceId, model) => {
                              recordRecentModelFamilyPick({ instanceId, model });
                              updateTeam((current) => ({
                                ...current,
                                models: {
                                  ...current.models,
                                  [roleKey]: { instanceId, model },
                                },
                              }));
                              if (roleKey === "chief" && draftId && !scope) {
                                useComposerDraftStore
                                  .getState()
                                  .setModelSelection(draftId, { instanceId, model });
                              }
                            }}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {gt`No providers ready`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {sheetTab === "memory" && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 rounded-lg border border-border/65 bg-foreground/2 px-2.5 py-2 text-2xs text-muted-foreground">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                    <span>
                      {gt`Isolated to ${projectLabel} only. Never read by or shared with other projects.`}
                    </span>
                  </div>
                  {latestProposals.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-3xs font-medium tracking-wider text-muted-foreground uppercase">
                        {gt`Proposed`}
                      </div>
                      {latestProposals.map((proposal) => (
                        <div
                          key={proposal}
                          className="space-y-1.5 rounded-lg border border-border/65 bg-card p-2 text-xs"
                        >
                          <p className="text-foreground">{proposal}</p>
                          <div className="flex gap-1.5">
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => approveProposal(proposal)}
                            >
                              {gt`Save`}
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => dismissProposal(proposal)}
                            >
                              {gt`Dismiss`}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-3xs font-medium tracking-wider text-muted-foreground uppercase">
                      <span>{gt`Saved memory`}</span>
                      {updatedLabel ? (
                        <span className="font-normal tracking-normal normal-case">
                          {updatedLabel}
                        </span>
                      ) : null}
                    </div>
                    <textarea
                      className="min-h-48 w-full resize-y rounded-lg border border-border/75 bg-background/70 p-2.5 text-xs leading-relaxed outline-none focus:border-foreground/30"
                      aria-label={gt`Project memory`}
                      placeholder={gt`Architecture decisions, conventions, and goals for ${projectLabel}…`}
                      value={project.memory}
                      onChange={(e) => {
                        const memory = e.target.value;
                        updateProject((p) => ({
                          ...p,
                          memory,
                          memoryUpdatedAt: Date.now(),
                        }));
                      }}
                    />
                  </div>
                </div>
              )}

              {sheetTab === "views" && (
                <div className="space-y-2.5">
                  <p className="text-xs text-muted-foreground">
                    {gt`Scoped strictly to ${projectLabel}.`}
                  </p>
                  <button
                    type="button"
                    disabled={!scope}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border/65 bg-foreground/2 px-3 py-2.5 text-left text-xs hover:bg-foreground/6 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => {
                      setViewsView("org");
                      setViewsOpen(true);
                    }}
                  >
                    <Network className="size-4 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground">{gt`Org chart`}</div>
                      <div className="text-2xs text-muted-foreground">
                        {gt`Hierarchy & reporting lines`}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!scope}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border/65 bg-foreground/2 px-3 py-2.5 text-left text-xs hover:bg-foreground/6 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => {
                      setViewsView("log");
                      setViewsOpen(true);
                    }}
                  >
                    <MessagesSquare className="size-4 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground">{gt`Chat log`}</div>
                      <div className="text-2xs text-muted-foreground">
                        {gt`Messages between managers and workers`}
                      </div>
                    </div>
                  </button>
                  {!scope ? (
                    <p className="text-2xs text-muted-foreground">
                      {gt`Send a first message to activate project views.`}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {scope && viewsOpen && (
        <Suspense fallback={null}>
          <TeamWorkspace
            scope={scope}
            started
            team={team}
            project={project}
            open={viewsOpen}
            setOpen={setViewsOpen}
            initialView={viewsView}
          />
        </Suspense>
      )}
    </main>
  );
}
