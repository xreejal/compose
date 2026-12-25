import { describe, expect, it } from "vite-plus/test";

import indexHtml from "../index.html?raw";
import { THEME_APPEARANCE_MODE_STORAGE_KEY } from "./themePalette";

const THEME_STORAGE_KEY = "compose:theme";

const bootScript = (() => {
  const match = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
  if (!match?.[1]) throw new Error("Could not find the inline boot script in index.html");
  return match[1];
})();

type BootResult = {
  isDark: boolean;
  themeId: string | undefined;
  themeSelected: string | undefined;
  backgroundColor: string;
  bootVariables: Record<string, string>;
  metaContent: string | null;
};

function runBootScript(options: {
  storage?: Record<string, string>;
  storageThrows?: boolean;
  prefersDark: boolean;
}): BootResult {
  const classes = new Set<string>();
  const bootVariables: Record<string, string> = {};
  const meta = {
    content: null as string | null,
    setAttribute(_name: string, value: string) {
      this.content = value;
    },
  };
  const documentElement = {
    dataset: { themeId: "stale-theme", themeSelected: "true" } as Record<
      string,
      string | undefined
    >,
    classList: {
      add: (name: string) => void classes.add(name),
      remove: (name: string) => void classes.delete(name),
      toggle: (name: string, force?: boolean) => {
        const next = force ?? !classes.has(name);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
    },
    style: {
      backgroundColor: "",
      setProperty: (name: string, value: string) => {
        bootVariables[name] = value;
      },
    },
  };
  const fakeDocument = {
    documentElement,
    querySelectorAll: (selector: string) => (selector === 'meta[name="theme-color"]' ? [meta] : []),
  };
  const fakeWindow = {
    localStorage: {
      getItem: (key: string): string | null => {
        if (options.storageThrows) throw new Error("storage blocked");
        return options.storage?.[key] ?? null;
      },
    },
    matchMedia: () => ({ matches: options.prefersDark }),
  };

  new Function("window", "document", bootScript)(fakeWindow, fakeDocument);

  return {
    isDark: classes.has("dark"),
    themeId: documentElement.dataset.themeId,
    themeSelected: documentElement.dataset.themeSelected,
    backgroundColor: documentElement.style.backgroundColor,
    bootVariables,
    metaContent: meta.content,
  };
}

describe("index.html boot script", () => {
  it("defaults to dark mode even on a light OS", () => {
    const boot = runBootScript({ prefersDark: false });
    expect(boot.isDark).toBe(true);
    expect(boot.themeId).toBeUndefined();
    expect(boot.themeSelected).toBeUndefined();
    expect(boot.backgroundColor).toBe("#0a0a09");
    expect(boot.metaContent).toBe("#0a0a09");
  });

  it("ignores stored custom theme palettes and system mode", () => {
    const boot = runBootScript({
      storage: {
        [THEME_STORAGE_KEY]: "compose-chat",
        [THEME_APPEARANCE_MODE_STORAGE_KEY]: "system",
      },
      prefersDark: false,
    });
    expect(boot.isDark).toBe(true);
    expect(boot.themeId).toBeUndefined();
    expect(boot.themeSelected).toBeUndefined();
  });

  it("uses light mode only when explicitly selected", () => {
    const fromMode = runBootScript({
      storage: { [THEME_APPEARANCE_MODE_STORAGE_KEY]: "light" },
      prefersDark: true,
    });
    expect(fromMode.isDark).toBe(false);
    expect(fromMode.backgroundColor).toBe("#ffffff");
    expect(fromMode.metaContent).toBe("#ffffff");

    const fromLegacyTheme = runBootScript({
      storage: { [THEME_STORAGE_KEY]: "light" },
      prefersDark: true,
    });
    expect(fromLegacyTheme.isDark).toBe(false);
    expect(fromLegacyTheme.backgroundColor).toBe("#ffffff");
  });

  it("falls back to dark mode if storage throws", () => {
    const boot = runBootScript({ storageThrows: true, prefersDark: false });
    expect(boot.isDark).toBe(true);
    expect(boot.backgroundColor).toBe("#0a0a09");
  });
});
