import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { ComposeProjectFile, COMPOSE_PROJECT_FILE_SCHEMA_URL } from "@compose/contracts";

import { fromLenientJson } from "./schemaJson.ts";

export const ComposeProjectFileFromJson = fromLenientJson(ComposeProjectFile);

const decodeComposeProjectFile = Schema.decodeExit(ComposeProjectFileFromJson);

export function parseComposeProjectFile(contents: string): ComposeProjectFile | null {
  const decoded = decodeComposeProjectFile(contents);
  return Exit.isSuccess(decoded) ? decoded.value : null;
}

export function buildComposeProjectFileJsonSchema(): Record<string, unknown> {
  const document = Schema.toJsonSchemaDocument(ComposeProjectFile, { onExcessProperty: "error" });
  const jsonSchema: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: COMPOSE_PROJECT_FILE_SCHEMA_URL,
    ...document.schema,
  };
  if (document.definitions && Object.keys(document.definitions).length > 0) {
    jsonSchema.$defs = document.definitions;
  }
  return jsonSchema;
}
