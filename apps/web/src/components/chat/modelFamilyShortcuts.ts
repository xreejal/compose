import type { ModelSelection, ProviderDriverKind, ProviderInstanceId } from "@compose/contracts";

import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../../providerInstances";
import { getDisplayModelName, type ModelEsque } from "./providerIconUtils";

const RECENT_MODEL_BY_FAMILY_STORAGE_KEY = "compose.recentModelByFamily.v1";

export interface RecentModelFamilyEntry {
  readonly instanceId: ProviderInstanceId;
  readonly model: string;
  readonly pickedAt: number;
}

export type RecentModelByFamilyMap = Readonly<Record<string, RecentModelFamilyEntry>>;

export interface ModelFamilyShortcut {
  readonly family: string;
  readonly label: string;
  readonly instanceId: ProviderInstanceId;
  readonly model: string;
  readonly modelDisplayName: string;
  readonly driverKind: ProviderDriverKind;
  readonly providerDisplayName: string;
  readonly acpRegistryAgentId: string | undefined;
  readonly acpRegistryIconUrl: string | undefined;
  readonly wasRecentlyPicked: boolean;
}

const SKIP_TOKENS = new Set([
  "gpt",
  "claude",
  "gemini",
  "openai",
  "anthropic",
  "google",
  "antigravity",
  "codex",
  "model",
  "latest",
  "preview",
  "exp",
  "experimental",
  "default",
  "auto",
  "chat",
  "instruct",
  "thinking",
  "reasoning",
  "fast",
  "standard",
  "beta",
  "alpha",
  "free",
  "high",
  "medium",
  "low",
  "max",
  "ultra",
  "extra",
  "persistent",
  "mini",
  "nano",
  "turbo",
  "extended",
  "context",
  "k",
  "m",
]);

const KNOWN_FAMILY_ALIASES = [
  "astra",
  "sol",
  "terra",
  "luna",
  "opus",
  "sonnet",
  "haiku",
  "helium",
  "hydrogen",
  "neon",
  "carbon",
  "flash",
  "codex",
  "spark",
  "ember",
  "nova",
] as const;

function isVersionOrDateToken(token: string): boolean {
  if (/^\d+(?:\.\d+)*$/.test(token)) return true;
  if (/^v\d+(?:\.\d+)*$/.test(token)) return true;
  if (/^\d{6,8}$/.test(token)) return true;
  if (/^\d+[km]$/.test(token)) return true;
  return false;
}

function tokenizeModelText(text: string): string[] {
  return text
    .toLowerCase()
    .replaceAll(/[()[\]{}]/g, " ")
    .split(/[^a-z0-9.]+/)
    .map((part) => part.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

/**
 * Extracts a short, memorable slash-command family alias from a model entry:
 * e.g. "GPT-6.3-Astra" -> "astra", "Claude Opus 4.5" -> "opus", "Gemini Helium" -> "helium".
 */
export function extractModelFamilyAlias(option: {
  readonly slug: string;
  readonly name: string;
  readonly shortName?: string | undefined;
}): string | null {
  const sources = [option.shortName, option.name, option.slug].filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );

  for (const source of sources) {
    const tokens = tokenizeModelText(source);
    for (const known of KNOWN_FAMILY_ALIASES) {
      if (tokens.includes(known)) {
        return known;
      }
    }
  }

  for (const source of sources) {
    const tokens = tokenizeModelText(source);
    const meaningful = tokens.filter(
      (token) => token.length >= 2 && !SKIP_TOKENS.has(token) && !isVersionOrDateToken(token),
    );
    if (meaningful.length > 0) {
      const candidate = meaningful[meaningful.length - 1] ?? meaningful[0];
      if (candidate && /^[a-z][a-z0-9]*$/.test(candidate)) {
        return candidate;
      }
    }
  }

  // Fallback for compact numeric families like "o3", "o4-mini", "4o".
  for (const source of sources) {
    const tokens = tokenizeModelText(source);
    const compact = tokens.find((token) => /^o\d+(?:[a-z]+)?$/.test(token) || /^\d+o$/.test(token));
    if (compact) return compact;
  }

  return null;
}

function parseVersionScore(text: string): number {
  const matches = text.matchAll(/(\d+(?:\.\d+)?)/g);
  let best = 0;
  for (const match of matches) {
    const value = Number.parseFloat(match[1] ?? "0");
    // Ignore date-like numbers (e.g. 20250514) when comparing versions.
    if (Number.isFinite(value) && value < 1000 && value > best) {
      best = value;
    }
  }
  return best;
}

function readStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

let inMemoryRecency: Record<string, RecentModelFamilyEntry> | null = null;
const recencyListeners = new Set<() => void>();

export function readRecentModelByFamily(): RecentModelByFamilyMap {
  if (inMemoryRecency !== null) {
    return inMemoryRecency;
  }
  const storage = readStorage();
  if (!storage) {
    inMemoryRecency = {};
    return inMemoryRecency;
  }
  try {
    const raw = storage.getItem(RECENT_MODEL_BY_FAMILY_STORAGE_KEY);
    if (!raw) {
      inMemoryRecency = {};
      return inMemoryRecency;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      inMemoryRecency = {};
      return inMemoryRecency;
    }
    const clean: Record<string, RecentModelFamilyEntry> = {};
    for (const [family, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === "object" &&
        "instanceId" in entry &&
        "model" in entry &&
        "pickedAt" in entry &&
        typeof (entry as { instanceId: unknown }).instanceId === "string" &&
        typeof (entry as { model: unknown }).model === "string" &&
        typeof (entry as { pickedAt: unknown }).pickedAt === "number"
      ) {
        clean[family.toLowerCase()] = {
          instanceId: (entry as { instanceId: string }).instanceId as ProviderInstanceId,
          model: (entry as { model: string }).model,
          pickedAt: (entry as { pickedAt: number }).pickedAt,
        };
      }
    }
    inMemoryRecency = clean;
    return inMemoryRecency;
  } catch {
    inMemoryRecency = {};
    return inMemoryRecency;
  }
}

export function recordRecentModelFamilyPick(input: {
  readonly instanceId: ProviderInstanceId;
  readonly model: string;
  readonly name?: string | undefined;
  readonly shortName?: string | undefined;
  readonly pickedAt?: number | undefined;
}): string | null {
  const family = extractModelFamilyAlias({
    slug: input.model,
    name: input.name ?? input.model,
    shortName: input.shortName,
  });
  if (!family) return null;

  const current = { ...readRecentModelByFamily() };
  current[family] = {
    instanceId: input.instanceId,
    model: input.model,
    pickedAt: input.pickedAt ?? Date.now(),
  };
  inMemoryRecency = current;

  const storage = readStorage();
  if (storage) {
    try {
      storage.setItem(RECENT_MODEL_BY_FAMILY_STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage quota/privacy failures; in-memory state still works.
    }
  }
  for (const listener of recencyListeners) {
    listener();
  }
  return family;
}

export function subscribeRecentModelByFamily(listener: () => void): () => void {
  recencyListeners.add(listener);
  return () => {
    recencyListeners.delete(listener);
  };
}

export function __resetRecentModelByFamilyForTests(): void {
  inMemoryRecency = null;
  const storage = readStorage();
  if (storage) {
    try {
      storage.removeItem(RECENT_MODEL_BY_FAMILY_STORAGE_KEY);
    } catch {
      // noop
    }
  }
}

/**
 * Resolves one `/<family>` slash shortcut per model family across ready providers.
 * Always prefers the user's most recently picked model in that family, falling back
 * to sticky provider selection, default flag, then highest version number.
 */
export function resolveModelFamilyShortcuts(input: {
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly stickyByProvider?: Partial<Record<ProviderInstanceId, ModelSelection>> | undefined;
  readonly recencyMap?: RecentModelByFamilyMap | undefined;
}): ModelFamilyShortcut[] {
  const recency = input.recencyMap ?? readRecentModelByFamily();
  type Candidate = {
    entry: ProviderInstanceEntry;
    option: ModelEsque;
    family: string;
    pickedAt: number;
    isSticky: boolean;
    isDefault: boolean;
    version: number;
  };

  const byFamily = new Map<string, Candidate>();
  for (const entry of input.instanceEntries) {
    if (!isProviderInstancePickerReady(entry)) continue;
    const stickyModel = input.stickyByProvider?.[entry.instanceId]?.model;
    const options = input.modelOptionsByInstance.get(entry.instanceId) ?? [];
    for (const option of options) {
      if (option.isLegacy || option.isUnavailable) continue;
      const family = extractModelFamilyAlias({
        slug: option.slug,
        name: option.name,
        shortName: option.shortName,
      });
      if (!family) continue;
      const recent = recency[family];
      const matchesRecent =
        recent !== undefined &&
        recent.instanceId === entry.instanceId &&
        recent.model === option.slug;
      const candidate: Candidate = {
        entry,
        option,
        family,
        pickedAt: matchesRecent ? recent.pickedAt : 0,
        isSticky: stickyModel === option.slug,
        isDefault: option.isDefault === true,
        version: parseVersionScore(`${option.name} ${option.slug}`),
      };
      const existing = byFamily.get(family);
      if (!existing || isBetterFamilyCandidate(candidate, existing)) {
        byFamily.set(family, candidate);
      }
    }
  }

  return Array.from(byFamily.values())
    .sort((left, right) => {
      if (left.pickedAt !== right.pickedAt) return right.pickedAt - left.pickedAt;
      if (left.isSticky !== right.isSticky) return left.isSticky ? -1 : 1;
      return left.family.localeCompare(right.family);
    })
    .map(({ entry, option, family, pickedAt }) => ({
      family,
      label: `/${family}`,
      instanceId: entry.instanceId,
      model: option.slug,
      modelDisplayName: getDisplayModelName(option),
      driverKind: entry.driverKind,
      providerDisplayName: entry.displayName,
      acpRegistryAgentId: entry.acpRegistryAgentId,
      acpRegistryIconUrl: entry.acpRegistryIconUrl,
      wasRecentlyPicked: pickedAt > 0,
    }));
}

function isBetterFamilyCandidate(
  next: {
    pickedAt: number;
    isSticky: boolean;
    isDefault: boolean;
    version: number;
  },
  current: {
    pickedAt: number;
    isSticky: boolean;
    isDefault: boolean;
    version: number;
  },
): boolean {
  if (next.pickedAt !== current.pickedAt) return next.pickedAt > current.pickedAt;
  if (next.isSticky !== current.isSticky) return next.isSticky;
  if (next.isDefault !== current.isDefault) return next.isDefault;
  return next.version > current.version;
}
