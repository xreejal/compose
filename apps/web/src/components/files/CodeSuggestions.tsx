import { useEffect, useRef, useState, type RefObject } from "react";
import {
  DEFAULT_SERVER_SETTINGS,
  type EnvironmentId,
  ProviderInstanceId,
} from "@compose/contracts";
import * as Schema from "effect/Schema";
import * as Effect from "effect/Effect";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useServerConfigs } from "../../state/entities";
import { useTextGenerationTargets } from "../../textGenerators";
import { serverEnvironment } from "../../state/server";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useProjectEntriesQuery } from "./projectFilesQueryState";
import type { FileEditor } from "./FilePreviewPanel";

const choice = Schema.NullOr(
  Schema.Struct({ id: Schema.String, model: Schema.String, url: Schema.String }),
);
type Choice = typeof choice.Type;
const js = /^(?:[cm]?[jt]s|[jt]sx)$/;
const supported =
  /^(?:[cm]?[jt]s|[jt]sx|py|rs|go|rb|java|kt|php|c|cpp|cs|h|hpp|swift|scala|lua|sh|css|scss|html|vue|svelte|sql|dart)$/;
interface Props {
  editor: RefObject<FileEditor | null>;
  container: HTMLElement | null;
  cwd: string;
  path: string;
  environmentId: EnvironmentId;
}
interface Popup {
  left: number;
  top: number;
  names: string[];
  index: number;
  ghost?: string;
  font: string;
  accept: (name: string) => void;
}

function ModelPicker({
  environmentId,
  select,
}: {
  environmentId: EnvironmentId;
  select: (value: Choice) => void;
}) {
  const settings = useServerConfigs().get(environmentId)?.settings ?? DEFAULT_SERVER_SETTINGS;
  const { providers } = useTextGenerationTargets({
    environmentId,
    settings,
    providers: [],
    projectId: null,
    selections: [],
  });
  const models = providers.flatMap((p) =>
    p.models.map((m) => ({
      id: p.instanceId,
      model: m.slug,
      url: settings.textGenerators[p.instanceId]!.baseUrl,
    })),
  );
  return (
    <div className="absolute right-1 bottom-full z-30 mb-1 grid w-72 gap-2 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg">
      <strong>AI autocomplete</strong>
      <p>Enabling a model sends nearby code to it after a pause. Usage may cost money.</p>
      {models.length === 0 && (
        <p>Configure a text generator in Settings → Providers to choose a model.</p>
      )}
      <select
        className="rounded border bg-background p-1"
        aria-label="AI completion model"
        defaultValue=""
        onChange={(e) => select(models[Number(e.target.value)] ?? null)}
      >
        <option disabled value="">
          Choose a model
        </option>
        {models.map((m, i) => (
          <option key={i} value={i}>
            {m.model} · {m.id}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => select(null)}>
        Turn off AI
      </button>
    </div>
  );
}

export function CodeSuggestions(props: Props) {
  const extension = props.path.split(".").at(-1)?.toLowerCase() ?? "";
  return supported.test(extension) ? <Suggestions {...props} extension={extension} /> : null;
}
interface ImportRequest {
  directory: string;
  fragment: string;
  show: (names: string[]) => void;
}

function ImportSuggestions({
  request,
  cwd,
  environmentId,
}: Pick<Props, "cwd" | "environmentId"> & { request: ImportRequest }) {
  const { data } = useProjectEntriesQuery(environmentId, cwd, request.directory || undefined);
  useEffect(() => {
    if (!data) return;
    const names = data.entries
      .map((entry) => {
        const name = entry.path.split("/").at(-1)!;
        return entry.kind === "directory" ? name + "/" : name;
      })
      .filter(
        (name) =>
          name.startsWith(request.fragment) &&
          name !== request.fragment &&
          /^(?:[\w.-]+\/|.*\.(?:[cm]?[jt]sx?|json|css))$/.test(name),
      );
    request.show(names.slice(0, 12));
  }, [data, request]);
  return null;
}

function Suggestions({
  cwd,
  path,
  editor,
  container,
  extension,
  environmentId,
}: Props & { extension: string }) {
  const [imports, setImports] = useState<ImportRequest | null>(null);
  const [picker, setPicker] = useState(false);
  const [saved, setSaved] = useLocalStorage<Choice, Choice>(
    "compose:code-ai:" + environmentId,
    null,
    choice,
  );
  const config = useServerConfigs().get(environmentId)?.settings.textGenerators;
  const generator = saved && config?.[ProviderInstanceId.make(saved.id)];
  const active = generator?.enabled && saved?.url === generator.baseUrl ? saved : null;
  const id = active?.id,
    model = active?.model;
  const [error, setError] = useState("");
  const [popup, renderPopup] = useState<Popup | null>(null);
  const current = useRef<Popup | null>(null);
  useEffect(() => {
    if (!container) return;
    const doc = container.ownerDocument;
    const win = doc.defaultView!;
    let worker: Worker | undefined;
    let request = 0;
    let timer = 0;
    let aiTimer = 0;
    let pending: AbortController | undefined;
    const display = (value: Popup | null) => {
      current.current = value;
      renderPopup(value);
    };
    const dismiss = () => {
      request++;
      pending?.abort();
      setImports(null);
      win.clearTimeout(timer);
      win.clearTimeout(aiTimer);
      if (current.current) display(null);
    };
    const shadow = () => container.querySelector("diffs-container")?.shadowRoot;
    const focused = () => shadow()?.activeElement?.hasAttribute("data-content");
    const suggest = (manual: boolean) => {
      dismiss();
      const ticket = request;
      timer = win.setTimeout(
        () => {
          const instance = editor.current;
          const documentState = instance?.getEditState()?.document;
          const selections = instance?.getViewState().selections;
          if (!instance || !documentState || !focused() || selections?.length !== 1) return;
          const { start, end } = selections[0]!;
          if (start.line !== end.line || start.character !== end.character) return;
          const text = instance.getText();
          if (text.length > 400000) return;
          const offset = documentState.offsetAt(start);
          const before = text.slice(Math.max(0, offset - 4000), offset);
          const after = text.slice(offset, offset + 1000);
          const modulePath =
            js.test(extension) &&
            before.match(/(?:\bfrom\s+|\b(?:import|require)\s*\(?\s*)['"](\.\.?\/[\w./-]*)$/)?.[1];
          const prefix = modulePath
            ? modulePath.split("/").at(-1)!
            : (before.match(/[\w$]+$/)?.[0] ?? "");
          const valid = () => {
            if (
              ticket !== request ||
              !focused() ||
              editor.current !== instance ||
              instance.getText() !== text
            )
              return false;
            const sel = instance.getViewState().selections;
            return (
              sel?.length === 1 &&
              documentState.offsetAt(sel[0]!.start) === offset &&
              documentState.offsetAt(sel[0]!.end) === offset
            );
          };
          const show = (names: string[], ghost?: string) => {
            if (!valid() || (!names.length && !ghost)) return;
            const caret = shadow()?.querySelector<HTMLElement>("[data-caret]");
            if (!caret) return;
            const rect = caret.getBoundingClientRect();
            const font = win.getComputedStyle(shadow()!.activeElement!).font;
            const left = ghost ? rect.left : Math.max(0, Math.min(rect.left, win.innerWidth - 250));
            const top = ghost
              ? rect.top
              : rect.bottom + Math.min(names.length, 8) * 26 + 8 > win.innerHeight
                ? Math.max(0, rect.top - Math.min(names.length, 8) * 26 - 10)
                : rect.bottom + 3;
            display({
              left,
              top,
              names,
              index: 0,
              font,
              ...(ghost ? { ghost } : {}),
              accept(name) {
                if (!valid()) return dismiss();
                dismiss();
                const begin = ghost ? offset : offset - prefix.length;
                instance.applyEdits([
                  { range: { start: documentState.positionAt(begin), end }, newText: name },
                ]);
                const pos = documentState.positionAt(begin + name.length);
                instance.setSelections([{ start: pos, end: pos, direction: "none" }]);
                instance.focus({ preventScroll: true });
              },
            });
          };
          if (modulePath) {
            const parts = path.split("/").slice(0, -1);
            for (const segment of modulePath.split("/").slice(0, -1)) {
              if (segment === "..") {
                if (!parts.length) return;
                parts.pop();
              } else if (segment && segment !== ".") parts.push(segment);
            }
            setImports({
              directory: parts.join("/"),
              fragment: prefix,
              show(names) {
                if (!valid()) return;
                setImports(null);
                show(names);
              },
            });
            return;
          }
          if (manual || before.endsWith(".") || prefix.length >= 2) {
            const words = () =>
              Array.from(new Set(text.match(/[a-zA-Z_$][\w$]*/g)))
                .filter((n) => n !== prefix && n.startsWith(prefix))
                .slice(0, 12);
            if (js.test(extension)) {
              worker ??= new Worker(new URL("./codeSuggestions.worker.ts", import.meta.url), {
                type: "module",
              });
              worker.onmessage = ({ data }) => {
                if (data.id === ticket && data.names.length) show(data.names);
              };
              worker.onerror = () => {
                worker?.terminate();
                worker = undefined;
                show(words());
              };
              worker.postMessage({ id: ticket, text, offset, extension, prefix });
            } else show(words());
          }
          if (id && model && !manual && before.trim() && !after.split(/\r?\n/)[0]?.trim()) {
            aiTimer = win.setTimeout(async () => {
              if (!valid() || current.current) return;
              pending = new AbortController();
              try {
                const result = await Effect.runPromise(
                  serverEnvironment.completeCode.run(appAtomRegistry, {
                    environmentId,
                    input: {
                      id: ProviderInstanceId.make(id),
                      model,
                      prefix: before,
                      suffix: after,
                      language: extension,
                    },
                  }),
                  { signal: pending.signal },
                );
                if (valid()) {
                  setError("");
                  if (result && !current.current) show([], result);
                }
              } catch {
                if (valid()) setError("AI unavailable · check model");
              }
            }, 650);
          }
        },
        manual ? 0 : 65,
      );
    };
    const keydown = (e: KeyboardEvent) => {
      if (!focused()) return;
      const item = current.current;
      const manual = e.ctrlKey && e.code === "Space";
      if (e.isComposing || e.keyCode === 229) {
        dismiss();
        return;
      }
      if (
        manual ||
        (item &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.shiftKey &&
          (e.key === "Tab" ||
            e.key === "Escape" ||
            (!item.ghost && ["ArrowUp", "ArrowDown", "Enter"].includes(e.key))))
      ) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (manual) return suggest(true);
        if (!item || e.key === "Escape") return dismiss();
        if (e.key.startsWith("Arrow")) {
          const index =
            (item.index + (e.key === "ArrowDown" ? 1 : -1) + item.names.length) % item.names.length;
          display({ ...item, index });
          return;
        }
        item.accept(item.ghost ?? item.names[item.index]!);
        return;
      }
      dismiss();
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key.length === 1 || e.key === "Enter" || e.key === "Backspace")
      )
        suggest(false);
    };
    const pointer = (event: PointerEvent) => {
      if (
        !event
          .composedPath()
          .some((node) => (node as HTMLElement).dataset?.editorSuggestions !== undefined)
      )
        dismiss();
    };
    win.addEventListener("keydown", keydown, true);
    doc.addEventListener("pointerdown", pointer, true);
    container.addEventListener("scroll", dismiss, true);
    win.addEventListener("blur", dismiss);
    win.addEventListener("resize", dismiss);
    return () => {
      dismiss();
      worker?.terminate();
      win.removeEventListener("keydown", keydown, true);
      doc.removeEventListener("pointerdown", pointer, true);
      container.removeEventListener("scroll", dismiss, true);
      win.removeEventListener("blur", dismiss);
      win.removeEventListener("resize", dismiss);
    };
  }, [container, editor, extension, id, model, environmentId, path, cwd]);
  return (
    <div className="relative flex items-center justify-end gap-3 border-t px-2 py-1 text-xs text-muted-foreground">
      <span title="Ctrl + Space for suggestions, Tab to accept, Esc to dismiss">Ctrl + Space</span>
      <button type="button" aria-expanded={picker} onClick={() => setPicker(!picker)}>
        {error || (model ? "AI · " + model : "AI autocomplete · Off")}
      </button>
      {imports && <ImportSuggestions request={imports} cwd={cwd} environmentId={environmentId} />}
      {picker && (
        <ModelPicker
          environmentId={environmentId}
          select={(value) => {
            setSaved(value);
            setError("");
            setPicker(false);
          }}
        />
      )}
      {popup &&
        (popup.ghost ? (
          <span
            data-editor-suggestions
            className="pointer-events-none fixed z-50 whitespace-pre text-muted-foreground opacity-65"
            style={{ top: popup.top, left: popup.left, font: popup.font }}
          >
            {popup.ghost}
          </span>
        ) : (
          <div
            role="listbox"
            aria-label="Code suggestions"
            data-editor-suggestions
            className="fixed z-50 w-60 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-xl"
            style={{ left: popup.left, top: popup.top }}
          >
            {popup.names
              .slice(Math.max(0, popup.index - 7), Math.max(0, popup.index - 7) + 8)
              .map((name) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={name === popup.names[popup.index]}
                  key={name}
                  className="block h-[26px] w-full truncate rounded px-2 text-left font-mono hover:bg-muted aria-selected:bg-accent"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    popup.accept(name);
                  }}
                >
                  {name}
                </button>
              ))}
          </div>
        ))}
    </div>
  );
}
