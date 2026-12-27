import type { Entry, Member } from "./useTeam";

export interface CompanyDisplayMeta {
  productBranch?: boolean;
  isChiefOfStaff: boolean;
  isMiniSubagent: boolean;
  departmentTag: string;
  displayName: string;
  taskSubtitle: string | null;
}

export type OverviewFeedItem =
  | {
      type: "entry";
      entry: Entry;
    }
  | {
      type: "command_group";
      id: string;
      at: string;
      memberKey: string;
      entries: Entry[];
      failedCount: number;
    };

export function formatReasoningEffort(reasoning: string | undefined): string {
  const normalized = reasoning?.trim().toLowerCase() ?? "";
  if (!normalized) return "";
  if (normalized === "xhigh") return "XHigh";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function formatReadableModel(model: string, reasoning?: string): string {
  const trimmed = model.trim();
  if (!trimmed) return "";
  let base = trimmed;
  if (/helium/i.test(trimmed)) base = "Helium";
  else if (/hydrogen/i.test(trimmed)) base = "Hydrogen";
  else if (/astra/i.test(trimmed)) base = "Astra";
  else if (/sol/i.test(trimmed)) base = "GPT Sol";
  else if (/terra/i.test(trimmed)) base = "GPT Terra";
  else if (/luna/i.test(trimmed)) base = "GPT Luna";
  else if (/sonnet/i.test(trimmed)) base = "Sonnet";
  else if (/opus/i.test(trimmed)) base = "Opus";
  else if (/haiku/i.test(trimmed)) base = "Haiku";

  const effort = formatReasoningEffort(reasoning);
  return effort ? `${base} · ${effort}` : base;
}

export function isCommandLikeKind(kind: string): boolean {
  const normalized = kind.trim().toLowerCase();
  return (
    normalized === "command" ||
    normalized === "command_result" ||
    normalized === "cmd" ||
    normalized === "exec" ||
    normalized === "shell" ||
    normalized === "bash" ||
    normalized === "terminal" ||
    normalized.includes("command")
  );
}

function isReadableRoleTitle(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^subagent:\s*/i.test(trimmed)) return false;
  if (
    /^(thread|subagent|remote|worker|agent|child|assistant)[-_:\s]?\d*[a-f0-9-]*$/i.test(trimmed)
  ) {
    return false;
  }
  if (/^[0-9a-f]{8,}$/i.test(trimmed)) return false;
  if (/^(worker|agent|child|assistant)\b/i.test(trimmed)) return false;
  const wordCount = trimmed.split(/\s+/).length;
  if (trimmed.length > 26 || wordCount > 3) return false;
  if (
    /^(build|implement|fix|check|test|investigate|coordinate|write|add|update|create|refactor|verify)\b/i.test(
      trimmed,
    )
  ) {
    return false;
  }
  return true;
}

export function inferBaseCompanyLabel(
  member: Member,
  depth: number,
  hasChildren: boolean,
  parentMeta: { baseName: string; isManagerOrRoot: boolean } | null,
  assignmentText: string,
): {
  isChiefOfStaff: boolean;
  isMiniSubagent: boolean;
  departmentTag: string;
  baseName: string;
  taskSubtitle: string | null;
} {
  const rawName = member.name.replace(/^Subagent:\s*/i, "").trim();
  const isUuidOrGeneric =
    !rawName ||
    /^(thread|subagent|remote)[-_]/i.test(rawName) ||
    /^[0-9a-f-]{12,}$/i.test(rawName) ||
    /^(worker|agent|child|assistant)(?:[-_\s]\w+)?$/i.test(rawName);

  if (depth === 0) {
    const hasAstra = /\bastra\b/i.test(rawName);
    return {
      isChiefOfStaff: true,
      isMiniSubagent: false,
      departmentTag: "Leadership",
      baseName: "Chief of Staff",
      taskSubtitle: !hasAstra && !isUuidOrGeneric ? rawName : null,
    };
  }

  const context = `${rawName} ${assignmentText}`.toLowerCase();
  const isUnderSpecialist = parentMeta !== null && !parentMeta.isManagerOrRoot && depth >= 2;

  if (isUnderSpecialist) {
    const taskSubtitle = isUuidOrGeneric ? null : rawName;
    if (isReadableRoleTitle(rawName)) {
      return {
        isChiefOfStaff: false,
        isMiniSubagent: true,
        departmentTag: "Mini Agent",
        baseName: rawName,
        taskSubtitle: null,
      };
    }
    if (/\b(test|qa|verify|spec|check)\b/i.test(context)) {
      return {
        isChiefOfStaff: false,
        isMiniSubagent: true,
        departmentTag: "Mini Agent",
        baseName: "Mini Test",
        taskSubtitle,
      };
    }
    if (/\b(research|lookup|explore|search|read|inspect)\b/i.test(context)) {
      return {
        isChiefOfStaff: false,
        isMiniSubagent: true,
        departmentTag: "Mini Agent",
        baseName: "Mini Research",
        taskSubtitle,
      };
    }
    return {
      isChiefOfStaff: false,
      isMiniSubagent: true,
      departmentTag: "Mini Agent",
      baseName: "Mini SWE",
      taskSubtitle,
    };
  }

  if (isReadableRoleTitle(rawName)) {
    const departmentTag = hasChildren
      ? /product/i.test(rawName)
        ? "Product"
        : /eng|swe/i.test(rawName)
          ? "Engineering"
          : "Management"
      : /research|design|product|requirements|criteria|spec/i.test(rawName)
        ? "Product"
        : /test|qa|review/i.test(rawName)
          ? "Quality"
          : "Engineering";
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag,
      baseName: rawName,
      taskSubtitle: null,
    };
  }

  const taskSubtitle = isUuidOrGeneric ? null : rawName;
  const parentIsProduct = parentMeta !== null && /product/i.test(parentMeta.baseName);

  if (depth === 1 && /^(swe|engineering|eng|software engineering) manager\b/i.test(rawName)) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Engineering",
      baseName: "SWE Manager",
      taskSubtitle,
    };
  }
  if (depth === 1 && hasChildren) {
    if (/\b(product|pm|research|design|ux|spec|requirements|criteria)\b/i.test(context)) {
      return {
        isChiefOfStaff: false,
        isMiniSubagent: false,
        departmentTag: "Product",
        baseName: "Product Manager",
        taskSubtitle,
      };
    }
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Engineering",
      baseName: "SWE Manager",
      taskSubtitle,
    };
  }

  if (/\b(product\s*manager|pm)\b/i.test(rawName)) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Product",
      baseName: "Product Manager",
      taskSubtitle,
    };
  }
  if (/\b(swe\s*manager|engineering\s*manager|eng\s*manager)\b/i.test(rawName)) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Engineering",
      baseName: "SWE Manager",
      taskSubtitle,
    };
  }
  if (/\b(test|qa|regression|e2e|vitest|playwright|verify)\b/i.test(context)) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Quality",
      baseName: "Software Test",
      taskSubtitle,
    };
  }
  if (/\b(design|ui|ux|figma|mockup|visual|layout|chibi)\b/i.test(context)) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Product",
      baseName: "Design",
      taskSubtitle,
    };
  }
  if (
    /\b(research|discovery|competitor|user\s+interview|requirements|criteria|explore|investigate)\b/i.test(
      context,
    )
  ) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: parentIsProduct ? "Product" : "Research",
      baseName: "Product Research",
      taskSubtitle,
    };
  }
  if (/\b(review|audit)\b/i.test(context)) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Quality",
      baseName: "Code Review",
      taskSubtitle,
    };
  }
  if (parentIsProduct) {
    return {
      isChiefOfStaff: false,
      isMiniSubagent: false,
      departmentTag: "Product",
      baseName: "Product Research",
      taskSubtitle,
    };
  }

  return {
    isChiefOfStaff: false,
    isMiniSubagent: false,
    departmentTag: "Engineering",
    baseName: "SWE",
    taskSubtitle,
  };
}

export function buildCompanyNames(
  members: ReadonlyArray<Member>,
  entries: ReadonlyArray<Entry>,
): {
  metaById: Map<string, CompanyDisplayMeta>;
  displayMemberById: Map<string, Member>;
  displayMemberByName: Map<string, Member>;
} {
  const memberById = new Map<string, Member>();
  const memberByName = new Map<string, Member>();
  const childrenMap = new Map<string, Member[]>();
  const roots: Member[] = [];

  for (const m of members) {
    memberById.set(m.id, m);
    if (!memberByName.has(m.name)) memberByName.set(m.name, m);
  }

  for (const m of members) {
    if (m.parentId && memberById.has(m.parentId) && m.parentId !== m.id) {
      const list = childrenMap.get(m.parentId) ?? [];
      list.push(m);
      childrenMap.set(m.parentId, list);
    } else {
      roots.push(m);
    }
  }

  const assignmentByMemberId = new Map<string, string>();
  for (const entry of entries) {
    if (entry.kind !== "assignment" && entry.kind !== "message") continue;
    const target = memberById.get(entry.to ?? "") ?? memberByName.get(entry.to ?? "");
    if (target && !assignmentByMemberId.has(target.id)) {
      assignmentByMemberId.set(target.id, entry.text.slice(0, 240));
    }
  }

  const productBranch = new Set<string>();
  const baseById = new Map<
    string,
    ReturnType<typeof inferBaseCompanyLabel> & { depth: number; parentId: string | null }
  >();
  const siblingGroups = new Map<string, string[]>();
  const visited = new Set<string>();

  const walk = (member: Member, depth: number, parentId: string | null) => {
    if (visited.has(member.id)) return;
    visited.add(member.id);

    const kids = childrenMap.get(member.id) ?? [];
    const hasChildren = kids.length > 0;
    const parentInfo = parentId !== null ? baseById.get(parentId) : undefined;
    const parentIsManagerOrRoot =
      parentInfo !== undefined &&
      (parentInfo.depth === 0 || /\b(manager|lead)\b/i.test(parentInfo.baseName));

    const info = inferBaseCompanyLabel(
      member,
      depth,
      hasChildren,
      parentInfo ? { baseName: parentInfo.baseName, isManagerOrRoot: parentIsManagerOrRoot } : null,
      assignmentByMemberId.get(member.id) ?? "",
    );

    if (
      (parentId && productBranch.has(parentId)) ||
      info.departmentTag === "Product" ||
      info.departmentTag === "Research"
    )
      productBranch.add(member.id);
    baseById.set(member.id, { ...info, depth, parentId });

    const groupKey = `${parentId ?? "__root__"}::${info.baseName}`;
    const list = siblingGroups.get(groupKey) ?? [];
    list.push(member.id);
    siblingGroups.set(groupKey, list);

    for (const kid of kids) {
      walk(kid, depth + 1, member.id);
    }
  };

  for (const root of roots) {
    walk(root, 0, null);
  }
  for (const member of members) {
    if (!visited.has(member.id)) {
      walk(member, 1, member.parentId);
    }
  }

  const metaById = new Map<string, CompanyDisplayMeta>();
  const displayMemberById = new Map<string, Member>();
  const displayMemberByName = new Map<string, Member>();

  for (const member of members) {
    const info = baseById.get(member.id);
    if (!info) continue;
    const groupKey = `${info.parentId ?? "__root__"}::${info.baseName}`;
    const siblings = siblingGroups.get(groupKey) ?? [member.id];
    let displayName = info.baseName;
    if (siblings.length > 1 && !/\d+$/.test(displayName)) {
      const idx = siblings.indexOf(member.id);
      displayName = `${displayName} ${idx + 1}`;
    }

    metaById.set(member.id, {
      isChiefOfStaff: info.isChiefOfStaff,
      isMiniSubagent: info.isMiniSubagent,
      departmentTag: info.departmentTag,
      productBranch: productBranch.has(member.id),
      displayName,
      taskSubtitle: info.taskSubtitle,
    });

    const displayMember: Member = { ...member, name: displayName };
    displayMemberById.set(member.id, displayMember);
    if (!displayMemberByName.has(member.name)) {
      displayMemberByName.set(member.name, displayMember);
    }
  }

  return { metaById, displayMemberById, displayMemberByName };
}

export interface ChatChannel {
  id: string;
  slug: string;
  label: string;
  description: string;
  memberId?: string;
  pairIds?: readonly [string, string];
  roomType?: "pair" | "group" | "member" | "feed";
  isDirectBypass?: boolean;
  isLive?: boolean;
  count: number;
  matches: (
    entry: Entry,
    resolveMemberId: (key: string | undefined) => string | undefined,
  ) => boolean;
}

export interface ChatSection {
  id: string;
  title: string;
  channels: ChatChannel[];
}

export interface MemberAvatarMeta {
  initials: string;
  toneClass: string;
  roleLabel: string;
}

export function isFounderKey(key: string | undefined): boolean {
  const normalized = key?.trim().toLowerCase() ?? "";
  return normalized === "user" || normalized === "founder" || normalized === "human";
}

export function getMemberAvatarMeta(
  name: string,
  meta?: CompanyDisplayMeta,
  isFounder?: boolean,
): MemberAvatarMeta {
  if (isFounder) {
    return {
      initials: "YOU",
      toneClass: "bg-primary/20 text-primary border-primary/35",
      roleLabel: "Founder",
    };
  }
  if (meta?.isChiefOfStaff) {
    return {
      initials: "CS",
      toneClass: "bg-amber-500/20 text-amber-300 border-amber-500/40 light:text-amber-800",
      roleLabel: "Chief of Staff",
    };
  }
  if (meta?.isMiniSubagent) {
    return {
      initials: "SA",
      toneClass: "bg-muted text-muted-foreground border-dashed border-border",
      roleLabel: "Sub-agent",
    };
  }
  if (/product manager/i.test(name)) {
    return {
      initials: "PM",
      toneClass: "bg-sky-500/18 text-sky-300 border-sky-500/35 light:text-sky-800",
      roleLabel: "Product",
    };
  }
  if (/swe manager|engineering manager/i.test(name)) {
    return {
      initials: "SM",
      toneClass: "bg-emerald-500/18 text-emerald-300 border-emerald-500/35 light:text-emerald-800",
      roleLabel: "Engineering",
    };
  }
  if (meta?.departmentTag === "Product" || meta?.departmentTag === "Research") {
    return {
      initials: "PR",
      toneClass: "bg-sky-500/12 text-sky-300 border-sky-500/25 light:text-sky-800",
      roleLabel: "Product",
    };
  }
  if (meta?.departmentTag === "Quality") {
    return {
      initials: "QA",
      toneClass: "bg-violet-500/15 text-violet-300 border-violet-500/30 light:text-violet-800",
      roleLabel: "Quality",
    };
  }
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return {
    initials: letters || "SW",
    toneClass: "bg-emerald-500/12 text-emerald-300 border-emerald-500/25 light:text-emerald-800",
    roleLabel: meta?.departmentTag || "Team",
  };
}

export function formatHumanKindLabel(kind: string): string {
  const k = kind.trim().toLowerCase();
  if (k === "assignment") return "Handoff";
  if (k === "result") return "Report";
  if (k === "notification") return "Update";
  if (k === "message") return "Message";
  if (k === "system") return "Note";
  if (k === "command") return "Command";
  if (k === "command_result") return "Output";
  return kind || "Update";
}

export function toChannelSlug(label: string): string {
  return (
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "channel"
  );
}

const sentenceSplitter = new Intl.Segmenter("en", { granularity: "sentence" });
const statusOnly =
  /^(?:(?:the |this )?(?:delegated )?task (?:is |has been )?)?(?:done|finished|completed|complete|success)(?: successfully)?[.!]?$/i;

// Strip only explicit role headers. Ordinary instructions like “To deploy…” are content.
const role = String.raw`(?:Chief(?: of Staff)?|Product Manager|SWE Manager|Engineering Manager|Product specialists?|Product Research|Software Test|SWE(?: \d+)?|Founder)`;
const routingHeader = new RegExp(
  String.raw`^(?:To ${role}(?: from ${role})?|(?:From )?${role}(?: to |\s*→\s*)${role})(?: (after [^:.\n]{1,64}))?\s*[.:]\s*`,
  "i",
);

function conversationText(text: string) {
  const body = text
    .trimStart()
    .replace(routingHeader, (_, context?: string) =>
      context ? "After " + context.slice(6) + ", " : "",
    );
  return body || text;
}

// A delegated reply may also arrive as a task result and a wake-up for its parent.
// Keep one copy across these sources, while preserving repeated messages from people.
export function conversationEntries(entries: readonly Entry[]): Entry[] {
  const output: Entry[] = [];
  const recent = new Map<string, number>();
  for (const original of entries) {
    if (original.coveredByResult) continue;
    if (isCommandLikeKind(original.kind) || isFounderKey(original.from)) {
      output.push(original);
      continue;
    }
    const text = conversationText(original.text);
    const entry = text === original.text ? original : { ...original, text };
    const key = JSON.stringify([entry.from, entry.to, entry.text.trim().replace(/\s+/g, " ")]);
    const index = recent.get(key);
    const previous = index === undefined ? undefined : output[index];
    if (
      index !== undefined &&
      previous &&
      previous.kind !== entry.kind &&
      ((previous.kind === "assignment" && entry.kind === "message") ||
        (previous.kind === "message" && entry.kind === "assignment") ||
        previous.kind === "result" ||
        entry.kind === "result" ||
        previous.kind === "notification" ||
        entry.kind === "notification") &&
      Math.abs(Date.parse(entry.at) - Date.parse(previous.at)) < 120000
    ) {
      if (
        entry.kind === "assignment" ||
        entry.kind === "result" ||
        previous.kind === "notification"
      )
        output[index] = { ...entry, at: previous.at };
      continue;
    }
    recent.set(key, output.length);
    output.push(entry);
  }
  return output;
}

export function summarizeEntryText(
  rawText: string,
  kind: string,
  taskTitle?: string,
): { summary: string; hasMore: boolean } {
  const cleaned = rawText
    .replace(/^\[compose:[^\]]+\]\s*/i, "")
    .replace(
      /^Delegated task (?:node:|task:)[^\n]*?\[([^\]]+)\](?::\s*|\. Use task_status[^\n]*)/gim,
      (_, status: string) =>
        /^(completed|success)$/i.test(status) ? "" : "Task status: " + status + ". ",
    )
    .replace(/^Delegated task (?:node:|task:)[^\n]*/gim, "")
    .replace(/\b(?:node|thread):delegated-[^\s]+/gi, "the task")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/```[\s\S]*?```/g, "[code snippet]")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^The implementation delegate completed /i, "The engineer finished ")
    .replace(/^Act as the [\w-]+ sub-agent for this task\.\s*/i, "")
    .trim();
  const sentences = Array.from(sentenceSplitter.segment(cleaned), (part) =>
    part.segment.trim(),
  ).filter((line) => line && !statusOnly.test(line));
  const first = sentences[0];
  if (!first) {
    return {
      summary:
        cleaned && taskTitle
          ? `The team finished “${taskTitle}”. The report didn’t say what changed or what was verified.`
          : kind === "result" || cleaned
            ? "The team reported finishing the work without describing the outcome."
            : "The task ended without a written update.",
      hasMore: true,
    };
  }
  const next =
    sentences
      .slice(1)
      .find((line) =>
        /\b(blocked|failed|could not|couldn’t|cannot|unable|needs? approval|unverified|not tested)\b/i.test(
          line,
        ),
      ) ?? sentences[1];
  const summary = [first, next].filter(Boolean).join(" ");
  return { summary, hasMore: summary !== rawText.trim() };
}

export function groupOverviewEntries(
  entries: ReadonlyArray<Entry>,
  resolveMemberId: (key: string) => string,
): OverviewFeedItem[] {
  const items: OverviewFeedItem[] = [];
  let activeGroup: Extract<OverviewFeedItem, { type: "command_group" }> | null = null;

  const flushGroup = () => {
    if (activeGroup) {
      items.push(activeGroup);
      activeGroup = null;
    }
  };

  for (const entry of entries) {
    if (isCommandLikeKind(entry.kind)) {
      const memberKey = resolveMemberId(entry.from);
      const isFailure =
        entry.kind === "command_result" &&
        (/\[exit [1-9]\d*\]/i.test(entry.text) ||
          /^(failed|cancelled|interrupted)$/i.test(entry.text.trim()));

      if (activeGroup && activeGroup.memberKey === memberKey) {
        activeGroup.entries.push(entry);
        activeGroup.at = entry.at;
        if (isFailure) activeGroup.failedCount += 1;
      } else {
        flushGroup();
        activeGroup = {
          type: "command_group",
          id: `cmdgrp:${entry.id}`,
          at: entry.at,
          memberKey,
          entries: [entry],
          failedCount: isFailure ? 1 : 0,
        };
      }
      continue;
    }

    flushGroup();
    items.push({ type: "entry", entry });
  }

  flushGroup();
  return items;
}

function isLiveStatus(status: string): boolean {
  return /^(working|running|active|busy|in_progress|streaming|waiting)$/i.test(status.trim());
}

export function buildPairChannelId(aId: string, bId: string): string {
  return aId < bId ? `pair:${aId}::${bId}` : `pair:${bId}::${aId}`;
}

export function buildChatSections(
  members: ReadonlyArray<Member>,
  entries: ReadonlyArray<Entry>,
  metaById: ReadonlyMap<string, CompanyDisplayMeta>,
  displayMemberById: ReadonlyMap<string, Member>,
  resolveMemberId: (key: string | undefined) => string | undefined,
): ChatSection[] {
  const rootMember = members.find((m) => m.parentId === null) ?? members[0];
  const memberById = new Map(members.map((m) => [m.id, m]));
  const nameOf = (id: string) => displayMemberById.get(id)?.name ?? memberById.get(id)?.name ?? id;
  const isProductMember = (m: Member) => {
    const meta = metaById.get(m.id);
    const parent = m.parentId ? metaById.get(m.parentId) : undefined;
    if (parent && !parent.isChiefOfStaff) return parent.productBranch === true;
    return meta?.departmentTag === "Product" || meta?.departmentTag === "Research";
  };
  const isManagerMember = (m: Member) => {
    const displayName = nameOf(m.id);
    return (
      m.parentId === rootMember?.id &&
      !metaById.get(m.id)?.isChiefOfStaff &&
      !metaById.get(m.id)?.isMiniSubagent &&
      /\bmanager\b/i.test(displayName)
    );
  };

  const productManagers: Member[] = [];
  const sweManagers: Member[] = [];
  const productSpecialists: Member[] = [];
  const engineers: Member[] = [];
  const miniSubagents: Member[] = [];

  for (const m of members) {
    if (rootMember && m.id === rootMember.id) continue;
    const meta = metaById.get(m.id);
    if (meta?.isMiniSubagent) {
      miniSubagents.push(m);
    } else if (isManagerMember(m)) {
      if (isProductMember(m)) productManagers.push(m);
      else sweManagers.push(m);
    } else if (isProductMember(m)) {
      productSpecialists.push(m);
    } else {
      engineers.push(m);
    }
  }

  const normalizeParticipant = (
    key: string | undefined,
    resolveId: (k: string | undefined) => string | undefined,
  ): string | undefined => {
    if (!key) return undefined;
    if (isFounderKey(key)) return "user";
    return resolveId(key);
  };

  const makePairMatcher =
    (aId: string, bId: string): ChatChannel["matches"] =>
    (entry, resolveId) => {
      if (isCommandLikeKind(entry.kind)) return false;
      const from = normalizeParticipant(entry.from, resolveId);
      const to = normalizeParticipant(entry.to, resolveId);
      // Founder <-> Chief messages may omit `to` on assistant replies from root
      if (aId === "user" && bId === rootMember?.id) {
        if (from === "user" && to === rootMember.id) return true;
        if (from === rootMember.id && (to === "user" || to === undefined)) return true;
        return false;
      }
      return (from === aId && to === bId) || (from === bId && to === aId);
    };

  const makeGroupPairMatcher =
    (anchorIds: Set<string>, otherIds: Set<string>): ChatChannel["matches"] =>
    (entry, resolveId) => {
      if (isCommandLikeKind(entry.kind)) return false;
      const from = normalizeParticipant(entry.from, resolveId);
      const to = normalizeParticipant(entry.to, resolveId);
      if (!from || !to) return false;
      return (anchorIds.has(from) && otherIds.has(to)) || (anchorIds.has(to) && otherIds.has(from));
    };

  const makeMemberMatcher =
    (memberId: string): ChatChannel["matches"] =>
    (entry, resolveId) =>
      resolveId(entry.from) === memberId || resolveId(entry.to) === memberId;

  const decisionsMatcher: ChatChannel["matches"] = (entry) =>
    !isCommandLikeKind(entry.kind) &&
    (entry.kind === "result" ||
      /\b(decided|decision|architecture|chosen|approved|recommendation|trade-?off|proposal|plan)\b/i.test(
        entry.text,
      ));

  const needsYouMatcher: ChatChannel["matches"] = (entry) =>
    /\b(waiting for you|needs? your|your input|approve|approval|blocked|clarify|which option|choose|question for user)\b/i.test(
      entry.text,
    ) ||
    (entry.kind === "command_result" &&
      (/\[exit [1-9]\d*\]/i.test(entry.text) ||
        /^(failed|cancelled|interrupted)$/i.test(entry.text.trim())));

  const tasksMatcher: ChatChannel["matches"] = (entry) =>
    entry.kind === "assignment" || entry.kind === "result" || entry.kind === "notification";

  const buildsMatcher: ChatChannel["matches"] = (entry) =>
    isCommandLikeKind(entry.kind) ||
    /\b(tests? passed|type-?check|vitest|playwright|build succeeded|failed tests)\b/i.test(
      entry.text,
    );

  const countMatches = (matches: ChatChannel["matches"]) => {
    let count = 0;
    for (const entry of entries) {
      if (matches(entry, resolveMemberId)) count += 1;
    }
    return count;
  };

  const makePairChannel = (
    aId: string,
    bId: string,
    opts?: {
      label?: string;
      slug?: string;
      description?: string;
      isDirectBypass?: boolean;
      isLive?: boolean;
    },
  ): ChatChannel => {
    const aName = aId === "user" ? "Founder" : nameOf(aId);
    const bName = bId === "user" ? "Founder" : nameOf(bId);
    const label = opts?.label ?? `${aName} ↔ ${bName}`;
    const matches = makePairMatcher(aId, bId);
    return {
      id: buildPairChannelId(aId, bId),
      slug: opts?.slug ?? toChannelSlug(`${aName} ${bName}`),
      label,
      description: opts?.description ?? `Direct conversation between ${aName} and ${bName}.`,
      pairIds: [aId, bId],
      roomType: "pair",
      ...(opts?.isDirectBypass ? { isDirectBypass: true } : {}),
      ...(opts?.isLive !== undefined ? { isLive: opts.isLive } : {}),
      count: countMatches(matches),
      matches,
    };
  };

  // Detect any real pair conversations recorded in entries
  const recordedPairs = new Set<string>();
  for (const entry of entries) {
    if (isCommandLikeKind(entry.kind)) continue;
    const from = normalizeParticipant(entry.from, resolveMemberId);
    const to = normalizeParticipant(entry.to, resolveMemberId);
    if (!from || !to || from === to) continue;
    recordedPairs.add(buildPairChannelId(from, to));
  }

  const allManagerIds = new Set([...productManagers, ...sweManagers].map((m) => m.id));
  const chiefSet = new Set(rootMember ? [rootMember.id] : []);
  const chiefManagersMatcher = makeGroupPairMatcher(chiefSet, allManagerIds);

  const hqChannels: ChatChannel[] = [
    {
      id: "overview",
      slug: "overview",
      label: "All conversations",
      description: "Human-readable view of messages and handoffs across the company.",
      roomType: "feed",
      count: entries.filter((e) => !isCommandLikeKind(e.kind)).length || entries.length,
      matches: () => true,
    },
    ...(rootMember
      ? [
          makePairChannel("user", rootMember.id, {
            label: "Founder ↔ Chief of Staff",
            slug: "founder-chief-of-staff",
            description: "What you asked the Chief of Staff and what they reported back to you.",
            isLive: isLiveStatus(rootMember.status),
          }),
        ]
      : []),
    ...(rootMember && allManagerIds.size > 0
      ? [
          {
            id: "group:chief-managers",
            slug: "chief-and-managers",
            label: "Chief of Staff ↔ Managers",
            description: "What Chief of Staff told the Product Manager and SWE Manager.",
            roomType: "group",
            isLive: [...productManagers, ...sweManagers].some((m) => isLiveStatus(m.status)),
            count: countMatches(chiefManagersMatcher),
            matches: chiefManagersMatcher,
          } satisfies ChatChannel,
          ...[...productManagers, ...sweManagers].map((mgr) =>
            makePairChannel(rootMember.id, mgr.id, {
              label: `Chief ↔ ${nameOf(mgr.id)}`,
              slug: toChannelSlug(`chief ${nameOf(mgr.id)}`),
              description: `Instructions and reports between Chief of Staff and ${nameOf(mgr.id)}.`,
              isLive: isLiveStatus(mgr.status),
            }),
          ),
        ]
      : []),
    ...(productManagers[0] && sweManagers[0]
      ? [
          makePairChannel(productManagers[0].id, sweManagers[0].id, {
            slug: "manager-coordination",
            isLive: isLiveStatus(productManagers[0].status) || isLiveStatus(sweManagers[0].status),
          }),
        ]
      : []),
    {
      id: "decisions",
      slug: "decisions",
      label: "Decisions",
      description: "Architectural choices, completed deliverables, and key agreements.",
      roomType: "feed",
      count: countMatches(decisionsMatcher),
      matches: decisionsMatcher,
    },
    {
      id: "needs-you",
      slug: "needs-you",
      label: "Needs You",
      description: "Questions, blockers, approvals, and failures that may need your attention.",
      roomType: "feed",
      count: countMatches(needsYouMatcher),
      matches: needsYouMatcher,
    },
  ];

  // Helper to construct department conversation rooms truthfully
  const buildDepartmentRooms = (
    deptKey: "product" | "engineering",
    managers: Member[],
    specialists: Member[],
    groupLabel: string,
    groupSlug: string,
    groupDesc: string,
  ): ChatChannel[] => {
    if (managers.length === 0 && specialists.length === 0) return [];
    const rooms: ChatChannel[] = [];
    const mgrIds = new Set(managers.map((m) => m.id));
    const specIds = new Set(specialists.map((m) => m.id));

    if (managers.length > 0 && specialists.length > 0) {
      const deptMatcher = makeGroupPairMatcher(mgrIds, specIds);
      rooms.push({
        id: `group:${deptKey}`,
        slug: groupSlug,
        label: groupLabel,
        description: groupDesc,
        roomType: "group",
        isLive: specialists.some((m) => isLiveStatus(m.status)),
        count: countMatches(deptMatcher),
        matches: deptMatcher,
      });
    } else if (specialists.length > 0 && managers.length === 0 && rootMember) {
      const directGroupMatcher = makeGroupPairMatcher(chiefSet, specIds);
      rooms.push({
        id: `dept:${deptKey}`,
        slug: `${deptKey}-team`,
        label: `${deptKey === "product" ? "Product" : "Engineering"} direct handoffs`,
        description: `Direct messages between Chief of Staff and ${deptKey} specialists (no manager thread recorded).`,
        roomType: "group",
        isDirectBypass: true,
        isLive: specialists.some((m) => isLiveStatus(m.status)),
        count: countMatches(directGroupMatcher),
        matches: directGroupMatcher,
      });
    }

    // Individual manager <-> specialist pair rooms
    for (const spec of specialists) {
      const specName = nameOf(spec.id);
      const parentMgr =
        (spec.parentId && mgrIds.has(spec.parentId) ? memberById.get(spec.parentId) : undefined) ??
        managers[0];
      if (parentMgr) {
        const pairCh = makePairChannel(parentMgr.id, spec.id, {
          label: `${nameOf(parentMgr.id)} ↔ ${specName}`,
          slug: toChannelSlug(`${nameOf(parentMgr.id)} ${specName}`),
          isLive: isLiveStatus(spec.status),
        });
        if (pairCh.count > 0 || spec.parentId === parentMgr.id) {
          rooms.push(pairCh);
        }
      }

      // Honestly surface any direct Chief <-> Specialist bypass conversation that actually occurred
      if (rootMember && recordedPairs.has(buildPairChannelId(rootMember.id, spec.id))) {
        rooms.push(
          makePairChannel(rootMember.id, spec.id, {
            label: `Chief ↔ ${specName} (direct)`,
            slug: toChannelSlug(`chief direct ${specName}`),
            description: `Direct message between Chief of Staff and ${specName} without going through ${deptKey === "product" ? "Product Manager" : "SWE Manager"}.`,
            isDirectBypass: true,
            isLive: isLiveStatus(spec.status),
          }),
        );
      }

      // If a specialist had no manager and no chief direct pair, expose their own log
      if (
        !parentMgr &&
        !(rootMember && recordedPairs.has(buildPairChannelId(rootMember.id, spec.id)))
      ) {
        rooms.push({
          id: `member:${spec.id}`,
          slug: toChannelSlug(specName),
          label: specName,
          description: `Messages and updates for ${specName}.`,
          memberId: spec.id,
          roomType: "member",
          isLive: isLiveStatus(spec.status),
          count: countMatches(makeMemberMatcher(spec.id)),
          matches: makeMemberMatcher(spec.id),
        });
      }
    }

    // Peer-to-peer rooms within this department (e.g., Video Engineer <-> Backend Engineer)
    for (let i = 0; i < specialists.length; i += 1) {
      for (let j = i + 1; j < specialists.length; j += 1) {
        const a = specialists[i]!;
        const b = specialists[j]!;
        if (recordedPairs.has(buildPairChannelId(a.id, b.id))) {
          rooms.push(makePairChannel(a.id, b.id));
        }
      }
    }

    return rooms;
  };

  const productChannels = buildDepartmentRooms(
    "product",
    productManagers,
    productSpecialists,
    "Product Manager ↔ Product team",
    "pm-and-product-team",
    "What the Product Manager told Product researchers and designers.",
  );

  const engineeringChannels = buildDepartmentRooms(
    "engineering",
    sweManagers,
    engineers,
    "SWE Manager ↔ SWEs",
    "swe-manager-and-swes",
    "What the SWE Manager told engineers and testers, and their updates back.",
  );

  // Sub-agent rooms: Engineer/Specialist <-> Mini sub-agents
  const subagentChannels: ChatChannel[] = [];
  if (miniSubagents.length > 0) {
    const miniIds = new Set(miniSubagents.map((m) => m.id));
    const parentIds = new Set(
      miniSubagents.map((m) => m.parentId).filter((id): id is string => id !== null),
    );
    const groupMatcher = makeGroupPairMatcher(parentIds, miniIds);
    subagentChannels.push({
      id: "group:subagents",
      slug: "swes-and-sub-agents",
      label: "SWEs ↔ Sub-agents",
      description: "What engineers delegated to their sub-agents and what came back.",
      roomType: "group",
      isLive: miniSubagents.some((m) => isLiveStatus(m.status)),
      count: countMatches(groupMatcher),
      matches: groupMatcher,
    });
    for (const mini of miniSubagents) {
      const parentId = mini.parentId;
      if (parentId && memberById.has(parentId)) {
        subagentChannels.push(
          makePairChannel(parentId, mini.id, {
            label: `${nameOf(parentId)} ↔ ${nameOf(mini.id)}`,
            slug: toChannelSlug(`${nameOf(parentId)} ${nameOf(mini.id)}`),
            description: `Sub-agent conversation started by ${nameOf(parentId)}.`,
            isLive: isLiveStatus(mini.status),
          }),
        );
      }
    }
  }

  const deliveryIndex = subagentChannels.length > 0 ? "04" : "03";
  const deliveryChannels: ChatChannel[] = [
    {
      id: "tasks",
      slug: "task-board",
      label: "Task Board",
      description: "Task delegations and completion handoffs across the company.",
      roomType: "feed",
      count: countMatches(tasksMatcher),
      matches: tasksMatcher,
    },
    {
      id: "builds",
      slug: "builds-and-tests",
      label: "Builds & Tests",
      description: "Type-checks, automated test runs, and terminal command activity.",
      roomType: "feed",
      count: countMatches(buildsMatcher),
      matches: buildsMatcher,
    },
  ];

  const sections: ChatSection[] = [
    { id: "hq", title: "00 · Leadership", channels: hqChannels },
    ...(productChannels.length > 0
      ? [{ id: "product", title: "01 · Product", channels: productChannels }]
      : []),
    ...(engineeringChannels.length > 0
      ? [{ id: "engineering", title: "02 · Engineering", channels: engineeringChannels }]
      : []),
    ...(subagentChannels.length > 0
      ? [{ id: "subagents", title: "03 · Sub-agents", channels: subagentChannels }]
      : []),
    { id: "delivery", title: `${deliveryIndex} · Delivery`, channels: deliveryChannels },
  ];

  return sections;
}
