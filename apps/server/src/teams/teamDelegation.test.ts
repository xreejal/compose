import * as Schema from "effect/Schema";
import { OrchestratorMcpDelegateTaskInput } from "@compose/contracts";
import { teamTaskPrompt } from "./teamDelegation.ts";
import { describe, expect, it } from "vite-plus/test";
import type { ProviderInstanceId, ServerProvider } from "@compose/contracts";

import { classifyTeamRole, enforceTeamDelegation, isTeamGroup } from "./teamDelegation.ts";

function makeProvider(instanceId: string, modelSlugs: ReadonlyArray<string>): ServerProvider {
  return {
    instanceId: instanceId as ProviderInstanceId,
    models: modelSlugs.map((slug) => ({ slug })),
  } as unknown as ServerProvider;
}

describe("isTeamGroup", () => {
  it("matches only the internal Team marker for the thread's project", () => {
    expect(isTeamGroup({ id: "team-proj-1", name: "Team" }, "proj-1")).toBe(true);
    expect(isTeamGroup({ id: "team-proj-2", name: "Team" }, "proj-1")).toBe(false);
    expect(isTeamGroup({ id: "team-proj-1", name: "Other" }, "proj-1")).toBe(false);
    expect(isTeamGroup(null, "proj-1")).toBe(false);
  });
});

describe("classifyTeamRole", () => {
  it("maps manager and specialist labels cleanly", () => {
    expect(classifyTeamRole("Product Manager")).toBe("productManager");
    expect(classifyTeamRole("SWE Manager")).toBe("sweManager");
    expect(classifyTeamRole("research")).toBe("product");
    expect(classifyTeamRole("design")).toBe("product");
    expect(classifyTeamRole("implementation")).toBe("engineering");
    expect(classifyTeamRole("test")).toBe("engineering");
    expect(classifyTeamRole("review")).toBe("engineering");
    expect(classifyTeamRole("mystery")).toBe("unknown");
  });
});

describe("enforceTeamDelegation", () => {
  const providers = [
    makeProvider("codex-default", ["gpt-5.4", "gpt-5.4-mini"]),
    makeProvider("claude-default", ["claude-sonnet-4-6", "claude-opus-4-6"]),
  ];

  const teamModels = {
    chief: { instanceId: "claude-default", model: "claude-opus-4-6" },
    productManager: { instanceId: "claude-default", model: "claude-sonnet-4-6" },
    sweManager: { instanceId: "codex-default", model: "gpt-5.4" },
    engineering: { instanceId: "codex-default", model: "gpt-5.4-mini" },
  };

  it("blocks Chief of Staff from delegating directly to specialists", () => {
    const eng = enforceTeamDelegation({
      callerDepth: 0,
      role: "implementation",
      requestedTarget: undefined,
      teamModels,
      providers,
    });
    expect(eng.ok).toBe(false);
    if (!eng.ok) {
      expect(eng.code).toBe("invalid_request");
      expect(eng.message).toContain("SWE Manager");
    }

    const design = enforceTeamDelegation({
      callerDepth: 0,
      role: "design",
      requestedTarget: undefined,
      teamModels,
      providers,
    });
    expect(design.ok).toBe(false);
    if (!design.ok) {
      expect(design.code).toBe("invalid_request");
      expect(design.message).toContain("Product Manager");
    }
  });

  it.each([
    ["Product Manager", "Product specialists", "product", "sweManager"],
    ["SWE Manager", "Engineering & testing", "engineering", "productManager"],
  ] as const)("decodes %s and enforces its worker assignment", (manager, worker, key, peer) => {
    const decode = Schema.decodeUnknownSync(OrchestratorMcpDelegateTaskInput);
    const models = { ...teamModels, product: teamModels.productManager };
    const delegate = (role: string, callerDepth: number) =>
      enforceTeamDelegation({
        role: decode({ role, task: "Work" }).role,
        callerDepth,
        callerRoleHint: manager,
        requestedTarget: undefined,
        teamModels: models,
        providers,
      });
    const lead = delegate(manager, 0);
    expect(lead.ok).toBe(true);
    if (!lead.ok) return;
    expect(teamTaskPrompt(lead.resolvedRole, "Work")).toContain("teamManagers." + peer);
    expect(delegate(worker, 1)).toMatchObject({
      ok: true,
      resolvedRole: key,
      appliedAssignment: models[key],
    });
    expect(delegate(manager, 1).ok).toBe(false);
    expect(delegate(worker, 2).ok).toBe(false);
    expect(delegate(key === "product" ? "test" : "research", 1).ok).toBe(false);
    expect(delegate("general", 1).ok).toBe(false);
  });

  it("enforces manager model assignments at depth 0", () => {
    const result = enforceTeamDelegation({
      callerDepth: 0,
      role: "SWE Manager",
      requestedTarget: {
        providerInstanceId: "claude-default" as ProviderInstanceId,
        model: "claude-opus-4-6",
      },
      teamModels,
      providers,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedRole).toBe("sweManager");
      expect(result.target?.providerInstanceId).toBe("codex-default");
      expect(result.target?.model).toBe("gpt-5.4");
    }
  });

  it("falls back to Chief of Staff model when a specialist role has no override", () => {
    const result = enforceTeamDelegation({
      callerDepth: 1,
      callerRoleHint: "Product Manager",
      role: "research",
      requestedTarget: undefined,
      teamModels,
      providers,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedRole).toBe("product");
      expect(result.target?.providerInstanceId).toBe("claude-default");
      expect(result.target?.model).toBe("claude-opus-4-6");
    }
  });

  it("refuses unavailable models without silently substituting", () => {
    const result = enforceTeamDelegation({
      callerDepth: 1,
      callerRoleHint: "SWE Manager",
      role: "implementation",
      requestedTarget: undefined,
      teamModels: {
        chief: { instanceId: "claude-default", model: "claude-opus-4-6" },
        engineering: { instanceId: "codex-default", model: "removed-model" },
      },
      providers,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("model_unavailable");
      expect(result.message).toContain("removed-model");
    }
  });

  it("allows passthrough when no Team models are assigned yet", () => {
    const requestedTarget = {
      providerInstanceId: "codex-default" as ProviderInstanceId,
      model: "gpt-5.4",
    };
    const result = enforceTeamDelegation({
      callerDepth: 0,
      role: "SWE Manager",
      requestedTarget,
      teamModels: undefined,
      providers,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.appliedAssignment).toBeNull();
      expect(result.target).toEqual(requestedTarget);
    }
  });
});
