import {
  EnvironmentId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderInstanceId,
  RunId,
  ThreadId,
  TurnItemId,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Subagent,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2TurnItem,
  type ScopedThreadRef,
} from "@compose/contracts";
import type { EnvironmentThreadShell } from "@compose/client-runtime/state/shell";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { buildTeamData, type TeamThreadRecord } from "./useTeam";

const ENV_LOCAL = EnvironmentId.make("env-local");
const ENV_REMOTE = EnvironmentId.make("env-remote");
const PROJECT_ID = ProjectId.make("proj-1");
const PROVIDER_INSTANCE_ID = ProviderInstanceId.make("prov-1");

function dt(iso: string): DateTime.Utc {
  return DateTime.makeUnsafe(iso);
}

function makeShell(input: {
  id: ThreadId;
  environmentId?: EnvironmentId;
  title?: string;
  model?: string;
  status?: string;
  parentThreadId?: ThreadId | null;
  relationshipToParent?: "subagent" | "fork" | null;
  blockedOnThreadWait?: boolean;
}): EnvironmentThreadShell {
  const environmentId = input.environmentId ?? ENV_LOCAL;
  return {
    environmentId,
    id: input.id,
    projectId: PROJECT_ID,
    title: input.title ?? input.id,
    providerInstanceId: PROVIDER_INSTANCE_ID,
    modelSelection: {
      instanceId: PROVIDER_INSTANCE_ID,
      model: input.model ?? "claude-sonnet-4-5",
    },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    lineage: {
      rootThreadId: ThreadId.make("root"),
      parentThreadId: input.parentThreadId ?? null,
      relationshipToParent: input.relationshipToParent ?? null,
    },
    forkedFrom: null,
    linkOrigin: null,
    delegatedFrom: null,
    handoff: null,
    workflowRun: null,
    activeProviderThreadId: null,
    latestRun: null,
    runtime: {
      status: (input.status ?? "idle") as NonNullable<EnvironmentThreadShell["runtime"]>["status"],
      activeRunId: null,
      providerInstanceId: PROVIDER_INSTANCE_ID,
      providerName: null,
      lastError: null,
      updatedAt: "2026-12-20T10:00:00.000Z",
    },
    blockedOnThreadWait: input.blockedOnThreadWait ?? false,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    pendingBackgroundTasks: [],
    providerInstanceHistory: [],
    goal: null,
    itemCount: 0,
    visibleItemCount: 0,
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-20T10:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    unsettledAt: null,
    snoozedUntil: null,
    snoozedAt: null,
    pinnedAt: null,
    pinOrderKey: null,
    activeOrderKey: null,
    pullRequests: [],
    deletedAt: null,
    source: {
      status: (input.status ?? "idle") as EnvironmentThreadShell["source"]["status"],
    } as EnvironmentThreadShell["source"],
  };
}

function makeProjection(input: {
  id: ThreadId;
  title?: string;
  model?: string;
  status?: string;
  blockedOnThreadWait?: boolean;
  relationshipToParent?: "subagent" | "fork" | null;
  parentThreadId?: ThreadId | null;
  runs?: OrchestrationV2ThreadProjection["runs"];
  subagents?: ReadonlyArray<OrchestrationV2Subagent>;
  messages?: ReadonlyArray<OrchestrationV2ConversationMessage>;
  turnItems?: ReadonlyArray<OrchestrationV2TurnItem>;
}): OrchestrationV2ThreadProjection {
  return {
    thread: {
      id: input.id,
      projectId: PROJECT_ID,
      title: input.title ?? input.id,
      providerInstanceId: PROVIDER_INSTANCE_ID,
      modelSelection: {
        instanceId: PROVIDER_INSTANCE_ID,
        model: input.model ?? "claude-sonnet-4-5",
      },
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      lineage: {
        rootThreadId: ThreadId.make("root"),
        parentThreadId: input.parentThreadId ?? null,
        relationshipToParent: input.relationshipToParent ?? null,
      },
      forkedFrom: null,
      activeProviderThreadId: null,
      status: input.status ?? "idle",
      blockedOnThreadWait: input.blockedOnThreadWait ?? false,
      createdAt: dt("2026-12-20T10:00:00.000Z"),
      updatedAt: dt("2026-12-20T10:00:00.000Z"),
      archivedAt: null,
      deletedAt: null,
      settledOverride: null,
      settledAt: null,
      latestRunId: null,
      latestUserMessageAt: null,
      pendingRuntimeRequest: null,
      hasActionableProposedPlan: false,
      itemCount: 0,
      visibleItemCount: 0,
      pullRequests: [],
    } as unknown as OrchestrationV2ThreadProjection["thread"],
    runs: (input.runs ?? []) as OrchestrationV2ThreadProjection["runs"],
    providerThreads: [],
    providerSessions: [],
    checkpoints: [],
    checkpointScopes: [],
    plans: [],
    subagents: [...(input.subagents ?? [])],
    messages: [...(input.messages ?? [])],
    turnItems: [...(input.turnItems ?? [])],
    visibleTurnItems: [],
    contextTransfers: [],
    pendingRequests: [],
  } as unknown as OrchestrationV2ThreadProjection;
}

describe("buildTeamData", () => {
  it("returns root first with recursive delegated children, actual status, and chronological attributed entries", () => {
    const rootId = ThreadId.make("root");
    const childId = ThreadId.make("child-1");
    const grandchildId = ThreadId.make("grandchild-1");
    const remoteChildId = ThreadId.make("remote-1");

    const rootRef: ScopedThreadRef = { environmentId: ENV_LOCAL, threadId: rootId };
    const childRef: ScopedThreadRef = { environmentId: ENV_LOCAL, threadId: childId };
    const grandchildRef: ScopedThreadRef = { environmentId: ENV_LOCAL, threadId: grandchildId };
    const remoteRef: ScopedThreadRef = { environmentId: ENV_REMOTE, threadId: remoteChildId };

    const records: TeamThreadRecord[] = [
      {
        ref: rootRef,
        parentId: null,
        shell: makeShell({
          id: rootId,
          title: "Coordinator",
          model: "claude-opus-4-5",
          blockedOnThreadWait: true,
        }),
        projection: makeProjection({
          id: rootId,
          title: "Coordinator",
          model: "claude-opus-4-5",
          blockedOnThreadWait: true,
          subagents: [
            {
              id: NodeId.make("sub-1"),
              threadId: rootId,
              runId: RunId.make("run-1"),
              parentNodeId: NodeId.make("node-1"),
              origin: "app_owned",
              createdBy: "agent",
              driver: "claude",
              providerInstanceId: PROVIDER_INSTANCE_ID,
              providerThreadId: null,
              childThreadId: childId,
              nativeTaskRef: null,
              prompt: "Investigate auth bug",
              title: "Subagent: Auth Researcher",
              model: "claude-sonnet-4-5",
              status: "running",
              result: "Found token expiry bug",
              startedAt: dt("2026-12-20T10:01:00.000Z"),
              completedAt: dt("2026-12-20T10:04:00.000Z"),
              updatedAt: dt("2026-12-20T10:04:00.000Z"),
              promptOmitted: false,
              resultOmitted: false,
            } as unknown as OrchestrationV2Subagent,
            {
              id: NodeId.make("sub-remote"),
              threadId: rootId,
              runId: RunId.make("run-1"),
              parentNodeId: NodeId.make("node-2"),
              origin: "app_owned",
              createdBy: "agent",
              driver: "codex",
              providerInstanceId: PROVIDER_INSTANCE_ID,
              providerThreadId: null,
              childThreadId: null,
              remoteChild: {
                environmentId: ENV_REMOTE,
                threadId: remoteChildId,
                label: "vps",
                title: "Remote Worker",
              },
              nativeTaskRef: null,
              prompt: "Run remote benchmark",
              title: "Remote Worker",
              model: "gpt-5.2",
              status: "completed",
              result: null,
              startedAt: dt("2026-12-20T10:01:30.000Z"),
              completedAt: null,
              updatedAt: dt("2026-12-20T10:01:30.000Z"),
              promptOmitted: false,
              resultOmitted: false,
            } as unknown as OrchestrationV2Subagent,
          ],
          messages: [
            {
              id: MessageId.make("m-user"),
              threadId: rootId,
              runId: RunId.make("run-1"),
              nodeId: null,
              createdBy: "user",
              createdSource: "web",
              role: "user",
              text: "Fix the auth bug",
              attachments: [],
              streaming: false,
              createdAt: dt("2026-12-20T10:00:00.000Z"),
              updatedAt: dt("2026-12-20T10:00:00.000Z"),
            } as unknown as OrchestrationV2ConversationMessage,
            {
              id: MessageId.make("m-notif"),
              threadId: rootId,
              runId: null,
              nodeId: null,
              createdBy: "system",
              createdSource: "server",
              role: "user",
              text: "",
              attachments: [],
              streaming: false,
              notification: {
                source: { kind: "delegated_task", taskIds: [NodeId.make("sub-1")] },
                outcome: "completed",
                summary: "Auth Researcher completed",
              },
              createdAt: dt("2026-12-20T10:04:05.000Z"),
              updatedAt: dt("2026-12-20T10:04:05.000Z"),
            } as unknown as OrchestrationV2ConversationMessage,
          ],
        }),
      },
      {
        ref: childRef,
        parentId: rootId,
        shell: makeShell({
          id: childId,
          title: "Auth Researcher",
          model: "claude-sonnet-4-5",
          status: "running",
          parentThreadId: rootId,
          relationshipToParent: "subagent",
        }),
        projection: makeProjection({
          id: childId,
          title: "Subagent: Auth Researcher",
          model: "claude-sonnet-4-5",
          status: "running",
          relationshipToParent: "subagent",
          parentThreadId: rootId,
          subagents: [
            {
              id: NodeId.make("sub-2"),
              threadId: childId,
              runId: RunId.make("run-2"),
              parentNodeId: NodeId.make("node-3"),
              origin: "provider_native",
              createdBy: "agent",
              driver: "claude",
              providerInstanceId: PROVIDER_INSTANCE_ID,
              providerThreadId: null,
              childThreadId: grandchildId,
              nativeTaskRef: null,
              prompt: "Check JWT parser",
              title: "JWT Checker",
              model: "claude-haiku-4-5",
              status: "completed",
              result: "JWT parser OK",
              startedAt: dt("2026-12-20T10:02:00.000Z"),
              completedAt: dt("2026-12-20T10:03:00.000Z"),
              updatedAt: dt("2026-12-20T10:03:00.000Z"),
              promptOmitted: false,
              resultOmitted: false,
            } as unknown as OrchestrationV2Subagent,
          ],
          turnItems: [
            {
              id: TurnItemId.make("cmd-1"),
              threadId: childId,
              runId: RunId.make("run-2"),
              nodeId: NodeId.make("node-cmd"),
              ordinal: 1,
              type: "command_execution",
              status: "completed",
              input: "pnpm test auth",
              output: "3 passed",
              exitCode: 0,
              startedAt: dt("2026-12-20T10:02:10.000Z"),
              completedAt: dt("2026-12-20T10:02:20.000Z"),
              updatedAt: dt("2026-12-20T10:02:20.000Z"),
            } as unknown as OrchestrationV2TurnItem,
          ],
        }),
      },
      {
        ref: remoteRef,
        parentId: rootId,
        shell: makeShell({
          id: remoteChildId,
          environmentId: ENV_REMOTE,
          title: "Remote Worker",
          model: "gpt-5.2",
          status: "completed",
        }),
        projection: null,
      },
      {
        ref: grandchildRef,
        parentId: childId,
        shell: makeShell({
          id: grandchildId,
          title: "JWT Checker",
          model: "claude-haiku-4-5",
          status: "completed",
          parentThreadId: childId,
          relationshipToParent: "subagent",
        }),
        projection: makeProjection({
          id: grandchildId,
          title: "JWT Checker",
          model: "claude-haiku-4-5",
          status: "completed",
          messages: [
            {
              id: MessageId.make("m-gc-msg"),
              threadId: grandchildId,
              runId: null,
              nodeId: null,
              createdBy: "agent",
              createdSource: "mcp",
              senderThreadId: childId,
              role: "user",
              text: "Focus on RS256",
              attachments: [],
              streaming: false,
              createdAt: dt("2026-12-20T10:02:05.000Z"),
              updatedAt: dt("2026-12-20T10:02:05.000Z"),
            } as unknown as OrchestrationV2ConversationMessage,
            {
              id: MessageId.make("m-gc-reply"),
              threadId: grandchildId,
              runId: null,
              nodeId: null,
              createdBy: "agent",
              createdSource: "provider",
              role: "assistant",
              text: "RS256 verified",
              attachments: [],
              streaming: false,
              createdAt: dt("2026-12-20T10:02:50.000Z"),
              updatedAt: dt("2026-12-20T10:02:50.000Z"),
            } as unknown as OrchestrationV2ConversationMessage,
          ],
        }),
      },
    ];

    const result = buildTeamData(records);

    expect(result.members).toEqual([
      {
        id: "root",
        parentId: null,
        name: "Coordinator",
        model: "claude-opus-4-5",
        status: "waiting",
      },
      {
        id: "child-1",
        parentId: "root",
        name: "Auth Researcher",
        model: "claude-sonnet-4-5",
        status: "running",
      },
      {
        id: "remote-1",
        parentId: "root",
        name: "Remote Worker",
        model: "gpt-5.2",
        status: "completed",
      },
      {
        id: "grandchild-1",
        parentId: "child-1",
        name: "JWT Checker",
        model: "claude-haiku-4-5",
        status: "completed",
      },
    ]);

    expect(
      result.entries.map((entry) => ({ kind: entry.kind, from: entry.from, to: entry.to })),
    ).toEqual([
      { kind: "message", from: "user", to: "root" },
      { kind: "assignment", from: "root", to: "child-1" },
      { kind: "assignment", from: "root", to: "remote-1" },
      { kind: "assignment", from: "child-1", to: "grandchild-1" },
      { kind: "message", from: "child-1", to: "grandchild-1" },
      { kind: "command", from: "child-1", to: undefined },
      { kind: "command_result", from: "child-1", to: undefined },
      { kind: "message", from: "grandchild-1", to: "child-1" },
      { kind: "result", from: "grandchild-1", to: "child-1" },
      { kind: "result", from: "child-1", to: "root" },
      { kind: "notification", from: "child-1", to: "root" },
    ]);

    // Verify chronological ISO timestamps
    for (let i = 1; i < result.entries.length; i += 1) {
      expect(Date.parse(result.entries[i]!.at)).toBeGreaterThanOrEqual(
        Date.parse(result.entries[i - 1]!.at),
      );
    }
  });

  it("handles threadless provider-native subagents and omits empty entries without fabricating data", () => {
    const rootId = ThreadId.make("root");
    const records: TeamThreadRecord[] = [
      {
        ref: { environmentId: ENV_LOCAL, threadId: rootId },
        parentId: null,
        shell: makeShell({ id: rootId, title: "Root", model: "" }),
        projection: makeProjection({
          id: rootId,
          title: "Root",
          model: "",
          status: "idle",
          subagents: [
            {
              id: NodeId.make("native-1"),
              threadId: rootId,
              runId: null,
              parentNodeId: NodeId.make("n-1"),
              origin: "provider_native",
              createdBy: "agent",
              driver: "claude",
              providerInstanceId: PROVIDER_INSTANCE_ID,
              providerThreadId: null,
              childThreadId: null,
              nativeTaskRef: null,
              prompt: "",
              title: "Subagent: Explorer",
              model: null,
              status: "idle",
              parked: true,
              result: null,
              startedAt: null,
              completedAt: null,
              updatedAt: dt("2026-12-20T10:00:00.000Z"),
              promptOmitted: false,
              resultOmitted: false,
            } as unknown as OrchestrationV2Subagent,
          ],
        }),
      },
    ];

    const result = buildTeamData(records);
    expect(result.members).toEqual([
      {
        id: "root",
        parentId: null,
        name: "Root",
        model: "",
        status: "idle",
      },
      {
        id: "native-1",
        parentId: "root",
        name: "Explorer",
        model: "",
        status: "waiting",
      },
    ]);
    expect(result.entries).toEqual([]);
  });
});
