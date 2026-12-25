import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "../../workspaceTitlebar";
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { threadRuntimeIsActive } from "@compose/client-runtime/state/models";
import { Link, useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  ArrowUp,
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
  Square,
  UsersRound,
  X,
} from "lucide-react";
import {
  AuthOrchestrationOperateScope,
  ProviderInstanceId,
  type ScopedThreadRef,
} from "@compose/contracts";
import {
  scopedProjectKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@compose/client-runtime/environment";
import { squashAtomCommandFailure } from "@compose/client-runtime/state/runtime";
import { observeResize } from "../../lib/observeResize";
import { cn, newMessageId, newThreadId } from "../../lib/utils";
import { useEnvironmentScope } from "../../state/session";
import {
  useProjects,
  useQuietThreadShells,
  useThreadError,
  useThreadHistory,
  useThreadProjection,
  useThreadStatus,
  waitForThreadShell,
} from "../../state/entities";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { useAtomCommand } from "../../state/use-atom-command";
import { openCommandPalette } from "../../commandPaletteBus";
import ChatMarkdown from "../ChatMarkdown";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import {
  recordRecentModelFamilyPick,
  resolveModelFamilyShortcuts,
} from "../chat/modelFamilyShortcuts";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { openTeamWindow } from "./CompanyWindows";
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
import { chiefConversation, chiefMessage, founderText, type ChatLine } from "./teamConversation";

const TeamWorkspace = lazy(() => import("./TeamWorkspace"));
const useChatDrafts = create<Record<string, string>>(() => ({}));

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

function Transcript({
  lines,
  scope,
  cwd,
  status,
}: {
  lines: readonly ChatLine[];
  scope: ScopedThreadRef | null;
  cwd: string | undefined;
  status: string;
}) {
  const gt = useGT();
  const history = useThreadHistory(scope);
  const load = useAtomCommand(threadEnvironment.loadEarlierHistory);
  const viewport = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Keeps the chat transcript scrolled to the bottom while following live output.
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const scroll = () => {
      if (follow.current) node.scrollTop = node.scrollHeight;
    };
    scroll();
    return observeResize([node, node.firstElementChild!], scroll);
  }, []);
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both"
      ref={viewport}
      onScroll={(e) => {
        const node = e.currentTarget;
        follow.current = node.scrollHeight - node.clientHeight - node.scrollTop < 60;
      }}
    >
      <div
        role="log"
        aria-label={gt`Chief of Staff conversation`}
        className="mx-auto w-full max-w-3xl space-y-6 px-5 py-6"
      >
        {scope && history.hasMoreHistory && (
          <Button
            size="sm"
            variant="ghost"
            disabled={history.loading}
            onClick={() => {
              follow.current = false;
              void load({
                environmentId: scope.environmentId,
                input: { threadId: scope.threadId },
              });
            }}
          >
            {history.loading ? gt`Loading…` : gt`Load earlier messages`}
          </Button>
        )}
        {history.error && <p role="alert">{history.error}</p>}
        {lines.map((line) =>
          line.founder ? (
            <article
              key={line.id}
              aria-label={gt`You`}
              className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-foreground/6 px-4 py-2.5 text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {founderText(line.text)}
            </article>
          ) : (
            <article key={line.id} className="min-w-0 [overflow-wrap:anywhere]">
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">{gt`Chief of Staff`}</h3>
              <ChatMarkdown
                text={line.text}
                cwd={cwd}
                threadRef={scope ?? undefined}
                environmentId={scope?.environmentId}
                isStreaming={line.streaming}
                streamingId={line.id}
              />
            </article>
          ),
        )}
        {status && (
          <p role="status" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {status}
          </p>
        )}
      </div>
    </div>
  );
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
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn);

  const [pending, setPending] = useState<{
    id: string;
    text: string;
    threadKey: string;
    origin: string;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>("roles");
  const [viewsOpen, setViewsOpen] = useState(false);
  const [viewsView, setViewsView] = useState<"org" | "log">("org");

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
  const sync = useThreadStatus(scope);
  const syncError = useThreadError(scope);
  const lines = chiefConversation(projection);
  const draftKey = `team:${projectKey}`;
  const text = useChatDrafts((state) => state[draftKey] ?? "");
  function writeDraft(value: string) {
    useChatDrafts.setState({ [draftKey]: value });
  }

  const {
    environmentId,
    instanceEntries,
    modelOptionsByInstance,
    catalog,
    chosen,
    chief,
    defaults,
    unavailable,
  } = useTeamModels(team, source);

  const slashMatch = /(?:^|\s)\/([a-z0-9-]*)$/i.exec(text);
  const familyShortcuts = slashMatch
    ? resolveModelFamilyShortcuts({
        instanceEntries,
        modelOptionsByInstance,
      }).filter((item) => item.family.startsWith((slashMatch[1] ?? "").toLowerCase()))
    : [];

  const needsInput =
    thread?.hasPendingApprovals ||
    thread?.hasPendingUserInput ||
    thread?.pendingSubagentRequest != null;
  const running = threadRuntimeIsActive(thread?.runtime) || thread?.latestRun?.status === "running";
  const failed = thread?.runtime?.status === "failed" || thread?.latestRun?.status === "failed";
  const canSend = useEnvironmentScope(source?.environmentId ?? null, AuthOrchestrationOperateScope);
  const disabled =
    !canSend ||
    !source ||
    !chief ||
    unavailable.length > 0 ||
    !!needsInput ||
    !!(threadKey && (!thread || sync !== "live")) ||
    sending;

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
    setError("");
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

  function applyFamilyShortcut(family: {
    instanceId: ProviderInstanceId;
    model: string;
    modelDisplayName: string;
  }) {
    recordRecentModelFamilyPick({
      instanceId: family.instanceId,
      model: family.model,
      name: family.modelDisplayName,
    });
    updateTeam((current) => ({
      ...current,
      models: {
        ...current.models,
        chief: { instanceId: family.instanceId, model: family.model },
      },
    }));
    if (slashMatch) {
      const startIndex = slashMatch.index + (slashMatch[0].startsWith("/") ? 0 : 1);
      writeDraft(text.slice(0, startIndex).trimEnd());
    }
  }

  function startFreshKeepMemory() {
    updateProject((p) => {
      const { threadKey: _old, ...rest } = p;
      const history = threadKey ? [...new Set([...(p.history ?? []), threadKey])] : p.history;
      return { ...rest, fresh: true, ...(history ? { history } : {}) };
    });
    writeDraft("");
    setPending(null);
  }

  async function send() {
    if (disabled || lock.current || !source || !chief || !text.trim()) return;
    lock.current = true;
    setSending(true);
    setError("");
    try {
      const envId = source.environmentId;
      const threadId = thread?.id ?? newThreadId();
      const ref = scopeThreadRef(envId, threadId);
      const nextThreadKey = scopedThreadKey(ref);
      const runtimeMode = thread?.runtimeMode ?? defaults.defaultRuntimeMode;
      const modelSelection = chief.selection;
      const createdAt = new Date().toISOString();
      const context = briefing(
        { ...team, models: teamAssignments(team, modelSelection) },
        project,
        source.title,
      );
      const messageId = newMessageId();
      setPending({ id: messageId, text: text.trim(), threadKey: nextThreadKey, origin: draftKey });
      const result = await start({
        environmentId: envId,
        input: {
          threadId,
          createdAt,
          modelSelection,
          runtimeMode,
          interactionMode: thread?.interactionMode ?? "default",
          message: {
            messageId,
            role: "user",
            attachments: [],
            text: chiefMessage(lines, context, text.trim()),
          },
          ...(thread
            ? {}
            : {
                bootstrap: {
                  createThread: {
                    projectId: source.id,
                    title: gt`${{ title: source.title }} · Team`,
                    createdAt,
                    modelSelection,
                    runtimeMode,
                    interactionMode: "default",
                    branch: null,
                    worktreePath: null,
                    group: { id: `team-${source.id}`, name: "Team" },
                  },
                },
              }),
        },
      });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      if (useChatDrafts.getState()[draftKey] === text) writeDraft("");
      if (!thread) {
        updateProject((p) => ({ ...p, fresh: false, threadKey: nextThreadKey }));
        if (!(await waitForThreadShell(ref))) {
          setError(gt`Message sent. Still waiting for the conversation to sync.`);
        }
      }
    } catch (reason) {
      setPending(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      lock.current = false;
      setSending(false);
    }
  }

  const optimistic =
    pending &&
    (pending.threadKey === threadKey || (sending && pending.origin === draftKey)) &&
    !lines.some((l) => l.id === pending.id);
  if (pending && pending.threadKey === threadKey && !optimistic && !sending) setPending(null);

  const status = sending
    ? gt`Sending…`
    : (syncError?.message ??
      (threadKey && (!thread || sync === "deleted")
        ? gt`Conversation unavailable. Start fresh to keep this project’s memory.`
        : threadKey && sync !== "live"
          ? gt`Loading conversation…`
          : needsInput
            ? gt`Your team needs a response.`
            : running
              ? gt`Chief of Staff is working…`
              : failed
                ? thread?.runtime?.lastError || gt`The last run failed. Open full chat for details.`
                : optimistic
                  ? gt`Starting…`
                  : ""));

  const updatedLabel = formatUpdatedAt(project.memoryUpdatedAt);
  const projectLabel = source?.title ?? gt`Unavailable project`;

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
              disabled={sending}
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

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {threadKey || optimistic ? (
            <Transcript
              key={threadKey || "optimistic"}
              lines={
                optimistic && pending
                  ? [...lines, { ...pending, founder: true, streaming: false }]
                  : lines
              }
              scope={scope}
              cwd={thread?.worktreePath ?? source?.workspaceRoot}
              status={status}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-auto scrollbar-gutter-both px-5">
              <div className="m-auto w-full max-w-lg space-y-2.5 py-6 text-center">
                <h1 className="text-xl font-medium tracking-tight text-foreground">
                  {projectLabel}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {gt`One team with isolated persistent memory for this project only.`}
                </p>
              </div>
            </div>
          )}

          {source ? (
            <footer className="mx-auto w-full max-w-3xl shrink-0 space-y-2 px-4 pb-5">
              {latestProposals.length > 0 && (
                <section
                  aria-label={gt`Suggested memory`}
                  className="rounded-xl border border-border/75 bg-card/65 px-3.5 py-2.5"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-2xs font-medium text-muted-foreground">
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
                  <div className="space-y-1.5">
                    {latestProposals.map((proposal) => (
                      <div key={proposal} className="flex items-start gap-2 text-xs">
                        <span className="min-w-0 flex-1 text-foreground">{proposal}</span>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => approveProposal(proposal)}
                        >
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
                </section>
              )}

              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}
              {!canSend ? (
                <p role="status" className="text-xs text-muted-foreground">
                  {gt`You have read-only access to this project.`}
                </p>
              ) : !catalog.length ? (
                <p role="status" className="text-xs text-muted-foreground">
                  <Link className="underline" to="/settings/providers">
                    {gt`Connect a model provider`}
                  </Link>
                </p>
              ) : unavailable.length ? (
                <p role="alert" className="text-xs text-warning-foreground">
                  {gt`Unavailable models`} · {unavailable.map((role) => roles[role]).join(", ")}{" "}
                  <button
                    type="button"
                    className="cursor-pointer underline"
                    onClick={() => {
                      setSheetTab("roles");
                      setSheetOpen(true);
                    }}
                  >
                    {gt`Open team sheet`}
                  </button>
                </p>
              ) : null}

              {familyShortcuts.length > 0 && (
                <div
                  role="listbox"
                  aria-label={gt`Model shortcuts`}
                  className="flex flex-wrap gap-1 rounded-xl border border-border/75 bg-popover p-1.5 shadow-md"
                >
                  {familyShortcuts.slice(0, 6).map((item) => (
                    <button
                      key={item.family}
                      type="button"
                      role="option"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-foreground hover:bg-foreground/8"
                      onClick={() => applyFamilyShortcut(item)}
                    >
                      <span className="font-mono text-2xs text-muted-foreground">{item.label}</span>
                      <span>{item.modelDisplayName}</span>
                    </button>
                  ))}
                </div>
              )}

              <form
                className="space-y-2 rounded-2xl border border-border/80 bg-card p-3 focus-within:border-foreground/25"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <textarea
                  className="block max-h-40 min-h-14 w-full resize-none bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted-foreground/70 [field-sizing:content]"
                  rows={2}
                  aria-label={gt`Message Chief of Staff`}
                  placeholder={gt`Start composing for ${projectLabel}, or type /astra…`}
                  value={text}
                  readOnly={sending}
                  onChange={(e) => writeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Tab" && familyShortcuts.length > 0) {
                      e.preventDefault();
                      applyFamilyShortcut(familyShortcuts[0]!);
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <div className="flex items-center justify-between gap-3">
                  {instanceEntries.length > 0 ? (
                    <ProviderModelPicker
                      environmentId={environmentId}
                      activeInstanceId={
                        chief?.selection.instanceId ?? instanceEntries[0]!.instanceId
                      }
                      model={chief?.selection.model ?? ""}
                      lockedProvider={null}
                      instanceEntries={instanceEntries}
                      modelOptionsByInstance={modelOptionsByInstance}
                      disabled={sending}
                      triggerAriaLabel={gt`Chief of Staff model`}
                      {...(chief ? {} : { triggerLabel: gt`Choose model…` })}
                      onInstanceModelChange={(instanceId, model) => {
                        recordRecentModelFamilyPick({ instanceId, model });
                        updateTeam((current) => ({
                          ...current,
                          models: { ...current.models, chief: { instanceId, model } },
                        }));
                      }}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">{gt`No providers ready`}</span>
                  )}
                  {running && thread && !text.trim() ? (
                    <Button
                      type="button"
                      size="icon"
                      aria-label={gt`Stop`}
                      disabled={!canSend || sending}
                      onClick={() =>
                        void interrupt({
                          environmentId: thread.environmentId,
                          input: {
                            threadId: thread.id,
                            ...(thread.runtime?.activeRunId
                              ? { runId: thread.runtime.activeRunId }
                              : {}),
                          },
                        })
                      }
                    >
                      <Square />
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      size="icon"
                      disabled={disabled || !text.trim()}
                      aria-label={gt`Send`}
                      title={gt`Send`}
                    >
                      <ArrowUp />
                    </Button>
                  )}
                </div>
              </form>
            </footer>
          ) : null}
        </div>

        {/* Concept A: slim 3-tab slide-over Team sheet (Roles · Memory · Views) */}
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
                    {gt`One team shared across projects. Unset roles inherit Chief of Staff.`}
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
