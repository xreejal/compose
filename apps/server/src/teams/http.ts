import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@compose/contracts";
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as TeamsStore from "./TeamsStore.ts";

export const TEAMS_API_PATH = "/api/teams";

const NO_STORE = { "cache-control": "no-store" };
const MAX_BODY_BYTES = 512 * 1024;
const decodeTeamState = Schema.decodeUnknownEffect(TeamsStore.PersistedTeamStateSchema);

const authenticateWithScope = Effect.fn("TeamsHttp.authenticateWithScope")(function* (
  scope: typeof AuthOrchestrationReadScope | typeof AuthOrchestrationOperateScope,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
  const session = yield* serverAuth.authenticateHttpRequest(request).pipe(
    Effect.catchIf(EnvironmentAuth.isServerAuthCredentialError, () => Effect.succeed(null)),
    Effect.catchIf(EnvironmentAuth.isServerAuthInternalError, () =>
      Effect.succeed("internal" as const),
    ),
  );
  if (session === "internal") {
    return HttpServerResponse.jsonUnsafe(
      { error: "internal_error" },
      { status: 500, headers: NO_STORE },
    );
  }
  if (session === null) {
    return HttpServerResponse.jsonUnsafe(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (!session.scopes.includes(scope)) {
    return HttpServerResponse.jsonUnsafe(
      { error: "forbidden" },
      { status: 403, headers: NO_STORE },
    );
  }
  return null;
});

const getTeamsRoute = HttpRouter.add(
  "GET",
  TEAMS_API_PATH,
  Effect.gen(function* () {
    const refusal = yield* authenticateWithScope(AuthOrchestrationReadScope);
    if (refusal !== null) return refusal;
    const store = yield* TeamsStore.TeamsStore;
    const state = yield* store.getState;
    return HttpServerResponse.jsonUnsafe(state, { status: 200, headers: NO_STORE });
  }),
);

const saveTeamsRoute = HttpRouter.add(
  "POST",
  TEAMS_API_PATH,
  Effect.gen(function* () {
    const refusal = yield* authenticateWithScope(AuthOrchestrationOperateScope);
    if (refusal !== null) return refusal;
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (Number(request.headers["content-length"] ?? "0") > MAX_BODY_BYTES) {
      return HttpServerResponse.jsonUnsafe(
        { error: "too_large" },
        { status: 413, headers: NO_STORE },
      );
    }
    const parsed = yield* request.json.pipe(
      Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(MAX_BODY_BYTES)),
      Effect.flatMap(decodeTeamState),
      Effect.option,
    );
    if (parsed._tag === "None") {
      return HttpServerResponse.jsonUnsafe(
        { error: "invalid_request" },
        { status: 400, headers: NO_STORE },
      );
    }
    const store = yield* TeamsStore.TeamsStore;
    const saved = yield* store.saveState(parsed.value);
    return HttpServerResponse.jsonUnsafe(saved, { status: 200, headers: NO_STORE });
  }),
);

export const layer = Layer.mergeAll(getTeamsRoute, saveTeamsRoute);
