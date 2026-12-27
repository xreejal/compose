import { OrchestrationMessageContext, ProviderInstanceId } from "@compose/contracts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  claudeRuntimeQueryPolicyForRuntimePolicy,
  CLAUDE_READ_ONLY_ALLOWED_TOOLS,
} from "./Adapters/ClaudeAdapter.ts";
import { buildCodexTurnStartParams } from "./Adapters/CodexAdapter.ts";
import { withInlineContext } from "./ContextHandoffDelivery.ts";
import { learningInstructions, learningPolicy } from "./learningMode.ts";

const decodeContext = Schema.decodeEffect(OrchestrationMessageContext);
const policy = { runtimeMode: "full-access", interactionMode: "default", cwd: null } as const;
it.effect(
  "sends the mentor once on each learning turn and restores ordinary Codex requests on exit",
  () =>
    Effect.gen(function* () {
      for (const active of [true, true, false]) {
        const context = yield* decodeContext({
          version: 1,
          records: [],
          ...(active ? { learningMode: true as const } : {}),
        });
        const instructions = learningInstructions(context.learningMode === true);
        const text = withInlineContext(instructions, "What is a tool call?");
        const params = yield* buildCodexTurnStartParams({
          nativeThreadId: "native-learning",
          codexInput: [{ type: "text", text }],
          runtimePolicy: learningPolicy(active, "codex", policy),
          modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
        });
        assert.equal(params.sandboxPolicy?.type, active ? "readOnly" : "dangerFullAccess");
        assert.equal(
          JSON.stringify(params.input).split("Compose Engineering Mentor").length,
          active ? 2 : 1,
        );
        if (active) {
          assert.include(text, "Do not turn ordinary factual questions into unnecessary quizzes");
          assert.include(text, "Do not edit the repository");
          assert.include(text, "one-task exception");
          assert.include(text, "Debug with me");
          assert.include(text, "Trace this");
        } else assert.equal(text, "What is a tool call?");
      }
    }),
);
it("keeps host overrides and unrelated driver permissions intact", () => {
  const override = { ...policy, sandboxPolicy: { type: "readOnly" } };
  assert.strictEqual(learningPolicy(true, "codex", override), override);
  assert.strictEqual(learningPolicy(true, "other", policy), policy);
  assert.equal(learningPolicy(true, "claudeAgent", policy).runtimeMode, "approval-required");
});

it("selects Claude read-only tools only during learning", () => {
  const query = (active: boolean) =>
    claudeRuntimeQueryPolicyForRuntimePolicy(learningPolicy(active, "claudeAgent", policy));
  assert.deepEqual(query(true).tools, CLAUDE_READ_ONLY_ALLOWED_TOOLS);
  assert.isUndefined(query(false).tools);
});
