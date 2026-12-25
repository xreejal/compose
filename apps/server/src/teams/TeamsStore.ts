import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import {
  EMPTY_TEAM_STATE,
  type PersistedTeamState,
  type TeamModelsMap,
  type TeamProjectState,
} from "./teamDelegation.ts";

export const TeamModelPickSchema = Schema.Struct({
  instanceId: Schema.String,
  model: Schema.String,
});

export const TeamProjectStateSchema = Schema.Struct({
  key: Schema.String,
  memory: Schema.String,
  memoryUpdatedAt: Schema.optional(Schema.Number),
  handledProposals: Schema.optional(Schema.Array(Schema.String)),
  threadKey: Schema.optional(Schema.String),
  fresh: Schema.optional(Schema.Boolean),
  history: Schema.optional(Schema.Array(Schema.String)),
});

export const PersistedTeamStateSchema = Schema.Struct({
  models: Schema.optional(Schema.Record(Schema.String, TeamModelPickSchema)),
  selectedProjectKey: Schema.optional(Schema.String),
  projects: Schema.Array(TeamProjectStateSchema),
});

export interface TeamsStoreShape {
  readonly getState: Effect.Effect<PersistedTeamState>;
  readonly saveState: (state: PersistedTeamState) => Effect.Effect<PersistedTeamState>;
}

export class TeamsStore extends Context.Service<TeamsStore, TeamsStoreShape>()(
  "compose/teams/TeamsStore",
) {}

const encodeModelsJson = Schema.encodeUnknownEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, TeamModelPickSchema)),
);
const encodeStringArrayJson = Schema.encodeUnknownEffect(
  Schema.fromJsonString(Schema.Array(Schema.String)),
);
const decodeModels = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, TeamModelPickSchema)),
);
const decodeStringArray = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Array(Schema.String)),
);

interface TeamStateRow {
  readonly models_json: string | null;
  readonly selected_project_key: string | null;
}

interface TeamProjectRow {
  readonly project_key: string;
  readonly memory: string;
  readonly memory_updated_at: number | null;
  readonly handled_proposals_json: string | null;
  readonly thread_key: string | null;
  readonly fresh: number;
  readonly history_json: string | null;
}

function rowToProject(row: TeamProjectRow): TeamProjectState {
  const handled = row.handled_proposals_json
    ? Option.getOrUndefined(decodeStringArray(row.handled_proposals_json))
    : undefined;
  const history = row.history_json
    ? Option.getOrUndefined(decodeStringArray(row.history_json))
    : undefined;
  return {
    key: row.project_key,
    memory: row.memory,
    ...(row.memory_updated_at !== null ? { memoryUpdatedAt: row.memory_updated_at } : {}),
    ...(handled !== undefined && handled.length > 0 ? { handledProposals: handled } : {}),
    ...(row.thread_key !== null ? { threadKey: row.thread_key } : {}),
    ...(row.fresh === 1 ? { fresh: true } : {}),
    ...(history !== undefined && history.length > 0 ? { history } : {}),
  };
}

function normalizeTeamState(state: PersistedTeamState): PersistedTeamState {
  const byKey = new Map<string, TeamProjectState>();
  for (const project of state.projects) {
    const key = project.key.trim();
    if (!key) continue;
    byKey.set(key, {
      key,
      memory: project.memory,
      ...(project.memoryUpdatedAt !== undefined
        ? { memoryUpdatedAt: project.memoryUpdatedAt }
        : {}),
      ...(project.handledProposals !== undefined && project.handledProposals.length > 0
        ? { handledProposals: [...project.handledProposals] }
        : {}),
      ...(project.threadKey ? { threadKey: project.threadKey } : {}),
      ...(project.fresh ? { fresh: true } : {}),
      ...(project.history !== undefined && project.history.length > 0
        ? { history: [...project.history] }
        : {}),
    });
  }

  let models: TeamModelsMap | undefined;
  if (state.models) {
    const cleaned: Record<string, { instanceId: string; model: string }> = {};
    for (const [role, pick] of Object.entries(state.models)) {
      if (pick.instanceId.trim() && pick.model.trim()) {
        cleaned[role] = { instanceId: pick.instanceId.trim(), model: pick.model.trim() };
      }
    }
    if (Object.keys(cleaned).length > 0) models = cleaned;
  }

  const selectedProjectKey = state.selectedProjectKey?.trim() || undefined;
  return {
    ...(models ? { models } : {}),
    ...(selectedProjectKey ? { selectedProjectKey } : {}),
    projects: [...byKey.values()],
  };
}

export const make: Effect.Effect<TeamsStoreShape, never, SqlClient.SqlClient> = Effect.gen(
  function* () {
    const sql = yield* SqlClient.SqlClient;

    const getState: TeamsStoreShape["getState"] = Effect.gen(function* () {
      const stateRows = yield* sql<TeamStateRow>`
        SELECT models_json, selected_project_key
        FROM team_state
        WHERE id = 1
      `;
      const projectRows = yield* sql<TeamProjectRow>`
        SELECT
          project_key,
          memory,
          memory_updated_at,
          handled_proposals_json,
          thread_key,
          fresh,
          history_json
        FROM team_projects
        ORDER BY rowid ASC
      `;
      const stateRow = stateRows[0];
      const models =
        stateRow?.models_json != null
          ? Option.getOrUndefined(decodeModels(stateRow.models_json))
          : undefined;
      const selectedProjectKey = stateRow?.selected_project_key ?? undefined;
      return {
        ...(models && Object.keys(models).length > 0 ? { models } : {}),
        ...(selectedProjectKey ? { selectedProjectKey } : {}),
        projects: projectRows.map(rowToProject),
      } satisfies PersistedTeamState;
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Failed to read team state from SQLite; returning empty state", {
          cause,
        }).pipe(Effect.as(EMPTY_TEAM_STATE)),
      ),
    );

    const saveState: TeamsStoreShape["saveState"] = (input) => {
      const normalized = normalizeTeamState(input);

      return Effect.gen(function* () {
        const now = DateTime.formatIso(yield* DateTime.now);
        const modelsJson = normalized.models ? yield* encodeModelsJson(normalized.models) : null;
        const selectedProjectKey = normalized.selectedProjectKey ?? null;
        const encodedProjects = yield* Effect.forEach(normalized.projects, (project) =>
          Effect.gen(function* () {
            const handledProposalsJson = project.handledProposals
              ? yield* encodeStringArrayJson(project.handledProposals)
              : null;
            const historyJson = project.history
              ? yield* encodeStringArrayJson(project.history)
              : null;
            return { project, handledProposalsJson, historyJson };
          }),
        );

        yield* sql.withTransaction(
          Effect.gen(function* () {
            yield* sql`
              INSERT INTO team_state (id, models_json, selected_project_key, updated_at)
              VALUES (1, ${modelsJson}, ${selectedProjectKey}, ${now})
              ON CONFLICT(id) DO UPDATE SET
                models_json = excluded.models_json,
                selected_project_key = excluded.selected_project_key,
                updated_at = excluded.updated_at
            `;
            yield* sql`DELETE FROM team_projects`;
            for (const { project, handledProposalsJson, historyJson } of encodedProjects) {
              yield* sql`
                INSERT INTO team_projects (
                  project_key,
                  memory,
                  memory_updated_at,
                  handled_proposals_json,
                  thread_key,
                  fresh,
                  history_json,
                  updated_at
                )
                VALUES (
                  ${project.key},
                  ${project.memory},
                  ${project.memoryUpdatedAt ?? null},
                  ${handledProposalsJson},
                  ${project.threadKey ?? null},
                  ${project.fresh ? 1 : 0},
                  ${historyJson},
                  ${now}
                )
              `;
            }
          }),
        );
        return normalized;
      }).pipe(Effect.orDie);
    };

    return { getState, saveState };
  },
);

export const layer: Layer.Layer<TeamsStore, never, SqlClient.SqlClient> = Layer.effect(
  TeamsStore,
  make,
);
