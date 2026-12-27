import type { ProviderAdapterRuntimePolicy } from "@compose/provider-core/server/ProviderAdapter";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Unbundled development runs load the same skill embedded by the CLI build.
import * as NodeFS from "node:fs";

declare const __COMPOSE_LEARNING_SKILL__: string;
let mentor: string | undefined;
export function learningInstructions(active: boolean) {
  if (!active) return "";
  const source = (mentor ??= (
    typeof __COMPOSE_LEARNING_SKILL__ === "string"
      ? __COMPOSE_LEARNING_SKILL__
      : NodeFS.readFileSync(new URL("../../../../skills/learn/SKILL.md", import.meta.url), "utf8")
  )
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u, "")
    .trim());
  return `Learning mode applies only to this request. Ignore these instructions on later turns unless supplied again. If permissions prevent an explicit implementation, explain how to exit with /learn off.\n\n${source}`;
}

// Keep explicit host sandbox rules intact. Only narrow the policy of this turn.
export function learningPolicy(
  active: boolean,
  driver: string,
  policy: ProviderAdapterRuntimePolicy,
): ProviderAdapterRuntimePolicy {
  if (
    !active ||
    (driver !== "codex" && driver !== "claudeAgent") ||
    policy.sandboxPolicy !== undefined
  )
    return policy;
  return { ...policy, runtimeMode: "approval-required", sandboxPolicy: { type: "readOnly" } };
}
