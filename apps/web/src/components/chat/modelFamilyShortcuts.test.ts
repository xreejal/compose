import { ProviderDriverKind, ProviderInstanceId } from "@compose/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import {
  __resetRecentModelByFamilyForTests,
  extractModelFamilyAlias,
  recordRecentModelFamilyPick,
  resolveModelFamilyShortcuts,
} from "./modelFamilyShortcuts";

const codexId = ProviderInstanceId.make("codex");
const claudeId = ProviderInstanceId.make("claude");

const entries = deriveProviderInstanceEntries([
  {
    instanceId: codexId,
    driver: ProviderDriverKind.make("codex"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
  },
  {
    instanceId: claudeId,
    driver: ProviderDriverKind.make("claudeAgent"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
  },
]);

describe("extractModelFamilyAlias", () => {
  it("extracts clean family aliases from model names and slugs", () => {
    expect(extractModelFamilyAlias({ slug: "gpt-6.3-astra", name: "GPT-6.3-Astra" })).toBe("astra");
    expect(extractModelFamilyAlias({ slug: "gpt-6.2-sol", name: "GPT-6.2-Sol" })).toBe("sol");
    expect(extractModelFamilyAlias({ slug: "gpt-6.1-terra", name: "GPT-6.1 Terra" })).toBe("terra");
    expect(extractModelFamilyAlias({ slug: "gpt-6-luna", name: "GPT-6-Luna" })).toBe("luna");
    expect(extractModelFamilyAlias({ slug: "claude-opus-4-5", name: "Claude Opus 4.5" })).toBe(
      "opus",
    );
    expect(extractModelFamilyAlias({ slug: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" })).toBe(
      "sonnet",
    );
    expect(extractModelFamilyAlias({ slug: "gemini-helium", name: "Gemini Helium" })).toBe(
      "helium",
    );
    expect(extractModelFamilyAlias({ slug: "gemini-hydrogen", name: "Gemini Hydrogen" })).toBe(
      "hydrogen",
    );
  });
});

describe("resolveModelFamilyShortcuts", () => {
  beforeEach(() => {
    __resetRecentModelByFamilyForTests();
  });

  it("prefers the newest version by default, then switches to the most recently picked variant", () => {
    const options = new Map([
      [
        codexId,
        [
          { slug: "gpt-6.1-astra", name: "GPT-6.1-Astra" },
          { slug: "gpt-6.3-astra", name: "GPT-6.3-Astra" },
          { slug: "gpt-6.2-sol", name: "GPT-6.2-Sol" },
        ],
      ],
      [
        claudeId,
        [
          { slug: "claude-opus-4-5", name: "Claude Opus 4.5" },
          { slug: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
        ],
      ],
    ]);

    const initial = resolveModelFamilyShortcuts({
      instanceEntries: entries,
      modelOptionsByInstance: options,
    });
    expect(initial.find((item) => item.family === "astra")?.model).toBe("gpt-6.3-astra");
    expect(initial.find((item) => item.family === "astra")?.wasRecentlyPicked).toBe(false);

    recordRecentModelFamilyPick({
      instanceId: codexId,
      model: "gpt-6.1-astra",
      name: "GPT-6.1-Astra",
      pickedAt: 1000,
    });

    const afterPick = resolveModelFamilyShortcuts({
      instanceEntries: entries,
      modelOptionsByInstance: options,
    });
    expect(afterPick.find((item) => item.family === "astra")?.model).toBe("gpt-6.1-astra");
    expect(afterPick.find((item) => item.family === "astra")?.wasRecentlyPicked).toBe(true);
    // Most recently picked family surfaces first.
    expect(afterPick[0]?.family).toBe("astra");
  });

  it("skips legacy and unavailable models", () => {
    const options = new Map([
      [
        codexId,
        [
          { slug: "gpt-5-astra", name: "GPT-5-Astra", isLegacy: true },
          { slug: "gpt-6-astra", name: "GPT-6-Astra", isUnavailable: true },
        ],
      ],
    ]);

    const result = resolveModelFamilyShortcuts({
      instanceEntries: entries,
      modelOptionsByInstance: options,
    });
    expect(result).toHaveLength(0);
  });
});
