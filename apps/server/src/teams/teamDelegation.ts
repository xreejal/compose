import type { OrchestratorMcpTarget, ProviderInstanceId, ServerProvider } from "@compose/contracts";

import { TEAM_ROLE_LABELS, type OrchestrationV2Subagent, type ThreadId } from "@compose/contracts";
export { TEAM_ROLE_LABELS };

export function teamManagerDirectory(tasks: readonly OrchestrationV2Subagent[]) {
  const managers: { productManager?: ThreadId; sweManager?: ThreadId } = {};
  for (const task of tasks) {
    if (task.origin !== "app_owned" || !task.childThreadId) continue;
    // Older delegations only stored the original assignment title.
    const role =
      task.teamRole ??
      (task.title === TEAM_ROLE_LABELS.productManager
        ? "productManager"
        : task.title === TEAM_ROLE_LABELS.sweManager
          ? "sweManager"
          : undefined);
    if (role === "productManager" || role === "sweManager") managers[role] ??= task.childThreadId;
  }
  return managers;
}

export function teamTaskPrompt(role: TeamRoleKey, task: string) {
  const manager = role === "productManager" || role === "sweManager";
  const department =
    role === "productManager" ? TEAM_ROLE_LABELS.product : TEAM_ROLE_LABELS.engineering;
  const peer = role === "productManager" ? "sweManager" : "productManager";
  const instructions = manager
    ? `Once both managers are in place, delegate only to "${department}" via delegate_task. Use orchestrator_capabilities to find teamManagers.${peer}. Coordinate directly with that manager via compose_thread_send using their threadId. If absent, check again when needed. Share decisions and blockers, avoid acknowledgment loops, and report outcomes to Chief of Staff.`
    : "Complete your own work and report to your manager. Do not delegate.";
  return `You are the ${TEAM_ROLE_LABELS[role]}. ${instructions} Do not use native subagents or launch separate threads.\n\n${task}`;
}

export type TeamRoleKey = keyof typeof TEAM_ROLE_LABELS;

export interface TeamModelAssignment {
  readonly instanceId: string;
  readonly model: string;
}

export type TeamModelsMap = Readonly<Record<string, TeamModelAssignment>>;

export interface TeamProjectState {
  readonly key: string;
  readonly memory: string;
  readonly memoryUpdatedAt?: number | undefined;
  readonly handledProposals?: ReadonlyArray<string> | undefined;
  readonly threadKey?: string | undefined;
  readonly fresh?: boolean | undefined;
  readonly history?: ReadonlyArray<string> | undefined;
}

export interface PersistedTeamState {
  readonly models?: TeamModelsMap | undefined;
  readonly selectedProjectKey?: string | undefined;
  readonly projects: ReadonlyArray<TeamProjectState>;
}

export const EMPTY_TEAM_STATE: PersistedTeamState = { projects: [] };

/**
 * Matches the internal group marker attached to Team root threads (`team-<projectId>`, name `Team`).
 */
export function isTeamGroup(
  group: { readonly id?: string; readonly name?: string } | null | undefined,
  projectId: string,
): boolean {
  return group?.id === `team-${projectId}` && group.name === "Team";
}

function normalizeRoleLabel(role: string | undefined): string {
  return (role ?? "").trim().toLowerCase();
}

export type ClassifiedTeamRole =
  | "productManager"
  | "sweManager"
  | "product"
  | "engineering"
  | "unknown";

/**
 * Classifies a delegated `role` label into one of the four Team roles under Chief of Staff.
 * Unknown/unmatched labels at depth 0 are refused rather than silently bypassing the hierarchy.
 */
export function classifyTeamRole(role: string | undefined): ClassifiedTeamRole {
  const normalized = normalizeRoleLabel(role);
  if (!normalized) return "unknown";
  if (
    normalized === "product manager" ||
    normalized === "pm" ||
    normalized.includes("product manager")
  ) {
    return "productManager";
  }
  if (
    normalized === "swe manager" ||
    normalized === "engineering manager" ||
    normalized.includes("swe manager") ||
    normalized.includes("engineering manager")
  ) {
    return "sweManager";
  }
  if (
    normalized === "product specialists" ||
    normalized === "product specialist" ||
    normalized === "product" ||
    normalized === "design" ||
    normalized === "research" ||
    normalized.includes("product ") ||
    normalized.includes("design") ||
    normalized.includes("research") ||
    normalized.includes("requirement") ||
    normalized.includes("ux")
  ) {
    return "product";
  }
  if (
    normalized === "engineering & testing" ||
    normalized === "engineering" ||
    normalized === "implementation" ||
    normalized === "test" ||
    normalized === "review" ||
    normalized === "qa" ||
    normalized.includes("engineer") ||
    normalized.includes("developer") ||
    normalized.includes("implement") ||
    normalized.includes("tester") ||
    normalized.includes("testing") ||
    normalized.includes("review")
  ) {
    return "engineering";
  }
  return "unknown";
}

export type TeamDelegationEnforcementResult =
  | {
      readonly ok: true;
      readonly resolvedRole: Exclude<TeamRoleKey, "chief">;
      readonly target: OrchestratorMcpTarget | undefined;
      readonly appliedAssignment: TeamModelAssignment | null;
    }
  | {
      readonly ok: false;
      readonly code: "invalid_request" | "provider_unavailable" | "model_unavailable";
      readonly message: string;
    };

/**
 * Enforces Chief -> Manager -> Specialist hierarchy and exact role model assignments.
 * Fails loudly when an assigned provider or model is unavailable instead of substituting.
 */
export function enforceTeamDelegation(input: {
  readonly callerDepth: number;
  readonly callerRoleHint?: string | undefined;
  readonly role: string | undefined;
  readonly requestedTarget: OrchestratorMcpTarget | undefined;
  readonly teamModels: TeamModelsMap | undefined;
  readonly providers: ReadonlyArray<ServerProvider>;
}): TeamDelegationEnforcementResult {
  const classified = classifyTeamRole(input.role);

  let resolvedRole: Exclude<TeamRoleKey, "chief">;
  if (input.callerDepth === 0) {
    if (classified === "productManager" || classified === "sweManager") {
      resolvedRole = classified;
    } else if (classified === "product" || classified === "engineering") {
      const requiredManager =
        classified === "product" ? TEAM_ROLE_LABELS.productManager : TEAM_ROLE_LABELS.sweManager;
      return {
        ok: false,
        code: "invalid_request",
        message: `Team hierarchy violation: Chief of Staff must delegate "${input.role ?? "specialist"}" work through "${requiredManager}", not directly to specialists. Call delegate_task with role "${requiredManager}" and ask them to delegate or execute it if nested delegation is unavailable.`,
      };
    } else {
      return {
        ok: false,
        code: "invalid_request",
        message: `Team hierarchy violation: Chief of Staff can only delegate directly to "${TEAM_ROLE_LABELS.productManager}" or "${TEAM_ROLE_LABELS.sweManager}". Received role "${input.role ?? "(empty)"}".`,
      };
    }
  } else {
    const manager = classifyTeamRole(input.callerRoleHint);
    if (
      input.callerDepth !== 1 ||
      !(
        (manager === "productManager" && classified === "product") ||
        (manager === "sweManager" && classified === "engineering")
      )
    ) {
      return {
        ok: false,
        code: "invalid_request",
        message:
          "Only the Product Manager may assign product workers and only the SWE Manager may assign engineering workers. Workers cannot delegate.",
      };
    }
    resolvedRole = classified;
  }

  const assignment = input.teamModels?.[resolvedRole] ?? input.teamModels?.chief;
  if (!assignment) {
    return {
      ok: true,
      resolvedRole,
      target: input.requestedTarget,
      appliedAssignment: null,
    };
  }

  const provider = input.providers.find(
    (candidate) => candidate.instanceId === assignment.instanceId,
  );
  if (!provider) {
    return {
      ok: false,
      code: "provider_unavailable",
      message: `Team role "${TEAM_ROLE_LABELS[resolvedRole]}" is assigned to provider "${assignment.instanceId}" (model "${assignment.model}"), which is not currently registered. Update the assignment in Teams → Roles before delegating.`,
    };
  }
  if (
    provider.models.length > 0 &&
    !provider.models.some((model) => model.slug === assignment.model)
  ) {
    return {
      ok: false,
      code: "model_unavailable",
      message: `Team role "${TEAM_ROLE_LABELS[resolvedRole]}" is assigned to model "${assignment.model}" on "${provider.instanceId}", which is unavailable right now. Refusing to substitute another model; update the assignment in Teams → Roles.`,
    };
  }

  return {
    ok: true,
    resolvedRole,
    appliedAssignment: assignment,
    target: {
      ...input.requestedTarget,
      driverKind: provider.driver,
      providerInstanceId: assignment.instanceId as ProviderInstanceId,
      model: assignment.model,
    },
  };
}
