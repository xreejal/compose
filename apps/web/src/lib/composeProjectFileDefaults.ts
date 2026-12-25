import {
  COMPOSE_PROJECT_FILE_NAME,
  type EnvironmentId,
  type ProjectReadFileResult,
  type ComposeProjectFile,
} from "@compose/contracts";
import { parseComposeProjectFile } from "@compose/shared/composeProjectFile";
import { executeAtomQuery } from "@compose/client-runtime/state/runtime";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";

import {
  getProjectFileQueryAtom,
  resolveProjectFileQueryData,
} from "~/components/files/projectFilesQueryState";
import { appAtomRegistry } from "~/rpc/atomRegistry";

function toComposeProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  result: ProjectReadFileResult | null,
): ComposeProjectFile | null {
  const data = resolveProjectFileQueryData(
    environmentId,
    workspaceRoot,
    COMPOSE_PROJECT_FILE_NAME,
    result,
  );
  if (data === null || data.exists === false || data.truncated) return null;
  return parseComposeProjectFile(data.contents);
}

// Matches the destination read bound used when a draft changes project or machine.
const REFRESH_WAIT_MS = 5_000;

export async function readComposeProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  signal?: AbortSignal,
): Promise<ComposeProjectFile | null> {
  const query = getProjectFileQueryAtom(environmentId, workspaceRoot, COMPOSE_PROJECT_FILE_NAME);
  // A refresh that fails, or stalls on a reconnecting host, keeps the last file read.
  const lastRead = Option.getOrNull(AsyncResult.value(appAtomRegistry.get(query)));
  const refreshWait = AbortSignal.timeout(REFRESH_WAIT_MS);
  const result = await executeAtomQuery(appAtomRegistry, query, {
    reportDefect: false,
    reportFailure: false,
    signal:
      lastRead === null ? signal : AbortSignal.any(signal ? [signal, refreshWait] : [refreshWait]),
  });
  return toComposeProjectFile(
    environmentId,
    workspaceRoot,
    result._tag === "Success" ? result.value : lastRead,
  );
}

/** The project's settled compose.json, or `undefined` while none has loaded or a refresh is in flight. */
export function peekComposeProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): ComposeProjectFile | null | undefined {
  const result = appAtomRegistry.get(
    getProjectFileQueryAtom(environmentId, workspaceRoot, COMPOSE_PROJECT_FILE_NAME),
  );
  return AsyncResult.isSuccess(result) && !result.waiting
    ? toComposeProjectFile(environmentId, workspaceRoot, result.value)
    : undefined;
}
