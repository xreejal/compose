import {
  COMPOSE_PROJECT_FILE_NAME,
  type EnvironmentId,
  type ComposeProjectFile,
  type ComposeProjectFileScript,
} from "@compose/contracts";
import { parseComposeProjectFile } from "@compose/shared/composeProjectFile";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";

const NO_SCRIPTS: ReadonlyArray<ComposeProjectFileScript> = [];

export interface ComposeProjectFileState {
  status: "loading" | "missing" | "invalid" | "valid";
  file: ComposeProjectFile | null;
  scripts: ReadonlyArray<ComposeProjectFileScript>;
  refresh: () => void;
}

export function useComposeProjectFileState(
  environmentId: EnvironmentId,
  cwd: string | null,
): ComposeProjectFileState {
  const query = useProjectFileQuery(
    environmentId,
    cwd ?? "",
    COMPOSE_PROJECT_FILE_NAME,
    cwd !== null,
  );
  const contents = query.data && !query.data.truncated ? query.data.contents : null;
  const isPending = query.isPending;
  const refresh = query.refresh;
  if (contents === null) {
    return {
      status: isPending ? "loading" : "missing",
      file: null,
      scripts: NO_SCRIPTS,
      refresh,
    } as const;
  }
  const file = parseComposeProjectFile(contents);
  if (file === null) {
    return { status: "invalid", file: null, scripts: NO_SCRIPTS, refresh } as const;
  }
  return { status: "valid", file, scripts: file.scripts ?? NO_SCRIPTS, refresh } as const;
}
