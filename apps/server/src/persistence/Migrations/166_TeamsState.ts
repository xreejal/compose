import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * Persists single-team configuration (model assignments, active project) and per-project
 * isolated memory / session state in SQLite so Teams survives restarts and browser switches.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS team_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      models_json TEXT,
      selected_project_key TEXT,
      updated_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE TABLE IF NOT EXISTS team_projects (
      project_key TEXT PRIMARY KEY,
      memory TEXT NOT NULL DEFAULT '',
      memory_updated_at INTEGER,
      handled_proposals_json TEXT,
      thread_key TEXT,
      fresh INTEGER NOT NULL DEFAULT 0,
      history_json TEXT,
      updated_at TEXT NOT NULL
    )
  `;
});
