import { TeamModels } from "./teamStore";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Cpu,
  Crown,
  MessageSquare,
  Radio,
  Users,
  X,
} from "lucide-react";
import * as React from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { cn } from "~/lib/utils";
import { getStatusTone, OverviewEntryCard } from "./TeamViews";
import {
  buildCompanyNames,
  formatReadableModel,
  inferBaseCompanyLabel,
  isCommandLikeKind,
  type CompanyDisplayMeta,
} from "./teamPresentation";
import type { Entry, Member } from "./useTeam";

const TREE_PAGE_SIZE = 200;
const RECENT_COMM_WINDOW_MS = 90_000;
const DEPT_PM_ID = "__dept_pm__";
const DEPT_SWE_ID = "__dept_swe__";

type ChartMember = Member & {
  syntheticDepartment?: "product" | "swe";
};

interface OrgTreeNode {
  member: Member;
  depth: number;
  parentId: string | null;
  children: OrgTreeNode[];
  hasChildren: boolean;
  isExpanded: boolean;
}

interface PairCommunication {
  key: string;
  aId: string;
  bId: string;
  entries: Entry[];
  aToBCount: number;
  bToACount: number;
  lastFromId: string;
  lastToId: string;
  isActive: boolean;
}

interface MeasuredEdge {
  key: string;
  kind: "hierarchy" | "peer";
  fromId: string;
  toId: string;
  path: string;
  labelX: number;
  labelY: number;
  messageCount: number;
  isActive: boolean;
  arrowMode: "forward" | "backward" | "both";
}

export interface OrgChartProps {
  members: Member[];
  entries: Entry[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onOpenLog: (memberId?: string, pairIds?: readonly [string, string]) => void;
}

function makePairKey(aId: string, bId: string): string {
  return aId < bId ? `${aId}::${bId}` : `${bId}::${aId}`;
}

function isMemberCommunicatingStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return (
    normalized === "working" ||
    normalized === "running" ||
    normalized === "active" ||
    normalized === "busy" ||
    normalized === "in_progress" ||
    normalized === "streaming" ||
    normalized === "waiting"
  );
}

function isMemberActiveBadge(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return (
    normalized === "working" ||
    normalized === "running" ||
    normalized === "active" ||
    normalized === "busy" ||
    normalized === "in_progress" ||
    normalized === "streaming"
  );
}

interface OrgNodeCardProps {
  node: OrgTreeNode;
  displayMeta: CompanyDisplayMeta;
  isSelected: boolean;
  isGlowingMember: boolean;
  entryCount: number;
  selectedEdge: { aId: string; bId: string } | null;
  onToggleExpand: (id: string) => void;
  onSelectMember: (id: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>, node: OrgTreeNode) => void;
  cardRef: (id: string, el: HTMLDivElement | null) => void;
  activeChildNodes: OrgNodeCardProps[];
}

const OrgNodeBranch = React.memo(function OrgNodeBranch({
  node,
  displayMeta,
  isSelected,
  isGlowingMember,
  entryCount,
  selectedEdge,
  onToggleExpand,
  onSelectMember,
  onKeyDown,
  cardRef,
  activeChildNodes,
}: OrgNodeCardProps) {
  const { member, depth, hasChildren, isExpanded } = node;
  const chartMember = member as ChartMember;
  const isSyntheticDept = chartMember.syntheticDepartment !== undefined;
  const tone = isSyntheticDept
    ? { dot: "bg-info", badge: "secondary" as const, pulse: false }
    : getStatusTone(member.status);
  const recordedModel = formatReadableModel(member.model, member.reasoning);
  const models = React.useContext(TeamModels);
  const role = displayMeta.isChiefOfStaff
    ? "chief"
    : displayMeta.productBranch
      ? displayMeta.displayName === "Product Manager"
        ? "productManager"
        : "product"
      : displayMeta.displayName === "SWE Manager"
        ? "sweManager"
        : "engineering";
  const assigned = models?.[role]?.model;
  const readableModel = assigned
    ? formatReadableModel(assigned)
    : isSyntheticDept
      ? "Unassigned"
      : recordedModel;
  const isInSelectedEdge =
    selectedEdge !== null && (selectedEdge.aId === member.id || selectedEdge.bId === member.id);

  return (
    <div className="flex flex-col items-center">
      <div
        ref={(el) => cardRef(member.id, el)}
        role="treeitem"
        tabIndex={0}
        aria-level={depth + 1}
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-selected={isSelected}
        data-member-id={member.id}
        data-org-node-id={member.id}
        data-org-parent-id={node.parentId ?? undefined}
        onClick={() => onSelectMember(member.id)}
        onKeyDown={(e) => onKeyDown(e, node)}
        className={cn(
          "group relative z-10 flex cursor-pointer flex-col gap-1.5 rounded-xl border bg-card px-3 py-2.5 text-left shadow-xs outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring",
          displayMeta.isChiefOfStaff
            ? "w-[236px] border-amber-500/45 bg-gradient-to-b from-amber-500/[0.08] to-card shadow-sm"
            : displayMeta.isMiniSubagent
              ? "w-[178px] border-dashed border-border/80 bg-card/90 hover:border-border hover:bg-accent/35"
              : "w-[202px] border-border/80 hover:border-border hover:bg-accent/35",
          isGlowingMember &&
            !isSelected &&
            "border-amber-400/65 shadow-[0_0_16px_rgba(245,158,11,0.18)]",
          (isSelected || isInSelectedEdge) && "border-ring ring-2 ring-ring/35 bg-accent/65",
        )}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase",
              displayMeta.isChiefOfStaff
                ? "bg-amber-500/15 text-amber-300 light:text-amber-800"
                : "bg-muted text-muted-foreground",
            )}
          >
            {displayMeta.isChiefOfStaff && <Crown aria-hidden="true" className="size-2.5" />}
            <span>{displayMeta.departmentTag}</span>
          </span>

          <div className="flex items-center gap-1">
            {entryCount > 0 && (
              <span
                title={`${entryCount} messages or events`}
                className="inline-flex items-center gap-0.5 rounded-sm bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground"
              >
                <MessageSquare aria-hidden="true" className="size-2.5" />
                {entryCount}
              </span>
            )}
            <span
              aria-hidden="true"
              className={cn(
                "size-2 shrink-0 rounded-full",
                tone.dot,
                tone.pulse && "animate-pulse",
              )}
            />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-start justify-between gap-1.5">
            <span
              title={member.name}
              className="line-clamp-2 font-semibold text-[15px] leading-snug text-foreground"
            >
              {displayMeta.displayName}
            </span>
            {hasChildren && (
              <button
                type="button"
                aria-label={
                  isExpanded
                    ? `Collapse ${displayMeta.displayName}`
                    : `Expand ${displayMeta.displayName}`
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand(member.id);
                }}
                className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {isExpanded ? (
                  <ChevronDown aria-hidden="true" className="size-3.5" />
                ) : (
                  <ChevronRight aria-hidden="true" className="size-3.5" />
                )}
              </button>
            )}
          </div>
          {displayMeta.taskSubtitle && (
            <p
              className="mt-0.5 truncate text-[11px] text-muted-foreground"
              title={displayMeta.taskSubtitle}
            >
              {displayMeta.taskSubtitle}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          {readableModel ? (
            <Badge
              variant="outline"
              size="sm"
              title={
                assigned
                  ? "Assigned: " +
                    assigned +
                    (isSyntheticDept ? "" : " · Recorded: " + recordedModel)
                  : member.reasoning
                    ? `${member.model} (${member.reasoning})`
                    : member.model
              }
              className="max-w-[136px] truncate text-[10px] text-muted-foreground"
            >
              <Cpu aria-hidden="true" className="size-2.5 shrink-0" />
              <span className="truncate">{readableModel}</span>
            </Badge>
          ) : (
            <span />
          )}
          <Badge variant={tone.badge} size="sm" className="capitalize">
            {isSyntheticDept ? "Department" : member.status || "unknown"}
          </Badge>
        </div>
      </div>

      {hasChildren && isExpanded && activeChildNodes.length > 0 && (
        <div className="mt-12 flex flex-nowrap items-start justify-center gap-x-5">
          {activeChildNodes.map((childProps) => (
            <OrgNodeBranch key={childProps.node.member.id} {...childProps} />
          ))}
        </div>
      )}
    </div>
  );
});

export function OrgChart({ members, entries, selected, onSelect, onOpenLog }: OrgChartProps) {
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(() => new Set());
  const [treeLimit, setTreeLimit] = React.useState(TREE_PAGE_SIZE);
  const [selectedEdgeKey, setSelectedEdgeKey] = React.useState<string | null>(null);
  const [partnerFilterId, setPartnerFilterId] = React.useState<string | null>(null);

  const [localSelectedDeptId, setLocalSelectedDeptId] = React.useState<string | null>(null);

  const canvasRef = React.useRef<HTMLDivElement | null>(null);
  const nodeElsRef = React.useRef<Map<string, HTMLDivElement>>(new Map());
  const [measuredEdges, setMeasuredEdges] = React.useState<MeasuredEdge[]>([]);
  const [canvasSize, setCanvasSize] = React.useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const setNodeRef = React.useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      nodeElsRef.current.set(id, el);
    } else {
      nodeElsRef.current.delete(id);
    }
  }, []);

  const rawLimitedMembers = React.useMemo(() => members.slice(0, treeLimit), [members, treeLimit]);

  const { rawMemberById, rawMemberByName } = React.useMemo(() => {
    const byId = new Map<string, Member>();
    const byName = new Map<string, Member>();
    for (const m of members) {
      byId.set(m.id, m);
      if (!byName.has(m.name)) {
        byName.set(m.name, m);
      }
    }
    return { rawMemberById: byId, rawMemberByName: byName };
  }, [members]);

  const resolveRawMember = React.useCallback(
    (key: string | undefined): Member | undefined => {
      if (!key) return undefined;
      return rawMemberById.get(key) ?? rawMemberByName.get(key);
    },
    [rawMemberById, rawMemberByName],
  );

  // When a root thread spawned specialists directly without intermediate manager threads,
  // organize them visually under the Product and SWE managers.
  const { chartMembers, deptChildParentRootId, deptGroupsByManagerId, memberToDeptManagerId } =
    React.useMemo(() => {
      const ids = new Set(rawLimitedMembers.map((m) => m.id));
      const rootNodes = rawLimitedMembers.filter(
        (m) => !m.parentId || !ids.has(m.parentId) || m.parentId === m.id,
      );
      const childIdsByParent = new Map<string, string[]>();
      for (const m of rawLimitedMembers) {
        if (m.parentId && ids.has(m.parentId) && m.parentId !== m.id) {
          const list = childIdsByParent.get(m.parentId) ?? [];
          list.push(m.id);
          childIdsByParent.set(m.parentId, list);
        }
      }

      const emptyResult = {
        chartMembers: rawLimitedMembers as ChartMember[],
        deptChildParentRootId: null as string | null,
        deptGroupsByManagerId: new Map<string, Set<string>>(),
        memberToDeptManagerId: new Map<string, string>(),
      };

      if (rootNodes.length !== 1) return emptyResult;
      const root = rootNodes[0]!;
      const directKids = rawLimitedMembers.filter((m) => m.parentId === root.id);
      // Existing sessions may contain both manager threads and specialists launched by the chief.
      // Keep actual manager identities and only synthesize a missing department.
      const title = (m: Member) => m.name.replace(/^Subagent:\s*/i, "").trim();
      const productManager =
        directKids.find((m) => /^(?:product manager|pm)\b/i.test(title(m))) ??
        directKids.find(
          (m) => childIdsByParent.has(m.id) && /^coordinate product\b/i.test(title(m)),
        );
      const sweManager =
        directKids.find((m) =>
          /^(?:swe|software engineering|engineering|eng) manager\b/i.test(title(m)),
        ) ??
        directKids.find(
          (m) => childIdsByParent.has(m.id) && /^coordinate engineering\b/i.test(title(m)),
        );

      const assignmentById = new Map<string, string>();
      for (const entry of entries) {
        if (entry.kind !== "assignment" && entry.kind !== "message") continue;
        const toM = resolveRawMember(entry.to);
        if (toM && !assignmentById.has(toM.id)) {
          assignmentById.set(toM.id, entry.text.slice(0, 240));
        }
      }

      const productIds = new Set<string>();
      const sweIds = new Set<string>();
      for (const kid of directKids) {
        if (kid === productManager || kid === sweManager) continue;
        const info = inferBaseCompanyLabel(kid, 1, false, null, assignmentById.get(kid.id) ?? "");
        if (
          /^product\b/i.test(title(kid)) ||
          (!/^(engineering|swe|software test)\b/i.test(title(kid)) &&
            (info.departmentTag === "Product" || info.departmentTag === "Research"))
        ) {
          productIds.add(kid.id);
        } else {
          sweIds.add(kid.id);
        }
      }

      const nextMembers: ChartMember[] = [];
      const groups = new Map<string, Set<string>>();
      const memberDept = new Map<string, string>();

      for (const m of rawLimitedMembers) {
        if (m.id === root.id) {
          nextMembers.push(m);
          if (!productManager) {
            nextMembers.push({
              id: DEPT_PM_ID,
              parentId: root.id,
              name: "Product Manager",
              model: "",
              status: productIds.size ? "department" : "unassigned",
              syntheticDepartment: "product",
            });
            groups.set(DEPT_PM_ID, productIds);
          }
          if (!sweManager) {
            nextMembers.push({
              id: DEPT_SWE_ID,
              parentId: root.id,
              name: "SWE Manager",
              model: "",
              status: sweIds.size ? "department" : "unassigned",
              syntheticDepartment: "swe",
            });
            groups.set(DEPT_SWE_ID, sweIds);
          }
          continue;
        }
        if (productIds.has(m.id)) {
          if (!productManager) memberDept.set(m.id, DEPT_PM_ID);
          nextMembers.push({ ...m, parentId: productManager?.id ?? DEPT_PM_ID });
        } else if (sweIds.has(m.id)) {
          if (!sweManager) memberDept.set(m.id, DEPT_SWE_ID);
          nextMembers.push({ ...m, parentId: sweManager?.id ?? DEPT_SWE_ID });
        } else {
          nextMembers.push(m);
        }
      }

      return {
        chartMembers: nextMembers,
        deptChildParentRootId: root.id,
        deptGroupsByManagerId: groups,
        memberToDeptManagerId: memberDept,
      };
    }, [entries, rawLimitedMembers, resolveRawMember]);

  const { memberById, memberByName } = React.useMemo(() => {
    const byId = new Map<string, ChartMember>();
    const byName = new Map<string, ChartMember>();
    for (const m of chartMembers) {
      byId.set(m.id, m);
      if (!byName.has(m.name)) {
        byName.set(m.name, m);
      }
    }
    return { memberById: byId, memberByName: byName };
  }, [chartMembers]);

  const resolveMember = React.useCallback(
    (key: string | undefined): ChartMember | undefined => {
      if (!key) return undefined;
      return memberById.get(key) ?? memberByName.get(key);
    },
    [memberById, memberByName],
  );

  const limitedMembers = chartMembers;

  const { roots, expandableIds, visibleOrder, parentById } = React.useMemo(() => {
    const limitedIds = new Set(limitedMembers.map((m) => m.id));
    const childrenMap = new Map<string, Member[]>();
    const rootList: Member[] = [];
    const parentLookup = new Map<string, string | null>();

    for (const m of limitedMembers) {
      if (m.parentId && limitedIds.has(m.parentId) && m.parentId !== m.id) {
        const list = childrenMap.get(m.parentId) ?? [];
        list.push(m);
        childrenMap.set(m.parentId, list);
        parentLookup.set(m.id, m.parentId);
      } else {
        rootList.push(m);
        parentLookup.set(m.id, null);
      }
    }

    const expandable: string[] = [];
    for (const [pid, kids] of childrenMap.entries()) {
      if (kids.length > 0) expandable.push(pid);
    }

    const visited = new Set<string>();
    const order: OrgTreeNode[] = [];
    const byId = new Map<string, OrgTreeNode>();

    const buildNode = (
      member: Member,
      depth: number,
      parentId: string | null,
      inVisibleBranch: boolean,
    ): OrgTreeNode | null => {
      if (visited.has(member.id)) return null;
      visited.add(member.id);
      const rawChildren = childrenMap.get(member.id) ?? [];
      const hasChildren = rawChildren.length > 0;
      const isExpanded = hasChildren ? !collapsedIds.has(member.id) : false;

      const node: OrgTreeNode = {
        member,
        depth,
        parentId,
        children: [],
        hasChildren,
        isExpanded,
      };
      byId.set(member.id, node);
      if (inVisibleBranch) {
        order.push(node);
      }

      for (const child of rawChildren) {
        const built = buildNode(child, depth + 1, member.id, inVisibleBranch && isExpanded);
        if (built && inVisibleBranch && isExpanded) {
          node.children.push(built);
        }
      }
      return node;
    };

    const treeRoots: OrgTreeNode[] = [];
    for (const r of rootList) {
      const built = buildNode(r, 0, null, true);
      if (built) treeRoots.push(built);
    }

    return {
      roots: treeRoots,
      expandableIds: expandable,
      visibleOrder: order,
      parentById: parentLookup,
    };
  }, [limitedMembers, collapsedIds]);

  const { metaById: displayMetaById, displayMemberById } = React.useMemo(
    () => buildCompanyNames(limitedMembers, entries),
    [limitedMembers, entries],
  );

  const resolveDisplayMember = React.useCallback(
    (key: string | undefined): Member | undefined => {
      const raw = resolveMember(key);
      if (!raw) return undefined;
      return displayMemberById.get(raw.id) ?? raw;
    },
    [displayMemberById, resolveMember],
  );

  const entryCountByMemberId = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const fromM = resolveMember(entry.from);
      const toM = resolveMember(entry.to);
      if (fromM) counts.set(fromM.id, (counts.get(fromM.id) ?? 0) + 1);
      if (toM && toM.id !== fromM?.id) {
        counts.set(toM.id, (counts.get(toM.id) ?? 0) + 1);
      }
    }
    return counts;
  }, [entries, resolveMember]);

  const pairComms = React.useMemo(() => {
    const map = new Map<string, PairCommunication>();
    const now = Date.now();

    const recordPairEntry = (fromId: string, toId: string, entry: Entry) => {
      if (fromId === toId) return;
      const key = makePairKey(fromId, toId);
      const [aId, bId] = fromId < toId ? [fromId, toId] : [toId, fromId];
      let pair = map.get(key);
      if (!pair) {
        pair = {
          key,
          aId,
          bId,
          entries: [],
          aToBCount: 0,
          bToACount: 0,
          lastFromId: fromId,
          lastToId: toId,
          isActive: false,
        };
        map.set(key, pair);
      }
      pair.entries.push(entry);
      if (fromId === aId) pair.aToBCount += 1;
      else pair.bToACount += 1;
      pair.lastFromId = fromId;
      pair.lastToId = toId;
    };

    for (const entry of entries) {
      const fromM = resolveMember(entry.from);
      const toM = resolveMember(entry.to);
      if (!fromM || !toM || fromM.id === toM.id) continue;

      if (deptChildParentRootId !== null) {
        if (fromM.id === deptChildParentRootId) {
          const deptId = memberToDeptManagerId.get(toM.id);
          if (deptId) {
            recordPairEntry(deptId, toM.id, entry);
            recordPairEntry(fromM.id, deptId, entry);
            continue;
          }
        }
        if (toM.id === deptChildParentRootId) {
          const deptId = memberToDeptManagerId.get(fromM.id);
          if (deptId) {
            recordPairEntry(fromM.id, deptId, entry);
            recordPairEntry(deptId, toM.id, entry);
            continue;
          }
        }
      }

      recordPairEntry(fromM.id, toM.id, entry);
    }

    for (const pair of map.values()) {
      const memberA = memberById.get(pair.aId);
      const memberB = memberById.get(pair.bId);
      const aLive =
        memberA !== undefined &&
        memberA.syntheticDepartment === undefined &&
        isMemberCommunicatingStatus(memberA.status);
      const bLive =
        memberB !== undefined &&
        memberB.syntheticDepartment === undefined &&
        isMemberCommunicatingStatus(memberB.status);
      const latestAt = Date.parse(pair.entries[pair.entries.length - 1]!.at);
      const recent = !Number.isNaN(latestAt) && now - latestAt <= RECENT_COMM_WINDOW_MS;

      const aIsParent = memberB?.parentId === memberA?.id;
      const bIsParent = memberA?.parentId === memberB?.id;
      const deptChildrenLive = (deptMember: ChartMember | undefined) => {
        if (!deptMember?.syntheticDepartment) return false;
        const kidIds = deptGroupsByManagerId.get(deptMember.id);
        if (!kidIds) return false;
        for (const kidId of kidIds) {
          const kid = memberById.get(kidId);
          if (kid && isMemberCommunicatingStatus(kid.status)) return true;
        }
        return false;
      };
      const hierarchyLive =
        (aIsParent && (bLive || deptChildrenLive(memberB))) ||
        (bIsParent && (aLive || deptChildrenLive(memberA)));
      const peerLive = !aIsParent && !bIsParent && aLive && bLive;

      pair.isActive = pair.entries.length > 0 && (recent || hierarchyLive || peerLive);
    }

    return map;
  }, [
    deptChildParentRootId,
    deptGroupsByManagerId,
    entries,
    memberById,
    memberToDeptManagerId,
    resolveMember,
  ]);

  const glowingMemberIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const pair of pairComms.values()) {
      if (pair.isActive) {
        ids.add(pair.aId);
        ids.add(pair.bId);
      }
    }
    return ids;
  }, [pairComms]);

  const measureGeometry = React.useCallback(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;

    const canvasRect = canvasEl.getBoundingClientRect();
    const width = canvasEl.scrollWidth || canvasRect.width;
    const height = canvasEl.scrollHeight || canvasRect.height;
    setCanvasSize({ width, height });

    const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const node of visibleOrder) {
      const el = nodeElsRef.current.get(node.member.id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      rects.set(node.member.id, {
        x: r.left - canvasRect.left,
        y: r.top - canvasRect.top,
        w: r.width,
        h: r.height,
      });
    }

    const nextEdges: MeasuredEdge[] = [];
    const hierarchicalPairs = new Set<string>();

    // 1. Parent -> Child hierarchy edges
    for (const node of visibleOrder) {
      if (!node.parentId) continue;
      const pRect = rects.get(node.parentId);
      const cRect = rects.get(node.member.id);
      if (!pRect || !cRect) continue;

      const key = makePairKey(node.parentId, node.member.id);
      hierarchicalPairs.add(key);
      const comm = pairComms.get(key);

      const x1 = pRect.x + pRect.w / 2;
      const y1 = pRect.y + pRect.h;
      const x2 = cRect.x + cRect.w / 2;
      const y2 = cRect.y - 4;
      const midY = y1 + (y2 - y1) * 0.5;
      const path = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;

      let arrowMode: "forward" | "backward" | "both" = "forward";
      let fromId = node.parentId;
      let toId = node.member.id;

      if (comm) {
        const hasForward = node.parentId < node.member.id ? comm.aToBCount > 0 : comm.bToACount > 0;
        const hasBackward =
          node.parentId < node.member.id ? comm.bToACount > 0 : comm.aToBCount > 0;
        if (hasForward && hasBackward) arrowMode = "both";
        else if (hasBackward && !hasForward) arrowMode = "backward";
        fromId = comm.lastFromId;
        toId = comm.lastToId;
      }

      nextEdges.push({
        key,
        kind: "hierarchy",
        fromId,
        toId,
        path,
        labelX: (x1 + x2) / 2,
        labelY: midY,
        messageCount: comm?.entries.length ?? 0,
        isActive: comm?.isActive ?? false,
        arrowMode,
      });
    }

    // 2. Peer / cross-branch communication edges
    let peerIndex = 0;
    for (const comm of pairComms.values()) {
      if (hierarchicalPairs.has(comm.key)) continue;
      // Historical direct messages remain in the log and member panels, not reporting lines.
      if (comm.aId === deptChildParentRootId || comm.bId === deptChildParentRootId) continue;
      const rA = rects.get(comm.aId);
      const rB = rects.get(comm.bId);
      if (!rA || !rB) continue;

      const fromRect = comm.lastFromId === comm.aId ? rA : rB;
      const toRect = comm.lastFromId === comm.aId ? rB : rA;

      const ax = fromRect.x + fromRect.w / 2;
      const ay = fromRect.y + fromRect.h / 2;
      const bx = toRect.x + toRect.w / 2;
      const by = toRect.y + toRect.h / 2;

      const sameRow = Math.abs(ay - by) < 36;
      let path: string;
      let labelX: number;
      let labelY: number;

      if (sameRow) {
        const archOffset = 28 + (peerIndex % 3) * 14;
        const startX = ax;
        const startY = fromRect.y - 3;
        const endX = bx;
        const endY = toRect.y - 4;
        const ctrlY = Math.min(startY, endY) - archOffset;
        path = `M ${startX} ${startY} C ${startX} ${ctrlY}, ${endX} ${ctrlY}, ${endX} ${endY}`;
        labelX = (startX + endX) / 2;
        labelY = 0.25 * (startY + endY) * 0.5 + 0.75 * ctrlY;
      } else {
        const startX = ax;
        const startY = ay < by ? fromRect.y + fromRect.h : fromRect.y;
        const endX = bx;
        const endY = ay < by ? toRect.y - 4 : toRect.y + toRect.h + 4;
        const bend = (peerIndex % 2 === 0 ? 1 : -1) * 32;
        const ctrlX = (startX + endX) / 2 + bend;
        const ctrlY = (startY + endY) / 2;
        path = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY}, ${endX} ${endY}`;
        labelX = 0.25 * startX + 0.5 * ctrlX + 0.25 * endX;
        labelY = 0.25 * startY + 0.5 * ctrlY + 0.25 * endY;
      }

      peerIndex += 1;
      nextEdges.push({
        key: comm.key,
        kind: "peer",
        fromId: comm.lastFromId,
        toId: comm.lastToId,
        path,
        labelX,
        labelY,
        messageCount: comm.entries.length,
        isActive: comm.isActive,
        arrowMode: comm.aToBCount > 0 && comm.bToACount > 0 ? "both" : "forward",
      });
    }

    setMeasuredEdges(nextEdges);
  }, [pairComms, visibleOrder, deptChildParentRootId]);

  React.useLayoutEffect(() => {
    measureGeometry();
    const canvasEl = canvasRef.current;
    if (!canvasEl || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureGeometry());
    observer.observe(canvasEl);
    return () => observer.disconnect();
  }, [measureGeometry]);

  React.useEffect(() => {
    setPartnerFilterId(null);
  }, [selected]);

  const handleToggleExpand = React.useCallback((id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectMember = React.useCallback(
    (id: string) => {
      setSelectedEdgeKey(null);
      if (deptGroupsByManagerId.has(id)) {
        onSelect(null);
        setLocalSelectedDeptId((prev) => (prev === id ? null : id));
        return;
      }
      setLocalSelectedDeptId(null);
      onSelect(selected === id ? null : id);
    },
    [deptGroupsByManagerId, onSelect, selected],
  );

  const handleSelectEdge = React.useCallback(
    (key: string) => {
      setLocalSelectedDeptId(null);
      onSelect(null);
      setSelectedEdgeKey((prev) => (prev === key ? null : key));
    },
    [onSelect],
  );

  const handleTreeKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>, node: OrgTreeNode) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleSelectMember(node.member.id);
        return;
      }
      if (e.key === "ArrowRight") {
        if (node.hasChildren && !node.isExpanded) {
          e.preventDefault();
          handleToggleExpand(node.member.id);
        }
        return;
      }
      if (e.key === "ArrowLeft") {
        if (node.hasChildren && node.isExpanded) {
          e.preventDefault();
          handleToggleExpand(node.member.id);
        } else if (node.parentId) {
          e.preventDefault();
          nodeElsRef.current.get(node.parentId)?.focus();
        }
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const idx = visibleOrder.findIndex((n) => n.member.id === node.member.id);
        if (idx === -1) return;
        const nextIdx = e.key === "ArrowDown" ? idx + 1 : idx - 1;
        const target = visibleOrder[nextIdx];
        if (target) {
          nodeElsRef.current.get(target.member.id)?.focus();
        }
      }
    },
    [handleSelectMember, handleToggleExpand, visibleOrder],
  );

  const activeCount = React.useMemo(
    () => members.filter((m) => isMemberActiveBadge(m.status)).length,
    [members],
  );
  const activeCommCount = React.useMemo(
    () => Array.from(pairComms.values()).filter((p) => p.isActive).length,
    [pairComms],
  );

  const selectedPair = selectedEdgeKey ? (pairComms.get(selectedEdgeKey) ?? null) : null;
  const activeSelectedId = localSelectedDeptId ?? selected;
  const selectedMember = activeSelectedId
    ? (displayMemberById.get(activeSelectedId) ?? memberById.get(activeSelectedId))
    : undefined;
  const selectedEdgeEnds = React.useMemo(() => {
    if (!selectedEdgeKey) return null;
    const [aId, bId] = selectedEdgeKey.split("::");
    if (!aId || !bId) return null;
    return { aId, bId };
  }, [selectedEdgeKey]);

  const selectedMemberPartners = React.useMemo(() => {
    if (!selectedMember) return [];
    const list: Array<{ partner: Member; entries: Entry[]; isActive: boolean }> = [];
    for (const pair of pairComms.values()) {
      if (pair.aId !== selectedMember.id && pair.bId !== selectedMember.id) continue;
      const partnerId = pair.aId === selectedMember.id ? pair.bId : pair.aId;
      const partner = displayMemberById.get(partnerId) ?? memberById.get(partnerId);
      if (partner) {
        list.push({ partner, entries: pair.entries, isActive: pair.isActive });
      }
    }
    return list;
  }, [displayMemberById, memberById, pairComms, selectedMember]);

  const selectedMemberEntries = React.useMemo(() => {
    if (!selectedMember) return [];
    if (partnerFilterId) {
      const pair = pairComms.get(makePairKey(selectedMember.id, partnerFilterId));
      return pair ? pair.entries : [];
    }
    const deptIds = deptGroupsByManagerId.get(selectedMember.id);
    if (deptIds) {
      return entries.filter((entry) => {
        const fromM = resolveMember(entry.from);
        const toM = resolveMember(entry.to);
        return (
          (fromM !== undefined && deptIds.has(fromM.id)) ||
          (toM !== undefined && deptIds.has(toM.id))
        );
      });
    }
    return entries.filter((entry) => {
      if (isCommandLikeKind(entry.kind)) return false;
      const fromM = resolveMember(entry.from);
      const toM = resolveMember(entry.to);
      return fromM?.id === selectedMember.id || toM?.id === selectedMember.id;
    });
  }, [deptGroupsByManagerId, entries, pairComms, partnerFilterId, resolveMember, selectedMember]);

  const renderBranchProps = React.useCallback(
    (node: OrgTreeNode): OrgNodeCardProps => ({
      node,
      displayMeta: displayMetaById.get(node.member.id) ?? {
        isChiefOfStaff: node.depth === 0,
        isMiniSubagent: false,
        departmentTag: node.depth === 0 ? "Chief of Staff" : "Member",
        displayName: node.member.name,
        taskSubtitle: null,
      },
      isSelected: activeSelectedId === node.member.id,
      isGlowingMember: glowingMemberIds.has(node.member.id),
      entryCount: deptGroupsByManagerId.has(node.member.id)
        ? (pairComms.get(makePairKey(deptChildParentRootId ?? "", node.member.id))?.entries
            .length ?? 0)
        : (entryCountByMemberId.get(node.member.id) ?? 0),
      selectedEdge: selectedEdgeEnds,
      onToggleExpand: handleToggleExpand,
      onSelectMember: handleSelectMember,
      onKeyDown: handleTreeKeyDown,
      cardRef: setNodeRef,
      activeChildNodes: node.children.map(renderBranchProps),
    }),
    [
      activeSelectedId,
      deptChildParentRootId,
      deptGroupsByManagerId,
      displayMetaById,
      entryCountByMemberId,
      glowingMemberIds,
      handleSelectMember,
      handleToggleExpand,
      handleTreeKeyDown,
      pairComms,
      selectedEdgeEnds,
      setNodeRef,
    ],
  );

  const allCollapsed =
    expandableIds.length > 0 && expandableIds.every((id) => collapsedIds.has(id));

  const pairMemberA = selectedPair
    ? (displayMemberById.get(selectedPair.aId) ?? memberById.get(selectedPair.aId))
    : undefined;
  const pairMemberB = selectedPair
    ? (displayMemberById.get(selectedPair.bId) ?? memberById.get(selectedPair.bId))
    : undefined;

  // Fallback for an edge clicked before any messages exist on a hierarchy line
  const selectedHierarchyEnds = React.useMemo(() => {
    if (!selectedEdgeEnds || selectedPair) return null;
    const a = displayMemberById.get(selectedEdgeEnds.aId) ?? memberById.get(selectedEdgeEnds.aId);
    const b = displayMemberById.get(selectedEdgeEnds.bId) ?? memberById.get(selectedEdgeEnds.bId);
    if (!a || !b) return null;
    const aIsParent = parentById.get(b.id) === a.id;
    return aIsParent ? { from: a, to: b } : { from: b, to: a };
  }, [displayMemberById, memberById, parentById, selectedEdgeEnds, selectedPair]);

  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">
            {members.length} {members.length === 1 ? "member" : "members"}
          </span>
          {activeCount > 0 && (
            <Badge variant="success" size="sm" className="tabular-nums">
              {activeCount} active
            </Badge>
          )}
          {activeCommCount > 0 && (
            <Badge
              variant="outline"
              size="sm"
              className="border-amber-500/40 bg-amber-500/10 text-amber-400 light:text-amber-700 tabular-nums"
            >
              <Radio aria-hidden="true" className="size-2.5 animate-pulse" />
              {activeCommCount} live {activeCommCount === 1 ? "link" : "links"}
            </Badge>
          )}
          {selectedMember && (
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] text-foreground">
              <span className="max-w-[140px] truncate">Selected: {selectedMember.name}</span>
              <button
                type="button"
                aria-label="Clear selected member"
                onClick={() => {
                  setLocalSelectedDeptId(null);
                  onSelect(null);
                }}
                className="inline-flex size-3.5 items-center justify-center rounded-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-muted-foreground sm:inline">
            Click a person or arrow to read messages
          </span>
          {expandableIds.length > 0 && (
            <Button
              type="button"
              variant="ghost-muted"
              size="xs"
              onClick={() => setCollapsedIds(allCollapsed ? new Set() : new Set(expandableIds))}
            >
              {allCollapsed ? "Expand all" : "Collapse all"}
            </Button>
          )}
        </div>
      </div>

      {members.length === 0 ? (
        <Empty size="compact" className="rounded-xl border border-dashed border-border/70">
          <EmptyMedia variant="icon">
            <Users aria-hidden="true" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>No team members yet</EmptyTitle>
            <EmptyDescription>
              The Chief of Staff and delegated managers or specialists will appear here as a company
              org chart once spawned.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-muted/20">
            <div
              ref={canvasRef}
              role="tree"
              aria-label="Team hierarchy"
              style={{
                backgroundImage:
                  "radial-gradient(circle, color-mix(in srgb, currentColor 11%, transparent) 1px, transparent 1px)",
                backgroundSize: "18px 18px",
              }}
              className="relative inline-flex min-w-full flex-col items-center gap-10 px-6 py-7"
            >
              {canvasSize.width > 0 && canvasSize.height > 0 && (
                <svg
                  aria-hidden="true"
                  width={canvasSize.width}
                  height={canvasSize.height}
                  viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
                  className="pointer-events-none absolute inset-0 z-0 overflow-visible"
                >
                  <defs>
                    <filter id="org-active-glow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>

                    <marker
                      id="org-arrow-active"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f59e0b" />
                    </marker>
                    <marker
                      id="org-arrow-recorded"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto-start-reverse"
                    >
                      <path
                        d="M 0 1.5 L 9 5 L 0 8.5 z"
                        fill="currentColor"
                        className="text-foreground/60"
                      />
                    </marker>
                    <marker
                      id="org-arrow-muted"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path
                        d="M 0 1.5 L 9 5 L 0 8.5 z"
                        fill="currentColor"
                        className="text-border"
                      />
                    </marker>
                  </defs>

                  {measuredEdges.map((edge) => {
                    const isEdgeSelected = selectedEdgeKey === edge.key;
                    const markerUrl = edge.isActive
                      ? "url(#org-arrow-active)"
                      : edge.messageCount > 0
                        ? "url(#org-arrow-recorded)"
                        : "url(#org-arrow-muted)";
                    const markerEnd =
                      edge.arrowMode === "forward" || edge.arrowMode === "both"
                        ? markerUrl
                        : undefined;
                    const markerStart =
                      edge.arrowMode === "backward" || edge.arrowMode === "both"
                        ? markerUrl
                        : undefined;

                    return (
                      <g
                        key={edge.key}
                        data-org-edge={edge.key}
                        data-org-active={edge.isActive ? "true" : "false"}
                      >
                        {edge.isActive && (
                          <path
                            d={edge.path}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth={6}
                            strokeOpacity={0.32}
                            strokeLinecap="round"
                            filter="url(#org-active-glow)"
                          />
                        )}
                        <path
                          d={edge.path}
                          fill="none"
                          stroke={edge.isActive ? "#f59e0b" : "currentColor"}
                          strokeWidth={isEdgeSelected ? 3 : edge.isActive ? 2.25 : 1.5}
                          strokeLinecap="round"
                          strokeDasharray={
                            edge.kind === "peer" && !edge.isActive ? "4 4" : undefined
                          }
                          markerStart={markerStart}
                          markerEnd={markerEnd}
                          filter={edge.isActive ? "url(#org-active-glow)" : undefined}
                          className={cn(
                            !edge.isActive &&
                              (edge.messageCount > 0 ? "text-foreground/55" : "text-border"),
                            isEdgeSelected && !edge.isActive && "text-primary",
                          )}
                        />
                        {edge.isActive && (
                          <path
                            d={edge.path}
                            fill="none"
                            stroke="#fef3c7"
                            strokeWidth={2}
                            strokeLinecap="round"
                            strokeDasharray="6 18"
                            className="motion-reduce:hidden"
                          >
                            <animate
                              attributeName="stroke-dashoffset"
                              from="24"
                              to="0"
                              dur="1s"
                              repeatCount="indefinite"
                            />
                          </path>
                        )}
                        <path
                          d={edge.path}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={18}
                          className="pointer-events-auto cursor-pointer"
                          onClick={() => handleSelectEdge(edge.key)}
                        />
                      </g>
                    );
                  })}
                </svg>
              )}

              {measuredEdges.map((edge) => {
                if (edge.messageCount === 0 && !edge.isActive) return null;
                const fromName =
                  displayMemberById.get(edge.fromId)?.name ??
                  memberById.get(edge.fromId)?.name ??
                  edge.fromId;
                const toName =
                  displayMemberById.get(edge.toId)?.name ??
                  memberById.get(edge.toId)?.name ??
                  edge.toId;
                const isEdgeSelected = selectedEdgeKey === edge.key;
                return (
                  <button
                    key={`pill:${edge.key}`}
                    type="button"
                    aria-label={`Messages between ${fromName} and ${toName} (${edge.messageCount})`}
                    aria-pressed={isEdgeSelected}
                    onClick={() => handleSelectEdge(edge.key)}
                    style={{
                      left: `${edge.labelX}px`,
                      top: `${edge.labelY}px`,
                    }}
                    className={cn(
                      "absolute z-20 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums shadow-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      edge.isActive
                        ? "border-amber-400/70 bg-amber-950/90 text-amber-200 light:bg-amber-50 light:text-amber-800 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                        : "border-border bg-card/95 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                      isEdgeSelected && "ring-2 ring-ring",
                    )}
                  >
                    {edge.isActive && (
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-amber-400 animate-ping"
                      />
                    )}
                    <MessageSquare aria-hidden="true" className="size-2.5" />
                    <span>{edge.messageCount}</span>
                  </button>
                );
              })}

              <div className="relative z-10 flex flex-wrap items-start justify-center gap-8">
                {roots.map((rootNode) => (
                  <OrgNodeBranch key={rootNode.member.id} {...renderBranchProps(rootNode)} />
                ))}
              </div>
            </div>
          </div>

          {members.length > rawLimitedMembers.length && (
            <div className="flex items-center justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setTreeLimit((n) => n + TREE_PAGE_SIZE)}
              >
                Show {Math.min(TREE_PAGE_SIZE, members.length - rawLimitedMembers.length)} more
                members
              </Button>
            </div>
          )}

          {(selectedPair || selectedHierarchyEnds) && (
            <section
              aria-label="Conversation between team members"
              className="rounded-xl border border-border/80 bg-card/90 p-3.5 shadow-xs"
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                  <span className="truncate">
                    {pairMemberA?.name ?? selectedHierarchyEnds?.from.name}
                  </span>
                  <ArrowRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                  <span className="truncate">
                    {pairMemberB?.name ?? selectedHierarchyEnds?.to.name}
                  </span>
                  {selectedPair?.isActive && (
                    <Badge
                      variant="outline"
                      size="sm"
                      className="border-amber-500/40 bg-amber-500/10 text-amber-400 light:text-amber-700"
                    >
                      Active communication
                    </Badge>
                  )}
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    ({selectedPair?.entries.length ?? 0})
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => {
                      const aIsSynthetic =
                        pairMemberA !== undefined && deptGroupsByManagerId.has(pairMemberA.id);
                      const bIsSynthetic =
                        pairMemberB !== undefined && deptGroupsByManagerId.has(pairMemberB.id);
                      if (pairMemberA && pairMemberB && !aIsSynthetic && !bIsSynthetic) {
                        onOpenLog(undefined, [pairMemberA.id, pairMemberB.id]);
                        return;
                      }
                      const targetId =
                        pairMemberA && !aIsSynthetic
                          ? pairMemberA.id
                          : pairMemberB && !bIsSynthetic
                            ? pairMemberB.id
                            : undefined;
                      onOpenLog(targetId);
                    }}
                  >
                    Open in Chat log
                  </Button>
                  <button
                    type="button"
                    aria-label="Close conversation panel"
                    onClick={() => setSelectedEdgeKey(null)}
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              </div>

              {selectedPair && selectedPair.entries.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {((pairMemberA && deptGroupsByManagerId.has(pairMemberA.id)) ||
                    (pairMemberB && deptGroupsByManagerId.has(pairMemberB.id))) && (
                    <p className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300 light:text-amber-800">
                      Grouped under this department for clarity. The messages below show the actual
                      sender and recipient (Chief of Staff messaged these specialists directly in
                      this run).
                    </p>
                  )}
                  <div className="flex max-h-[280px] flex-col gap-1.5 overflow-y-auto pr-1">
                    {selectedPair.entries.map((entry) => {
                      const fromM = resolveDisplayMember(entry.from);
                      const toM = resolveDisplayMember(entry.to);
                      const fromMeta = fromM ? displayMetaById.get(fromM.id) : undefined;
                      const isBypass =
                        deptChildParentRootId !== null &&
                        ((fromM?.id === deptChildParentRootId &&
                          toM !== undefined &&
                          !/\bmanager\b/i.test(toM.name)) ||
                          (toM?.id === deptChildParentRootId &&
                            fromM !== undefined &&
                            !/\bmanager\b/i.test(fromM.name)));
                      return (
                        <OverviewEntryCard
                          key={entry.id}
                          entry={entry}
                          fromMember={fromM}
                          toMember={toM}
                          fromMeta={fromMeta}
                          isDirectBypass={isBypass}
                          selected={null}
                          onSelectAttribution={(id) => {
                            setSelectedEdgeKey(null);
                            onSelect(id);
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No direct messages recorded on this reporting link yet.
                </p>
              )}
            </section>
          )}

          {selectedMember && !selectedEdgeEnds && (
            <section
              aria-label={`Messages for ${selectedMember.name}`}
              className="rounded-xl border border-border/80 bg-card/90 p-3.5 shadow-xs"
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm text-foreground">{selectedMember.name}</span>
                  {!deptGroupsByManagerId.has(selectedMember.id) && selectedMember.model && (
                    <span className="text-xs text-muted-foreground">
                      Recorded model ·{" "}
                      {formatReadableModel(selectedMember.model, selectedMember.reasoning)}
                    </span>
                  )}
                  <Badge
                    variant={
                      deptGroupsByManagerId.has(selectedMember.id)
                        ? "secondary"
                        : getStatusTone(selectedMember.status).badge
                    }
                    size="sm"
                    className="capitalize"
                  >
                    {deptGroupsByManagerId.has(selectedMember.id)
                      ? "Department"
                      : selectedMember.status || "unknown"}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {selectedMemberEntries.length}{" "}
                    {selectedMemberEntries.length === 1 ? "message" : "messages"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    onClick={() =>
                      onOpenLog(
                        deptGroupsByManagerId.has(selectedMember.id)
                          ? undefined
                          : selectedMember.id,
                      )
                    }
                  >
                    Open in Chat log
                  </Button>
                  <button
                    type="button"
                    aria-label="Close member messages"
                    onClick={() => {
                      setLocalSelectedDeptId(null);
                      onSelect(null);
                    }}
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              </div>

              {selectedMemberPartners.length > 0 && (
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={partnerFilterId === null}
                    onClick={() => setPartnerFilterId(null)}
                    className={cn(
                      "inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors",
                      partnerFilterId === null
                        ? "border-primary/40 bg-primary text-primary-foreground"
                        : "border-border/70 bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                  >
                    All activity
                  </button>
                  {selectedMemberPartners.map(({ partner, entries: pairEntries, isActive }) => {
                    const active = partnerFilterId === partner.id;
                    return (
                      <button
                        key={partner.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPartnerFilterId(active ? null : partner.id)}
                        className={cn(
                          "inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors",
                          active
                            ? "border-primary/40 bg-primary text-primary-foreground"
                            : "border-border/70 bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                        )}
                      >
                        {isActive && (
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-400" />
                        )}
                        <span className="max-w-[140px] truncate">With {partner.name}</span>
                        <span className="font-mono text-[10px] opacity-80 tabular-nums">
                          {pairEntries.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedMemberEntries.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {deptGroupsByManagerId.has(selectedMember.id) && (
                    <p className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300 light:text-amber-800">
                      This department groups specialists who were launched directly by Chief of
                      Staff in this run (no separate manager thread was recorded).
                    </p>
                  )}
                  <div className="flex max-h-[280px] flex-col gap-1.5 overflow-y-auto pr-1">
                    {selectedMemberEntries.map((entry) => {
                      const fromM = resolveDisplayMember(entry.from);
                      const toM = resolveDisplayMember(entry.to);
                      const fromMeta = fromM ? displayMetaById.get(fromM.id) : undefined;
                      const isBypass =
                        deptChildParentRootId !== null &&
                        ((fromM?.id === deptChildParentRootId &&
                          toM !== undefined &&
                          !/\bmanager\b/i.test(toM.name)) ||
                          (toM?.id === deptChildParentRootId &&
                            fromM !== undefined &&
                            !/\bmanager\b/i.test(fromM.name)));
                      return (
                        <OverviewEntryCard
                          key={entry.id}
                          entry={entry}
                          fromMember={fromM}
                          toMember={toM}
                          fromMeta={fromMeta}
                          isDirectBypass={isBypass}
                          selected={selected}
                          onSelectAttribution={(id) => onSelect(id)}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No messages or commands recorded for {selectedMember.name} yet.
                </p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
