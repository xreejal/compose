import { useAtomValue } from "@effect/atom-react";
import {
  TEAM_ROLE_LABELS,
  orchestrationV2SubagentDisplayStatus,
  type OrchestrationV2Subagent,
  type OrchestrationV2ThreadProjection,
  type ScopedThreadRef,
  type ThreadId,
} from "@compose/contracts";
import { threadKey, parseThreadKey } from "@compose/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@compose/client-runtime/state/shell";
import { formatSubagentDisplayTitle } from "@compose/client-runtime/state/subagent-display";
import { getModelSelectionStringOptionValue } from "@compose/shared/model";
import { selectLatestSubagentsByChildThread } from "@compose/client-runtime/state/thread-relationships";
import { resolveActiveThreadRun } from "@compose/client-runtime/state/thread-workflows";
import * as DateTime from "effect/DateTime";
import { Atom } from "effect/reactivity";

import { useSubagentChildShellsComplete } from "../../state/entities";
import { environmentThreadDetails, environmentThreadShells } from "../../state/threads";

export type Member = {
  id: string;
  parentId: string | null;
  name: string;
  model: string;
  reasoning?: string;
  status: string;
};

export type Entry = {
  coveredByResult?: boolean;
  taskTitle?: string;
  id: string;
  at: string;
  from: string;
  to?: string;
  kind: string;
  text: string;
};

export interface TeamThreadRecord {
  readonly ref: ScopedThreadRef;
  readonly parentId: string | null;
  readonly shell: EnvironmentThreadShell | null;
  readonly projection: OrchestrationV2ThreadProjection | null;
  readonly subagent?: OrchestrationV2Subagent;
}

export interface TeamData {
  members: Member[];
  entries: Entry[];
}

const KIND_ORDER: Record<string, number> = {
  assignment: 0,
  message: 1,
  command: 2,
  command_result: 3,
  result: 4,
  notification: 5,
  system: 6,
};

function toIso(value: DateTime.Utc): string {
  return DateTime.formatIso(value);
}

function resolveMemberName(record: TeamThreadRecord): string {
  const role = record.subagent?.teamRole;
  if (role === "productManager" || role === "sweManager") return TEAM_ROLE_LABELS[role];
  if (record.shell?.title) return record.shell.title;
  if (record.projection?.thread.title) {
    const title = record.projection.thread.title;
    return record.projection.thread.lineage.relationshipToParent === "subagent"
      ? formatSubagentDisplayTitle(title)
      : title;
  }
  if (record.subagent?.title) {
    return formatSubagentDisplayTitle(record.subagent.title);
  }
  if (record.subagent?.remoteChild?.title) {
    return record.subagent.remoteChild.title;
  }
  if (record.subagent?.remoteChild?.label) {
    return record.subagent.remoteChild.label;
  }
  return record.ref.threadId;
}

function resolveSelectionReasoning(
  selection:
    | { readonly options?: ReadonlyArray<{ readonly id: string; readonly value: unknown }> }
    | null
    | undefined,
): string | undefined {
  if (!selection) return undefined;
  const typed = selection as Parameters<typeof getModelSelectionStringOptionValue>[0];
  return (
    getModelSelectionStringOptionValue(typed, "reasoningEffort") ??
    getModelSelectionStringOptionValue(typed, "thought_level") ??
    getModelSelectionStringOptionValue(typed, "effort")
  );
}

function resolveMemberReasoning(record: TeamThreadRecord): string | undefined {
  return (
    resolveSelectionReasoning(record.projection?.thread.modelSelection) ??
    resolveSelectionReasoning(record.shell?.modelSelection) ??
    resolveSelectionReasoning(record.subagent?.modelSelection)
  );
}

function resolveMemberModel(record: TeamThreadRecord): string {
  return (
    record.subagent?.executedModel ??
    record.projection?.thread.modelSelection.model ??
    record.shell?.modelSelection.model ??
    record.subagent?.model ??
    record.subagent?.modelSelection?.model ??
    ""
  );
}

function resolveMemberStatus(record: TeamThreadRecord): string {
  if (record.shell?.blockedOnThreadWait) return "waiting";
  if (record.projection !== null) {
    const activeRun = resolveActiveThreadRun(record.projection);
    if (activeRun !== null) return activeRun.status;
  }
  if (record.shell !== null) {
    if (record.shell.runtime?.status !== undefined) {
      return record.shell.runtime.status;
    }
    if (record.shell.source.status !== null) {
      return record.shell.source.status;
    }
  }
  if (record.subagent !== undefined) {
    return orchestrationV2SubagentDisplayStatus(record.subagent);
  }
  return "unknown";
}

function isDelegatedShellChild(shell: EnvironmentThreadShell, parent: ScopedThreadRef): boolean {
  if (
    shell.environmentId === parent.environmentId &&
    shell.lineage.parentThreadId === parent.threadId &&
    shell.lineage.relationshipToParent === "subagent" &&
    shell.lineage.sideChat !== true
  ) {
    return true;
  }
  if (
    shell.delegatedFrom != null &&
    shell.delegatedFrom.environmentId === parent.environmentId &&
    shell.delegatedFrom.threadId === parent.threadId
  ) {
    return true;
  }
  return false;
}

function resolveSubagentTargetId(subagent: OrchestrationV2Subagent): string {
  return subagent.childThreadId ?? subagent.remoteChild?.threadId ?? subagent.id;
}

function resolveSubagentTargetRef(
  parentRef: ScopedThreadRef,
  subagent: OrchestrationV2Subagent,
): ScopedThreadRef | null {
  if (subagent.childThreadId !== null) {
    return { environmentId: parentRef.environmentId, threadId: subagent.childThreadId };
  }
  if (subagent.remoteChild !== undefined) {
    return {
      environmentId: subagent.remoteChild.environmentId,
      threadId: subagent.remoteChild.threadId,
    };
  }
  return null;
}

/**
 * Pure builder for team members and chronological entries from collected thread records.
 * Expects `records` in root-first discovery order.
 */
export function buildTeamData(records: ReadonlyArray<TeamThreadRecord>): TeamData {
  const members: Member[] = [];
  const entries: Entry[] = [];
  const seenMemberIds = new Set<string>();
  const subagentsByParentAndId = new Map<string, Map<string, OrchestrationV2Subagent>>();

  for (const record of records) {
    const memberId = record.ref.threadId;
    if (!seenMemberIds.has(memberId)) {
      seenMemberIds.add(memberId);
      const reasoning = resolveMemberReasoning(record);
      members.push({
        id: memberId,
        parentId: record.parentId,
        name: resolveMemberName(record),
        model: resolveMemberModel(record),
        ...(reasoning !== undefined ? { reasoning } : {}),
        status: resolveMemberStatus(record),
      });
    }

    const projection = record.projection;
    if (projection === null) continue;

    const subagentMap = new Map<string, OrchestrationV2Subagent>();
    subagentsByParentAndId.set(memberId, subagentMap);

    for (const subagent of projection.subagents) {
      subagentMap.set(subagent.id, subagent);
      const targetId = resolveSubagentTargetId(subagent);

      // Threadless provider-native subagents still appear as members under their parent.
      if (
        subagent.childThreadId === null &&
        subagent.remoteChild === undefined &&
        !seenMemberIds.has(subagent.id)
      ) {
        seenMemberIds.add(subagent.id);
        const subagentReasoning = resolveSelectionReasoning(subagent.modelSelection);
        members.push({
          id: subagent.id,
          parentId: memberId,
          name: subagent.title ? formatSubagentDisplayTitle(subagent.title) : subagent.id,
          model: subagent.executedModel ?? subagent.model ?? subagent.modelSelection?.model ?? "",
          ...(subagentReasoning !== undefined ? { reasoning: subagentReasoning } : {}),
          status: orchestrationV2SubagentDisplayStatus(subagent),
        });
      }

      if (subagent.prompt.trim().length > 0) {
        entries.push({
          id: `assignment:${memberId}:${subagent.id}`,
          at: toIso(subagent.startedAt ?? subagent.updatedAt),
          from: memberId,
          to: targetId,
          kind: "assignment",
          text: subagent.prompt,
        });
      }

      if (subagent.result !== null && subagent.result.trim().length > 0) {
        entries.push({
          id: `result:${memberId}:${subagent.id}`,
          at: toIso(subagent.completedAt ?? subagent.updatedAt),
          from: targetId,
          to: memberId,
          kind: "result",
          ...(subagent.title ? { taskTitle: formatSubagentDisplayTitle(subagent.title) } : {}),
          text: subagent.result,
        });
      }
    }
  }

  for (const record of records) {
    const projection = record.projection;
    if (projection === null) continue;
    const memberId = record.ref.threadId;
    const subagentMap = subagentsByParentAndId.get(memberId);

    for (const message of projection.messages) {
      const ids =
        message.delegatedCompletion?.taskIds ??
        (message.notification?.source.kind === "delegated_task"
          ? message.notification.source.taskIds
          : undefined);
      const coveredByResult =
        ids?.length && ids.every((id) => subagentMap?.get(id)?.result?.trim())
          ? { coveredByResult: true }
          : {};
      if (message.notification !== undefined) {
        const text = message.text.trim().length > 0 ? message.text : message.notification.summary;
        if (text.trim().length === 0) continue;
        const source = message.notification.source;
        let from: string = source.kind;
        if (source.kind === "delegated_task") {
          if (source.childThreadId !== undefined) {
            from = source.childThreadId;
          } else if (source.taskIds.length > 0) {
            const matched = subagentMap?.get(source.taskIds[0]!);
            if (matched !== undefined) {
              from = resolveSubagentTargetId(matched);
            }
          }
        } else if (source.kind === "subagent" && source.childThreadId !== undefined) {
          from = source.childThreadId;
        }
        entries.push({
          id: `message:${memberId}:${message.id}`,
          at: toIso(message.createdAt),
          from,
          to: memberId,
          ...coveredByResult,
          kind: "notification",
          text,
        });
        continue;
      }

      if (message.text.trim().length === 0) continue;

      if (message.role === "user") {
        let from: string = message.createdBy;
        if (message.senderThreadId !== undefined) {
          from = message.senderThreadId;
        } else if (message.linkedSender !== undefined) {
          from = seenMemberIds.has(message.linkedSender.threadId)
            ? message.linkedSender.threadId
            : message.linkedSender.title || message.linkedSender.threadId;
        } else if (
          message.delegatedCompletion !== undefined &&
          message.delegatedCompletion.taskIds.length > 0
        ) {
          const matched = subagentMap?.get(message.delegatedCompletion.taskIds[0]!);
          if (matched !== undefined) {
            from = resolveSubagentTargetId(matched);
          }
        }
        entries.push({
          id: `message:${memberId}:${message.id}`,
          at: toIso(message.createdAt),
          from,
          to: memberId,
          ...coveredByResult,
          kind: "message",
          text: message.text,
        });
      } else if (message.role === "assistant") {
        entries.push({
          id: `message:${memberId}:${message.id}`,
          at: toIso(message.createdAt),
          from: memberId,
          ...(record.parentId !== null ? { to: record.parentId } : {}),
          kind: "message",
          text: message.text,
        });
      } else {
        entries.push({
          id: `message:${memberId}:${message.id}`,
          at: toIso(message.createdAt),
          from: message.createdBy,
          to: memberId,
          kind: "system",
          text: message.text,
        });
      }
    }

    const loggedMessages = new Set(
      projection.messages.filter((m) => m.text.trim()).map((m) => m.id),
    );
    for (const item of projection.turnItems) {
      if (item.type === "user_message" || item.type === "assistant_message") {
        if (!item.text.trim() || loggedMessages.has(item.messageId)) continue;
        loggedMessages.add(item.messageId);
        const sender =
          item.type === "user_message"
            ? (item.senderThreadId ?? item.linkedSender?.threadId ?? "user")
            : memberId;
        entries.push({
          id: `message:${memberId}:${item.messageId}`,
          at: toIso(item.startedAt ?? item.updatedAt),
          from: sender,
          ...(item.type === "user_message" ? { to: memberId } : {}),
          kind: "message",
          text: item.text,
        });
        continue;
      }
      if (item.type !== "command_execution") continue;
      const commandText = item.input.trim().length > 0 ? item.input : (item.description ?? "");
      if (commandText.trim().length > 0) {
        entries.push({
          id: `command:${memberId}:${item.id}`,
          at: toIso(item.startedAt ?? item.updatedAt),
          from: memberId,
          kind: "command",
          text: commandText,
        });
      }

      const hasOutput = item.output !== undefined && item.output.trim().length > 0;
      const hasExitCode = item.exitCode !== undefined;
      const isTerminalFailure =
        item.status === "failed" || item.status === "cancelled" || item.status === "interrupted";
      if (item.completedAt !== null || hasOutput || hasExitCode) {
        let resultText = "";
        if (hasOutput && hasExitCode) {
          resultText = `[exit ${item.exitCode}]\n${item.output}`;
        } else if (hasOutput) {
          resultText = item.output!;
        } else if (hasExitCode) {
          resultText = `exit ${item.exitCode}`;
        } else if (isTerminalFailure) {
          resultText = item.status;
        }
        if (resultText.trim().length > 0) {
          entries.push({
            id: `command_result:${memberId}:${item.id}`,
            at: toIso(item.completedAt ?? item.updatedAt),
            from: memberId,
            kind: "command_result",
            text: resultText,
          });
        }
      }
    }
  }

  entries.sort((a, b) => {
    const timeDiff = Date.parse(a.at) - Date.parse(b.at);
    if (timeDiff !== 0) return timeDiff;
    const kindDiff = (KIND_ORDER[a.kind] ?? 99) - (KIND_ORDER[b.kind] ?? 99);
    if (kindDiff !== 0) return kindDiff;
    return a.id.localeCompare(b.id);
  });

  return { members, entries };
}

function teamDataEqual(a: TeamData, b: TeamData): boolean {
  if (a === b) return true;
  if (a.members.length !== b.members.length || a.entries.length !== b.entries.length) {
    return false;
  }
  for (let i = 0; i < a.members.length; i += 1) {
    const left = a.members[i]!;
    const right = b.members[i]!;
    if (
      left.id !== right.id ||
      left.parentId !== right.parentId ||
      left.name !== right.name ||
      left.model !== right.model ||
      left.reasoning !== right.reasoning ||
      left.status !== right.status
    ) {
      return false;
    }
  }
  for (let i = 0; i < a.entries.length; i += 1) {
    const left = a.entries[i]!;
    const right = b.entries[i]!;
    if (
      left.id !== right.id ||
      left.at !== right.at ||
      left.from !== right.from ||
      left.to !== right.to ||
      left.taskTitle !== right.taskTitle ||
      left.coveredByResult !== right.coveredByResult ||
      left.kind !== right.kind ||
      left.text !== right.text
    ) {
      return false;
    }
  }
  return true;
}

const teamAtomFamily = Atom.family((key: string) => {
  const rootRef = parseThreadKey(key);
  return Atom.make((get) => {
    const allShells = get(environmentThreadShells.quietThreadShellsAtom);
    const seenKeys = new Set<string>([key]);
    const queue: Array<{
      readonly ref: ScopedThreadRef;
      readonly parentId: string | null;
      readonly subagent?: OrchestrationV2Subagent;
    }> = [{ ref: rootRef, parentId: null }];
    const records: TeamThreadRecord[] = [];

    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index]!;
      const detail = get(environmentThreadDetails.threadAtom(current.ref));
      const shell = get(environmentThreadShells.quietThreadShellAtom(current.ref));
      const projection = detail?.projection ?? null;

      records.push({
        ref: current.ref,
        parentId: current.parentId,
        shell,
        projection,
        ...(current.subagent !== undefined ? { subagent: current.subagent } : {}),
      });

      const latestSubagentByChild =
        projection === null
          ? new Map<ThreadId, OrchestrationV2Subagent>()
          : selectLatestSubagentsByChildThread(projection.subagents);

      const enqueueChild = (childRef: ScopedThreadRef, subagent?: OrchestrationV2Subagent) => {
        const childKey = threadKey(childRef);
        if (seenKeys.has(childKey)) return;
        seenKeys.add(childKey);
        queue.push({
          ref: childRef,
          parentId: current.ref.threadId,
          ...(subagent !== undefined ? { subagent } : {}),
        });
      };

      if (projection !== null) {
        for (const subagent of projection.subagents) {
          const targetRef = resolveSubagentTargetRef(current.ref, subagent);
          if (targetRef !== null) {
            const latest =
              subagent.childThreadId !== null
                ? latestSubagentByChild.get(subagent.childThreadId)
                : undefined;
            const currentTask = latest ?? subagent;
            enqueueChild(
              targetRef,
              subagent.teamRole ? { ...currentTask, teamRole: subagent.teamRole } : currentTask,
            );
          }
          for (const agent of subagent.workflow?.agents ?? []) {
            if (agent.childThreadId !== undefined) {
              enqueueChild({
                environmentId: current.ref.environmentId,
                threadId: agent.childThreadId,
              });
            }
          }
        }
      }

      for (const candidate of allShells) {
        if (isDelegatedShellChild(candidate, current.ref)) {
          enqueueChild(
            { environmentId: candidate.environmentId, threadId: candidate.id },
            latestSubagentByChild.get(candidate.id),
          );
        }
      }
    }

    return buildTeamData(records);
  }).pipe(Atom.withEquality(teamDataEqual), Atom.withLabel(`web-team:${key}`));
});

/**
 * Subscribes to the scoped thread and its recursive delegated children while mounted,
 * returning team members (root first) and chronological activity entries.
 */
export function useTeam(scope: ScopedThreadRef): { members: Member[]; entries: Entry[] } {
  useSubagentChildShellsComplete(scope);
  return useAtomValue(teamAtomFamily(threadKey(scope)));
}
