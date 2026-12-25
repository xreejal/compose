import { founderText } from "./teamConversation";
import {
  Activity,
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Hash,
  MessageSquare,
  Search,
  Terminal,
  X,
} from "lucide-react";
import * as React from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import { OrgChart } from "./OrgChart";
import {
  buildChatSections,
  buildCompanyNames,
  buildPairChannelId,
  conversationEntries,
  formatHumanKindLabel,
  getMemberAvatarMeta,
  groupOverviewEntries,
  isFounderKey,
  summarizeEntryText,
  type ChatChannel,
  type CompanyDisplayMeta,
} from "./teamPresentation";
import type { Entry, Member } from "./useTeam";

const LOG_PAGE_SIZE = 100;

export interface TeamViewsProps {
  workspace?: boolean;
  members: Member[];
  entries: Entry[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  view: "org" | "log";
  onView: (view: "org" | "log") => void;
  channelId?: string | null;
  onChannelChange?: (channelId: string | null) => void;
}

type StatusTone = {
  dot: string;
  badge: "success" | "info" | "warning" | "error" | "secondary" | "outline";
  pulse?: boolean;
};

export function getStatusTone(status: string): StatusTone {
  const normalized = status.trim().toLowerCase();
  if (
    normalized === "working" ||
    normalized === "running" ||
    normalized === "active" ||
    normalized === "busy" ||
    normalized === "in_progress"
  ) {
    return { dot: "bg-success", badge: "success", pulse: true };
  }
  if (
    normalized === "waiting" ||
    normalized === "idle" ||
    normalized === "sleeping" ||
    normalized === "pending" ||
    normalized === "paused"
  ) {
    return { dot: "bg-info", badge: "info" };
  }
  if (normalized === "done" || normalized === "completed" || normalized === "ready") {
    return { dot: "bg-success/75", badge: "secondary" };
  }
  if (
    normalized === "error" ||
    normalized === "failed" ||
    normalized === "blocked" ||
    normalized === "killed"
  ) {
    return { dot: "bg-destructive", badge: "error" };
  }
  if (normalized === "stopped" || normalized === "offline") {
    return { dot: "bg-muted-foreground/50", badge: "outline" };
  }
  return { dot: "bg-warning", badge: "warning" };
}

function isCommandKind(kind: string): boolean {
  const normalized = kind.trim().toLowerCase();
  return (
    normalized === "command" ||
    normalized === "cmd" ||
    normalized === "exec" ||
    normalized === "shell" ||
    normalized === "bash" ||
    normalized === "terminal" ||
    normalized.includes("command")
  );
}

function getKindMeta(kind: string): {
  variant: "info" | "warning" | "error" | "secondary" | "outline";
  label: string;
  icon: "command" | "error" | "message" | "activity";
} {
  const normalized = kind.trim().toLowerCase();
  if (isCommandKind(normalized)) {
    return { variant: "outline", label: kind, icon: "command" };
  }
  if (normalized.includes("error") || normalized.includes("fail")) {
    return { variant: "error", label: kind, icon: "error" };
  }
  if (normalized.includes("warn")) {
    return { variant: "warning", label: kind, icon: "activity" };
  }
  if (
    normalized.includes("message") ||
    normalized.includes("chat") ||
    normalized.includes("reply")
  ) {
    return { variant: "info", label: kind, icon: "message" };
  }
  return { variant: "secondary", label: kind || "event", icon: "activity" };
}

function formatEntryTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function KindIcon({ icon }: { icon: "command" | "error" | "message" | "activity" }) {
  switch (icon) {
    case "command":
      return <Terminal aria-hidden="true" className="size-3" />;
    case "error":
      return <AlertCircle aria-hidden="true" className="size-3" />;
    case "message":
      return <MessageSquare aria-hidden="true" className="size-3" />;
    default:
      return <Activity aria-hidden="true" className="size-3" />;
  }
}

interface LogRowProps {
  entry: Entry;
  fromMember: Member | undefined;
  toMember: Member | undefined;
  fromMeta?: CompanyDisplayMeta | undefined;
  isDirectBypass?: boolean | undefined;
  selected: string | null;
  onSelectAttribution: (memberId: string) => void;
}

export const LogRow = React.memo(function LogRow({
  entry,
  fromMember,
  toMember,
  selected,
  onSelectAttribution,
}: LogRowProps) {
  const kindMeta = getKindMeta(entry.kind);
  const commandLike = isCommandKind(entry.kind);
  const fromLabel = fromMember?.name ?? entry.from;
  const toLabel = toMember?.name ?? entry.to;

  return (
    <article
      className={cn(
        "rounded-lg border border-border/70 bg-card/70 px-3 py-2 transition-colors hover:border-border",
        commandLike && "bg-card",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <time
            dateTime={entry.at}
            title={entry.at}
            className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground"
          >
            {formatEntryTime(entry.at)}
          </time>

          <Badge variant={kindMeta.variant} size="sm" className="capitalize">
            <KindIcon icon={kindMeta.icon} />
            <span>{formatHumanKindLabel(kindMeta.label)}</span>
          </Badge>

          <div className="flex min-w-0 items-center gap-1 text-xs">
            {fromMember ? (
              <button
                type="button"
                onClick={() => onSelectAttribution(fromMember.id)}
                title={
                  selected === fromMember.id
                    ? `Clear filter for ${fromLabel}`
                    : `Filter log by ${fromLabel}`
                }
                className={cn(
                  "max-w-[160px] truncate rounded-sm px-1.5 py-0.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected === fromMember.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/80 text-secondary-foreground hover:bg-accent",
                )}
              >
                {fromLabel}
              </button>
            ) : (
              <span className="max-w-[160px] truncate rounded-sm bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                {fromLabel}
              </span>
            )}

            {toLabel && (
              <>
                <ArrowRight aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
                {toMember ? (
                  <button
                    type="button"
                    onClick={() => onSelectAttribution(toMember.id)}
                    title={
                      selected === toMember.id
                        ? `Clear filter for ${toLabel}`
                        : `Filter log by ${toLabel}`
                    }
                    className={cn(
                      "max-w-[160px] truncate rounded-sm px-1.5 py-0.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected === toMember.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/80 text-secondary-foreground hover:bg-accent",
                    )}
                  >
                    {toLabel}
                  </button>
                ) : (
                  <span className="max-w-[160px] truncate rounded-sm bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                    {toLabel}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {entry.text && (
        <div className="mt-1.5">
          {commandLike ? (
            <pre className="overflow-x-auto rounded-md border border-border/60 bg-code px-2.5 py-1.5 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">
              <code>{entry.text}</code>
            </pre>
          ) : (
            <p className="text-[13px] leading-relaxed text-foreground/90 whitespace-pre-wrap break-words">
              {entry.text}
            </p>
          )}
        </div>
      )}
    </article>
  );
});

export const OverviewEntryCard = React.memo(function OverviewEntryCard({
  entry,
  fromMember,
  toMember,
  fromMeta,
  isDirectBypass,
  selected,
  onSelectAttribution,
}: LogRowProps) {
  const [expanded, setExpanded] = React.useState(false);
  const fromIsFounder = !fromMember && isFounderKey(entry.from);
  const toIsFounder = !toMember && isFounderKey(entry.to);
  const fromLabel = fromMember?.name ?? (fromIsFounder ? "You (Founder)" : entry.from);
  const toLabel = toMember?.name ?? (toIsFounder ? "You (Founder)" : entry.to);

  const visibleText = fromIsFounder ? founderText(entry.text) : entry.text;
  if (fromIsFounder) {
    return (
      <article className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm border border-primary/30 bg-primary/[0.14] px-4 py-3">
        <div className="mb-1 flex items-center justify-end gap-3 text-xs">
          <span className="font-semibold text-primary">You · Founder</span>
          <time
            className="text-[11px] tabular-nums text-muted-foreground"
            dateTime={entry.at}
            title={entry.at}
          >
            {formatEntryTime(entry.at)}
          </time>
        </div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
          {visibleText}
        </p>
      </article>
    );
  }
  const { summary, hasMore } = summarizeEntryText(entry.text, entry.kind, entry.taskTitle);
  const avatar = getMemberAvatarMeta(fromLabel, fromMeta, false);
  const kindLabel = formatHumanKindLabel(entry.kind);

  return (
    <article
      className={cn(
        "flex gap-3 rounded-xl border px-3.5 py-2.5 transition-colors hover:border-border",
        isDirectBypass ? "border-amber-500/35 bg-amber-500/[0.04]" : "border-border/75 bg-card/85",
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold tracking-tight",
          avatar.toneClass,
        )}
      >
        {avatar.initials}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
            {fromMember ? (
              <button
                type="button"
                onClick={() => onSelectAttribution(fromMember.id)}
                className={cn(
                  "max-w-[180px] truncate rounded-sm font-semibold transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected === fromMember.id ? "text-primary" : "text-foreground",
                )}
              >
                {fromLabel}
              </button>
            ) : (
              <span className="max-w-[180px] truncate font-semibold text-foreground">
                {fromLabel}
              </span>
            )}

            {toLabel && (
              <span className="inline-flex min-w-0 items-center gap-1 text-muted-foreground">
                <ArrowRight aria-hidden="true" className="size-3 shrink-0 opacity-70" />
                {toMember ? (
                  <button
                    type="button"
                    onClick={() => onSelectAttribution(toMember.id)}
                    className={cn(
                      "max-w-[180px] truncate rounded-sm font-medium transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected === toMember.id ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {toLabel}
                  </button>
                ) : (
                  <span className="max-w-[180px] truncate font-medium text-muted-foreground">
                    {toLabel}
                  </span>
                )}
              </span>
            )}

            {entry.kind !== "message" && (
              <Badge variant="outline" size="sm" className="text-[10px] text-muted-foreground">
                {kindLabel}
              </Badge>
            )}

            {isDirectBypass && (
              <Badge
                variant="outline"
                size="sm"
                className="border-amber-500/45 bg-amber-500/10 text-[10px] text-amber-300 light:text-amber-800"
              >
                Direct · bypassed manager
              </Badge>
            )}
          </div>

          <time
            dateTime={entry.at}
            title={entry.at}
            className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground"
          >
            {formatEntryTime(entry.at)}
          </time>
        </div>

        {entry.text && (
          <div className="mt-1">
            {expanded ? (
              <p className="text-[13px] leading-relaxed text-foreground/95 whitespace-pre-wrap break-words">
                {entry.text}
              </p>
            ) : (
              <p className="text-[13px] leading-relaxed text-foreground/90 break-words">
                {summary}
              </p>
            )}
          </div>
        )}

        {hasMore && (
          <div className="mt-1.5 flex justify-end">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <span>{expanded ? "Hide details" : "Show details"}</span>
              {expanded ? (
                <ChevronUp aria-hidden="true" className="size-3" />
              ) : (
                <ChevronDown aria-hidden="true" className="size-3" />
              )}
            </button>
          </div>
        )}
      </div>
    </article>
  );
});

const OverviewCommandGroupCard = React.memo(function OverviewCommandGroupCard({
  member,
  memberKey,
  entries,
  failedCount,
  at,
  selected,
  resolveMember,
  onSelectAttribution,
}: {
  member: Member | undefined;
  memberKey: string;
  entries: Entry[];
  failedCount: number;
  at: string;
  selected: string | null;
  resolveMember: (key: string | undefined) => Member | undefined;
  onSelectAttribution: (memberId: string) => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const actorLabel = member?.name ?? memberKey;
  const commands = entries.filter((e) => e.kind === "command");
  const cmdCount = commands.length || entries.length;
  const testRun =
    commands.length === 1 &&
    /^(?:(?:pnpm|npm|yarn|bun|vp|npx) (?:run )?)?(?:test|vitest|jest|pytest)\b/.test(
      commands[0]!.text.trim(),
    );
  const passed =
    testRun &&
    failedCount === 0 &&
    entries
      .find((e) => e.kind === "command_result" && /^\[exit 0\]/.test(e.text))
      ?.text.match(/\b(\d+) passed\b/)?.[1];

  return (
    <article className="rounded-xl border border-dashed border-border/70 bg-muted/25 px-3.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Terminal aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate font-medium text-foreground">{actorLabel}</span>
          <span>
            {testRun
              ? "ran the tests."
              : "ran " + cmdCount + (cmdCount === 1 ? " command." : " commands.")}
            {passed && " " + passed + (passed === "1" ? " test passed." : " tests passed.")}
          </span>
          {failedCount > 0 && (
            <Badge variant="error" size="sm">
              {failedCount} failed
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <time
            dateTime={at}
            title={at}
            className="font-mono text-[11px] tabular-nums text-muted-foreground"
          >
            {formatEntryTime(at)}
          </time>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <span>{expanded ? "Hide commands" : "Show details"}</span>
            {expanded ? (
              <ChevronUp aria-hidden="true" className="size-3" />
            ) : (
              <ChevronDown aria-hidden="true" className="size-3" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2 flex flex-col gap-1.5 border-t border-border/60 pt-2">
          {entries.map((entry) => (
            <LogRow
              key={entry.id}
              entry={entry}
              fromMember={resolveMember(entry.from)}
              toMember={resolveMember(entry.to)}
              selected={selected}
              onSelectAttribution={onSelectAttribution}
            />
          ))}
        </div>
      )}
    </article>
  );
});

export function TeamViews({
  members,
  entries,
  selected,
  onSelect,
  view,
  onView,
  workspace = false,
  channelId: controlledChannelId,
  onChannelChange,
}: TeamViewsProps) {
  const [searchQuery, setSearchQuery] = React.useState("");
  const [kindFilter, setKindFilter] = React.useState<string>("all");
  const [chatMode, setChatMode] = React.useState<"overview" | "details">("overview");
  const overview = React.useMemo(() => conversationEntries(entries), [entries]);
  const feed = chatMode === "overview" ? overview : entries;
  const [localChannelId, setLocalChannelId] = React.useState<string>("overview");
  const activeChannelId = controlledChannelId ?? localChannelId;
  const setActiveChannelId = React.useCallback(
    (next: string) => {
      setLocalChannelId(next);
      onChannelChange?.(next);
    },
    [onChannelChange],
  );
  const [collapsedSections, setCollapsedSections] = React.useState<Set<string>>(() => new Set());
  const [sortOverride, setSortOverride] = React.useState<boolean | null>(null);
  const [logLimit, setLogLimit] = React.useState(LOG_PAGE_SIZE);

  const { metaById, displayMemberById, displayMemberByName } = React.useMemo(
    () => buildCompanyNames(members, entries),
    [members, entries],
  );

  const { memberById, memberByName } = React.useMemo(() => {
    const byId = new Map<string, Member>();
    const byName = new Map<string, Member>();
    for (const m of members) {
      const displayM = displayMemberById.get(m.id) ?? m;
      byId.set(m.id, displayM);
      if (!byName.has(m.name)) {
        byName.set(m.name, displayM);
      }
      if (!byName.has(displayM.name)) {
        byName.set(displayM.name, displayM);
      }
    }
    return { memberById: byId, memberByName: byName };
  }, [displayMemberById, members]);

  const resolveDisplayMember = React.useCallback(
    (key: string | undefined): Member | undefined => {
      if (!key) return undefined;
      return (
        displayMemberById.get(key) ??
        memberById.get(key) ??
        displayMemberByName.get(key) ??
        memberByName.get(key)
      );
    },
    [displayMemberById, displayMemberByName, memberById, memberByName],
  );

  const resolveMemberId = React.useCallback(
    (key: string | undefined): string | undefined => resolveDisplayMember(key)?.id,
    [resolveDisplayMember],
  );

  const sections = React.useMemo(
    () => buildChatSections(members, feed, metaById, displayMemberById, resolveMemberId),
    [displayMemberById, feed, members, metaById, resolveMemberId],
  );

  const channelById = React.useMemo(() => {
    const map = new Map<string, ChatChannel>();
    for (const section of sections) {
      for (const ch of section.channels) {
        map.set(ch.id, ch);
      }
    }
    return map;
  }, [sections]);

  const rootMember = React.useMemo(
    () => members.find((m) => m.parentId === null) ?? members[0],
    [members],
  );
  const managerIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const m of members) {
      const displayName = displayMemberById.get(m.id)?.name ?? m.name;
      const meta = metaById.get(m.id);
      if (!meta?.isChiefOfStaff && !meta?.isMiniSubagent && /\bmanager\b/i.test(displayName)) {
        ids.add(m.id);
      }
    }
    return ids;
  }, [displayMemberById, members, metaById]);

  const isEntryDirectBypass = React.useCallback(
    (entry: Entry): boolean => {
      if (!rootMember || isCommandKind(entry.kind)) return false;
      const fromId = isFounderKey(entry.from) ? "user" : resolveMemberId(entry.from);
      const toId = isFounderKey(entry.to) ? "user" : resolveMemberId(entry.to);
      if (!fromId || !toId || fromId === "user" || toId === "user") return false;
      if (fromId === rootMember.id && !managerIds.has(toId) && toId !== rootMember.id) {
        return true;
      }
      if (toId === rootMember.id && !managerIds.has(fromId) && fromId !== rootMember.id) {
        return true;
      }
      return false;
    },
    [managerIds, resolveMemberId, rootMember],
  );

  const effectiveChannelId =
    controlledChannelId && channelById.has(controlledChannelId)
      ? controlledChannelId
      : selected
        ? channelById.has(`member:${selected}`)
          ? `member:${selected}`
          : activeChannelId
        : activeChannelId;
  const activeChannel =
    channelById.get(effectiveChannelId) ?? channelById.get("overview") ?? sections[0]?.channels[0];
  const isConversationRoom =
    activeChannel?.roomType === "pair" || activeChannel?.roomType === "group";
  const newestFirst = sortOverride ?? (!workspace && !isConversationRoom);

  const selectedMember = selected ? memberById.get(selected) : undefined;

  // Reset bounded log window when filter criteria change
  React.useEffect(() => {
    setLogLimit(LOG_PAGE_SIZE);
  }, [selected, effectiveChannelId, searchQuery, kindFilter, newestFirst, chatMode]);

  // Entries scoped by active channel / selected member
  const memberScopedEntries = React.useMemo(() => {
    if (
      activeChannel &&
      (activeChannel.roomType === "pair" || activeChannel.roomType === "group")
    ) {
      return feed.filter((entry) => activeChannel.matches(entry, resolveMemberId));
    }
    if (selected) {
      return feed.filter((entry) => {
        if (entry.from === selected || entry.to === selected) return true;
        if (selectedMember) {
          if (entry.from === selectedMember.name || entry.to === selectedMember.name) {
            return true;
          }
        }
        return false;
      });
    }
    if (!activeChannel || activeChannel.id === "overview") return feed;
    return feed.filter((entry) => activeChannel.matches(entry, resolveMemberId));
  }, [activeChannel, feed, resolveMemberId, selected, selectedMember]);

  const kindCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of memberScopedEntries) {
      const k = entry.kind || "event";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [memberScopedEntries]);

  const filteredEntries = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = memberScopedEntries.filter((entry) => {
      const entryKind = entry.kind || "event";
      if (kindFilter !== "all" && entryKind !== kindFilter) {
        return false;
      }
      if (!query) return true;
      const fromName = (memberById.get(entry.from) ?? memberByName.get(entry.from))?.name ?? "";
      const toName = entry.to
        ? ((memberById.get(entry.to) ?? memberByName.get(entry.to))?.name ?? "")
        : "";
      return (
        entry.text.toLowerCase().includes(query) ||
        entryKind.toLowerCase().includes(query) ||
        entry.from.toLowerCase().includes(query) ||
        fromName.toLowerCase().includes(query) ||
        (entry.to?.toLowerCase().includes(query) ?? false) ||
        toName.toLowerCase().includes(query)
      );
    });
    return newestFirst ? [...filtered].reverse() : filtered;
  }, [memberScopedEntries, kindFilter, searchQuery, memberById, memberByName, newestFirst]);

  const visibleEntries = React.useMemo(
    () =>
      workspace && !newestFirst
        ? filteredEntries.slice(-logLimit)
        : filteredEntries.slice(0, logLimit),
    [filteredEntries, logLimit, workspace, newestFirst],
  );

  const overviewItems = React.useMemo(() => {
    if (chatMode !== "overview") return [];
    // Group chronologically first, then reverse if newestFirst so command groups stay natural
    const chronoEntries = newestFirst ? [...filteredEntries].reverse() : filteredEntries;
    const grouped = groupOverviewEntries(
      chronoEntries,
      (key) => resolveDisplayMember(key)?.id ?? key,
    );
    const ordered = newestFirst ? [...grouped].reverse() : grouped;
    return workspace && !newestFirst ? ordered.slice(-logLimit) : ordered.slice(0, logLimit);
  }, [chatMode, filteredEntries, logLimit, newestFirst, resolveDisplayMember, workspace]);

  const logRef = React.useRef<HTMLDivElement>(null);
  const follow = React.useRef(true);
  React.useLayoutEffect(() => {
    follow.current = true;
  }, [effectiveChannelId, view, newestFirst]);
  React.useLayoutEffect(() => {
    const container = logRef.current?.ownerDocument.defaultView?.matchMedia("(min-width: 768px)")
      .matches
      ? logRef.current
      : logRef.current?.closest<HTMLElement>("[data-company-scroll]");
    if (!workspace || !container || newestFirst) return;
    if (follow.current) container.scrollTop = container.scrollHeight;
    const scroll = () => {
      follow.current = container.scrollHeight - container.scrollTop - container.clientHeight < 75;
    };
    container.addEventListener("scroll", scroll);
    return () => container.removeEventListener("scroll", scroll);
  }, [workspace, view, effectiveChannelId, entries, newestFirst]);
  const handleSelectAttribution = React.useCallback(
    (memberId: string) => {
      onSelect(selected === memberId ? null : memberId);
    },
    [selected, onSelect],
  );

  const handleSelectChannel = React.useCallback(
    (channel: ChatChannel) => {
      setKindFilter("all");
      setSortOverride(null);
      if (channel.memberId) {
        setActiveChannelId(channel.id);
        onSelect(channel.memberId);
      } else {
        setActiveChannelId(channel.id);
        if (selected !== null) onSelect(null);
      }
    },
    [onSelect, selected, setActiveChannelId],
  );

  const toggleSection = React.useCallback((sectionId: string) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }, []);

  if (view === "org") {
    return (
      <OrgChart
        members={members}
        entries={overview}
        selected={selected}
        onSelect={onSelect}
        onOpenLog={(memberId, pairIds) => {
          setSortOverride(null);
          if (pairIds) {
            onSelect(null);
            setActiveChannelId(buildPairChannelId(pairIds[0], pairIds[1]));
          } else if (memberId !== undefined) {
            setActiveChannelId("overview");
            onSelect(memberId);
          } else {
            setActiveChannelId("overview");
            onSelect(null);
          }
          onView("log");
        }}
      />
    );
  }

  const hasActiveFilters = Boolean(
    selected ||
    searchQuery.trim() ||
    kindFilter !== "all" ||
    (activeChannel && activeChannel.id !== "overview"),
  );

  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col gap-3 md:flex-row md:items-start",
        workspace && "md:h-full",
      )}
    >
      <aside
        aria-label="Chat channels"
        className={cn(
          "w-full shrink-0 rounded-xl border border-border/70 bg-muted/20 p-2 md:w-[232px]",
          workspace && "max-h-44 overflow-y-auto md:max-h-full",
        )}
      >
        <div className="flex flex-col gap-2.5">
          {sections.map((section) => {
            const isCollapsed = collapsedSections.has(section.id);
            return (
              <div key={section.id} className="flex flex-col gap-0.5">
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleSection(section.id)}
                  className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-left text-[11px] font-semibold tracking-wide text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span className="truncate">{section.title}</span>
                  {isCollapsed ? (
                    <ChevronRight aria-hidden="true" className="size-3 shrink-0" />
                  ) : (
                    <ChevronDown aria-hidden="true" className="size-3 shrink-0" />
                  )}
                </button>

                {!isCollapsed && (
                  <div className="flex flex-col gap-0.5">
                    {section.channels.map((ch) => {
                      const isActive = activeChannel?.id === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          aria-pressed={isActive}
                          data-channel-slug={ch.slug}
                          onClick={() => handleSelectChannel(ch)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isActive
                              ? "bg-accent font-medium text-accent-foreground"
                              : "text-muted-foreground hover:bg-accent/45 hover:text-foreground",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            {ch.isLive ? (
                              <span
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full bg-success animate-pulse"
                              />
                            ) : ch.isDirectBypass ? (
                              <AlertCircle
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-amber-400"
                              />
                            ) : ch.roomType === "pair" || ch.roomType === "group" ? (
                              <MessageSquare
                                aria-hidden="true"
                                className="size-3.5 shrink-0 opacity-65"
                              />
                            ) : (
                              <Hash aria-hidden="true" className="size-3.5 shrink-0 opacity-65" />
                            )}
                            <span className="truncate">{ch.label}</span>
                          </span>

                          {ch.count > 0 && (
                            <span
                              className={cn(
                                "shrink-0 rounded-sm px-1 py-0.2 font-mono text-[10px] tabular-nums",
                                isActive
                                  ? "bg-background/70 text-foreground"
                                  : "text-muted-foreground/80",
                              )}
                            >
                              {ch.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      <div className={cn("flex min-w-0 flex-1 flex-col gap-2.5", workspace && "md:h-full")}>
        {activeChannel && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                {activeChannel.roomType === "pair" || activeChannel.roomType === "group" ? (
                  <MessageSquare aria-hidden="true" className="size-3.5 text-muted-foreground" />
                ) : (
                  <Hash aria-hidden="true" className="size-3.5 text-muted-foreground" />
                )}
                <span className="truncate">{activeChannel.label}</span>
                {activeChannel.isDirectBypass && (
                  <Badge
                    variant="outline"
                    size="sm"
                    className="border-amber-500/45 bg-amber-500/10 text-amber-300 light:text-amber-800"
                  >
                    Direct · bypassed manager
                  </Badge>
                )}
                {activeChannel.isLive && (
                  <Badge variant="success" size="sm">
                    Active
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{activeChannel.description}</p>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                size="compact"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages, commands, members..."
                aria-label="Search activity log"
                className="[&_input]:pl-7 [&_input]:pr-7"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 z-10 inline-flex size-4 -translate-y-1/2 items-center justify-center rounded-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Chat verbosity"
              className="inline-flex shrink-0 items-center rounded-md border border-border/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                aria-pressed={chatMode === "overview"}
                onClick={() => {
                  setKindFilter("all");
                  setChatMode("overview");
                }}
                className={cn(
                  "rounded-sm px-2 py-1 text-xs font-medium transition-colors",
                  chatMode === "overview"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Overview
              </button>
              <button
                type="button"
                aria-pressed={chatMode === "details"}
                onClick={() => setChatMode("details")}
                className={cn(
                  "rounded-sm px-2 py-1 text-xs font-medium transition-colors",
                  chatMode === "details"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Detailed log
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="compact"
              onClick={() => setSortOverride(!newestFirst)}
              aria-label={newestFirst ? "Sorted newest first" : "Sorted oldest first"}
              className="shrink-0"
            >
              <ArrowDownUp aria-hidden="true" className="size-3.5" />
              <span>{newestFirst ? "Newest" : "Oldest"}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {selected && (
              <span className="inline-flex h-6 items-center gap-1 rounded-md border border-ring/40 bg-accent/60 px-2 text-xs font-medium text-foreground">
                <span className="max-w-[160px] truncate">
                  Member: {selectedMember?.name ?? selected}
                </span>
                <button
                  type="button"
                  aria-label="Clear member filter"
                  onClick={() => {
                    setActiveChannelId("overview");
                    onSelect(null);
                  }}
                  className="inline-flex size-4 items-center justify-center rounded-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </span>
            )}

            <button
              type="button"
              aria-pressed={kindFilter === "all"}
              onClick={() => setKindFilter("all")}
              className={cn(
                "inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                kindFilter === "all"
                  ? "border-primary/40 bg-primary text-primary-foreground"
                  : "border-border/70 bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              <span>All</span>
              <span className="font-mono text-[10px] opacity-80 tabular-nums">
                {memberScopedEntries.length}
              </span>
            </button>

            {kindCounts.map(([kind, count]) => {
              const active = kindFilter === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setKindFilter(active ? "all" : kind)}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary/40 bg-primary text-primary-foreground"
                      : "border-border/70 bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                  )}
                >
                  <span>{formatHumanKindLabel(kind)}</span>
                  <span className="font-mono text-[10px] opacity-80 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <Empty size="compact" className="rounded-xl border border-dashed border-border/70">
            <EmptyMedia variant="icon">
              <Activity aria-hidden="true" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>
                {hasActiveFilters ? "No matching activity" : "No activity recorded yet"}
              </EmptyTitle>
              <EmptyDescription>
                {hasActiveFilters
                  ? "Try clearing the search query, kind filter, or member selection."
                  : "Messages, commands, and status updates will stream here."}
              </EmptyDescription>
            </EmptyHeader>
            {hasActiveFilters && (
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    onSelect(null);
                    setActiveChannelId("overview");
                    setSearchQuery("");
                    setKindFilter("all");
                  }}
                >
                  Clear all filters
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <>
            <div
              ref={logRef}
              role="log"
              aria-label="Team activity log"
              className={cn(
                "flex flex-col gap-2",
                workspace && "md:min-h-0 md:flex-1 md:overflow-y-auto",
              )}
            >
              {chatMode === "overview" && !isCommandKind(kindFilter)
                ? overviewItems.map((item) => {
                    if (item.type === "command_group") {
                      return (
                        <OverviewCommandGroupCard
                          key={item.id}
                          member={resolveDisplayMember(item.memberKey)}
                          memberKey={item.memberKey}
                          entries={item.entries}
                          failedCount={item.failedCount}
                          at={item.at}
                          selected={selected}
                          resolveMember={resolveDisplayMember}
                          onSelectAttribution={handleSelectAttribution}
                        />
                      );
                    }
                    const entry = item.entry;
                    const fromMember = resolveDisplayMember(entry.from);
                    const toMember = resolveDisplayMember(entry.to);
                    return (
                      <OverviewEntryCard
                        key={entry.id}
                        entry={entry}
                        fromMember={fromMember}
                        toMember={toMember}
                        fromMeta={fromMember ? metaById.get(fromMember.id) : undefined}
                        isDirectBypass={isEntryDirectBypass(entry)}
                        selected={selected}
                        onSelectAttribution={handleSelectAttribution}
                      />
                    );
                  })
                : visibleEntries.map((entry) => {
                    const fromMember = resolveDisplayMember(entry.from);
                    const toMember = entry.to ? resolveDisplayMember(entry.to) : undefined;

                    return (
                      <LogRow
                        key={entry.id}
                        entry={entry}
                        fromMember={fromMember}
                        toMember={toMember}
                        selected={selected}
                        onSelectAttribution={handleSelectAttribution}
                      />
                    );
                  })}
            </div>

            {filteredEntries.length > visibleEntries.length && (
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setLogLimit((n) => n + LOG_PAGE_SIZE)}
                >
                  Show {Math.min(LOG_PAGE_SIZE, filteredEntries.length - visibleEntries.length)}{" "}
                  more
                </Button>
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="xs"
                  onClick={() => setLogLimit(filteredEntries.length)}
                >
                  Show all ({filteredEntries.length})
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
