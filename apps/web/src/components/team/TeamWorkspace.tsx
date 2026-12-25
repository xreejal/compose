import { useState } from "react";
import { useGT } from "gt-react";
import { AlertCircle, Network, MessagesSquare } from "lucide-react";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import { useProjects } from "../../state/entities";
import { scopedProjectKey, scopeProjectRef } from "@compose/client-runtime/environment";
import { useTeamModels } from "./useTeamModels";
import type { TeamProps } from "./TeamButton";
import { TeamViews } from "./TeamViews";
import { useTeam, type TeamData } from "./useTeam";
import { buildChatSections, buildCompanyNames } from "./teamPresentation";
import {
  appendMemoryEntry,
  briefing,
  roleKeys,
  roles,
  teamAssignments,
  TeamModels,
  useTeams,
} from "./teamStore";

interface Props extends TeamProps {
  open: boolean;
  setOpen: (value: boolean) => void;
  initialView?: "org" | "log";
}

export default function TeamWorkspace(props: Props) {
  return props.started ? (
    <Connected {...props} />
  ) : (
    <Workspace {...props} members={[]} entries={[]} />
  );
}

function Connected(props: Props) {
  const data = useTeam(props.scope);
  return <Workspace {...props} {...data} />;
}

function Workspace({
  open,
  setOpen,
  insert,
  members,
  entries,
  started,
  team,
  project,
  initialView = "org",
}: Props & TeamData) {
  const gt = useGT();
  const source = useProjects().find(
    (p) => scopedProjectKey(scopeProjectRef(p.environmentId, p.id)) === project.key,
  );
  const projectTitle = source?.title ?? project.key;
  const { chief, unavailable } = useTeamModels(team, source);
  const models = teamAssignments(team, chief?.selection);
  const [selected, select] = useState<string | null>(null);
  const [, save] = useTeams();
  const latest = entries
    .findLast(
      (e) =>
        e.kind === "message" &&
        e.from === (selected ?? members.find((m) => m.parentId === null)?.id),
    )
    ?.text.trim();
  const [view, setView] = useState<"org" | "log">(initialView);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [setup, setSetup] = useState(!started || members.length < 2);
  const quickRooms = (() => {
    if (!started || members.length === 0) return [];
    const { metaById, displayMemberById, displayMemberByName } = buildCompanyNames(
      members,
      entries,
    );
    const byId = new Map(members.map((m) => [m.id, m]));
    const byName = new Map<string, (typeof members)[number]>();
    for (const m of members) {
      if (!byName.has(m.name)) byName.set(m.name, m);
      const disp = displayMemberById.get(m.id);
      if (disp && !byName.has(disp.name)) byName.set(disp.name, m);
    }
    const resolveId = (key: string | undefined) => {
      if (!key) return undefined;
      return (
        displayMemberById.get(key)?.id ??
        byId.get(key)?.id ??
        displayMemberByName.get(key)?.id ??
        byName.get(key)?.id
      );
    };
    return buildChatSections(members, entries, metaById, displayMemberById, resolveId)
      .flatMap((section) => section.channels)
      .filter((ch) => (ch.roomType === "pair" || ch.roomType === "group") && ch.count > 0);
  })();
  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-h-[88dvh] w-[min(95vw,1140px)] max-w-[1140px] overflow-hidden">
          <div className="px-5 pt-5 pb-3">
            <DialogTitle>
              {projectTitle} · {gt`Team`}
            </DialogTitle>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={view === "org" ? "secondary" : "ghost"}
                aria-pressed={view === "org"}
                onClick={() => setView("org")}
              >
                <Network />
                {gt`Org chart`}
              </Button>
              <Button
                size="sm"
                variant={view === "log" ? "secondary" : "ghost"}
                aria-pressed={view === "log"}
                onClick={() => setView("log")}
              >
                <MessagesSquare />
                {gt`Chat log`}
              </Button>
            </div>
          </div>
          <div className="min-h-0 overflow-y-auto border-t px-5 py-4">
            {started && open && (
              <TeamModels.Provider value={models}>
                <TeamViews
                  members={members}
                  entries={entries}
                  selected={selected}
                  onSelect={select}
                  view={view}
                  onView={setView}
                  channelId={channelId}
                  onChannelChange={setChannelId}
                />
                {view === "org" && quickRooms.length > 0 && (
                  <section
                    aria-label={gt`Conversation rooms`}
                    className="mt-4 rounded-xl border border-border/75 bg-card/60 p-3.5"
                  >
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          {gt`Conversation rooms`}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {gt`Jump straight into who said what across each reporting layer.`}
                        </p>
                      </div>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setChannelId("overview");
                          select(null);
                          setView("log");
                        }}
                      >
                        {gt`All conversations`}
                      </Button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {quickRooms.map((room) => (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => {
                            select(null);
                            setChannelId(room.id);
                            setView("log");
                          }}
                          className="flex flex-col items-start gap-1 rounded-lg border border-border/70 bg-background/70 px-3 py-2 text-left transition-colors hover:border-border hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                          <span className="flex w-full items-center justify-between gap-2 text-xs font-medium text-foreground">
                            <span className="flex min-w-0 items-center gap-1.5">
                              {room.isLive ? (
                                <span
                                  aria-hidden="true"
                                  className="size-1.5 shrink-0 rounded-full bg-success"
                                />
                              ) : room.isDirectBypass ? (
                                <AlertCircle
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0 text-warning"
                                />
                              ) : (
                                <MessagesSquare
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0 text-muted-foreground"
                                />
                              )}
                              <span className="truncate">{room.label}</span>
                            </span>
                            <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-3xs tabular-nums text-muted-foreground">
                              {room.count}
                            </span>
                          </span>
                          <span className="line-clamp-1 text-2xs text-muted-foreground">
                            {room.isDirectBypass
                              ? gt`Direct handoff (bypassed manager)`
                              : room.description}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </TeamModels.Provider>
            )}
            <details className="my-2 rounded-xl border p-4 text-sm">
              <summary className="cursor-pointer font-medium">
                {gt`Project memory`} · {projectTitle}
              </summary>
              <p className="my-2 text-xs text-muted-foreground">
                {gt`Isolated to this project only. Never shared with other projects.`}
              </p>
              <textarea
                className="w-full rounded-lg border bg-background p-3"
                rows={4}
                aria-label={gt`Project memory`}
                value={project.memory}
                onChange={(e) => {
                  const memory = e.target.value;
                  save((s) => ({
                    ...s,
                    projects: s.projects.map((p) =>
                      p.key === project.key ? { ...p, memory, memoryUpdatedAt: Date.now() } : p,
                    ),
                  }));
                }}
              />
              {latest && (
                <>
                  <p className="my-2 max-h-28 overflow-auto whitespace-pre-wrap text-xs">
                    {latest}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={project.memory.includes(latest)}
                    onClick={() =>
                      save((s) => ({
                        ...s,
                        projects: s.projects.map((p) =>
                          p.key === project.key
                            ? {
                                ...p,
                                memory: appendMemoryEntry(p.memory, latest),
                                memoryUpdatedAt: Date.now(),
                              }
                            : p,
                        ),
                      }))
                    }
                  >
                    {gt`Save note to this project`}
                  </Button>
                </>
              )}
            </details>
            <details
              open={setup}
              onToggle={(e) => setSetup(e.currentTarget.open)}
              className="my-2 rounded-xl bg-muted/50 p-4 text-sm"
            >
              <summary className="cursor-pointer font-medium">{gt`Chief of Staff briefing`}</summary>
              <p className="my-3 text-muted-foreground">
                {insert
                  ? gt`New goals include only this project’s memory. Add the latest briefing here to refresh an existing conversation.`
                  : gt`Changes to this project’s memory go with your next message.`}
              </p>
              <div className="mb-3 text-xs">
                {roleKeys.map((k) => (
                  <p key={k}>
                    {roles[k]} · {models?.[k]?.model ?? gt`Unassigned`}
                  </p>
                ))}
              </div>
              {insert && (
                <Button
                  disabled={!chief || !!unavailable.length}
                  size="sm"
                  onClick={() => {
                    if (
                      insert("\n\n" + briefing({ ...team, models }, project, projectTitle) + "\n\n")
                    )
                      setOpen(false);
                    else setFailed(true);
                  }}
                >{gt`Add instructions to draft`}</Button>
              )}
              {failed && (
                <p role="alert">{gt`Check for existing instructions or a busy composer.`}</p>
              )}
            </details>
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}
