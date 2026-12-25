import { describe, expect, it } from "vite-plus/test";

import {
  COMPOSE_MCP_TOOL_NAMES,
  resolveComposeMcpSummaryAction,
  resolveComposeMcpToolPresentation,
} from "./composeMcpToolPresentation.ts";

describe("resolveComposeMcpToolPresentation", () => {
  it("recognizes every Compose tool across provider prefixes and completion suffixes", () => {
    for (const tool of COMPOSE_MCP_TOOL_NAMES) {
      const presentation = resolveComposeMcpToolPresentation(tool);
      for (const prefix of [
        "mcp__compose__",
        "mcp__compose__",
        "mcp__compose__",
        "compose.",
        "compose.",
        "compose-code-direct.",
        "mcp__compose_code_direct__",
        "compose/",
        "compose:",
        "mcp_compose_",
        "compose ",
        "compose-code · ",
      ]) {
        expect(resolveComposeMcpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveComposeMcpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });
});

describe("resolveComposeMcpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(resolveComposeMcpSummaryAction("mcp__compose__compose_queue", { action: "list" })).toBe(
      "queue-list",
    );
    expect(resolveComposeMcpSummaryAction("compose_queue", { action: "edit" })).toBe("queue-edit");
    expect(resolveComposeMcpSummaryAction("compose_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolveComposeMcpSummaryAction("compose_thread_configure", {})).toBe(
      "thread-configuration",
    );
    expect(resolveComposeMcpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveComposeMcpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
