import ts from "typescript";
import standardLibrary from "typescript/lib/lib.es5.d.ts?raw";

let source = "";
let version = 0;
let fileName = "";
const lib = "/lib.es5.d.ts";
const librarySnapshot = ts.ScriptSnapshot.fromString(standardLibrary);
const service = ts.createLanguageService({
  getCompilationSettings: () => ({
    allowJs: true,
    checkJs: true,
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.ESNext,
    noResolve: true,
  }),
  getScriptFileNames: () => [fileName, lib],
  getScriptVersion: (name) => (name === lib ? "0" : String(version)),
  getScriptSnapshot: (name) =>
    name === fileName
      ? ts.ScriptSnapshot.fromString(source)
      : name === lib
        ? librarySnapshot
        : undefined,
  getCurrentDirectory: () => "/",
  getDefaultLibFileName: () => lib,
  fileExists: (name) => name === fileName || name === lib,
  readFile: (name) => (name === fileName ? source : name === lib ? standardLibrary : undefined),
  readDirectory: () => [],
});

self.onmessage = ({
  data,
}: {
  data: { id: number; text: string; offset: number; extension: string; prefix: string };
}) => {
  source = data.text;
  fileName = "/active." + data.extension;
  version++;
  try {
    const completions = service.getCompletionsAtPosition(fileName, data.offset, {
      includeCompletionsForModuleExports: false,
    });
    const prefix = data.prefix.toLowerCase();
    const names =
      completions?.entries
        .filter(
          (e) =>
            e.name.toLowerCase().startsWith(prefix) &&
            e.name !== data.prefix &&
            /^[\w$]+$/.test(e.name),
        )
        .sort((a, b) => a.sortText.localeCompare(b.sortText) || a.name.localeCompare(b.name))
        .slice(0, 12)
        .map((e) => e.name) ?? [];
    self.postMessage({ id: data.id, names });
  } catch {
    self.postMessage({ id: data.id, names: [] });
  }
};
