import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as TeamsStore from "./TeamsStore.ts";

const makeTestLayer = () =>
  TeamsStore.layer.pipe(
    Layer.provide(
      SqlitePersistence.layerConfig.pipe(
        Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "compose-teams-store-" })),
      ),
    ),
    Layer.provide(NodeServices.layer),
  );

it.effect("persists and isolates Team state and project memory in SQLite", () =>
  Effect.gen(function* () {
    const store = yield* TeamsStore.TeamsStore;

    expect(yield* store.getState).toEqual({ projects: [] });

    const saved = yield* store.saveState({
      models: {
        chief: { instanceId: "claude-default", model: "claude-opus-4-6" },
        sweManager: { instanceId: "codex-default", model: "gpt-5.4" },
      },
      selectedProjectKey: "env-1:proj-a",
      projects: [
        {
          key: "env-1:proj-a",
          memory: "- Uses Effect SQLite",
          memoryUpdatedAt: 1700000000000,
          handledProposals: ["prop-1"],
          threadKey: "env-1:thread-a",
          fresh: false,
          history: ["env-1:thread-old"],
        },
        {
          key: "env-1:proj-b",
          memory: "- Separate project memory",
          fresh: true,
        },
      ],
    });

    expect(saved.projects).toHaveLength(2);
    expect(yield* store.getState).toEqual({
      models: {
        chief: { instanceId: "claude-default", model: "claude-opus-4-6" },
        sweManager: { instanceId: "codex-default", model: "gpt-5.4" },
      },
      selectedProjectKey: "env-1:proj-a",
      projects: [
        {
          key: "env-1:proj-a",
          memory: "- Uses Effect SQLite",
          memoryUpdatedAt: 1700000000000,
          handledProposals: ["prop-1"],
          threadKey: "env-1:thread-a",
          history: ["env-1:thread-old"],
        },
        {
          key: "env-1:proj-b",
          memory: "- Separate project memory",
          fresh: true,
        },
      ],
    });
  }).pipe(Effect.provide(makeTestLayer())),
);
