import {
  type EnvironmentId,
  MODEL_PICKER_JUMP_KEYBINDING_COMMANDS,
  type ProviderInstanceId,
  type ResolvedKeybindingsConfig,
  type RuntimeMode,
} from "@compose/contracts";
import { rankModelPickerSearch } from "@compose/client-runtime/model-search";
import { useAtomValue } from "@effect/atom-react";
import { msg, T, useGT, useMessages } from "gt-react";
import { CheckIcon, ChevronDownIcon, PlusIcon, SearchIcon, StarIcon } from "lucide-react";
import { memo, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  useEnvironmentModelPreferences,
  useToggleEnvironmentModelFavorite,
} from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { shortcutLabelForCommand } from "../../keybindings";
import { registerModelPickerContent } from "../../modelPickerVisibility";
import { providerModelKey, sortProviderModelItems } from "../../modelOrdering";
import {
  isProviderInstancePickerReady,
  isProviderInstancePickerVisible,
  type ProviderInstanceEntry,
  resolveProviderInstanceInitials,
  shouldShowInstanceBadge,
} from "../../providerInstances";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { ChatGptSharingControl } from "./ChatGptSharingControl";
import { type RuntimeModeOption } from "./ComposerFooterControls";
import {
  ComposerEffortColumn,
  PermissionsMenu,
  SpeedControl,
  UltracodeControl,
} from "./ComposerModelEffort";
import { resolveModelPickerSelectedModel } from "./ModelPickerContent";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { getDisplayModelName, type ModelEsque } from "./providerIconUtils";
import { getTraitsSectionVisibility, type TraitsSelectionInput } from "./TraitsPicker";

type OpenSlot = "provider" | "model" | "effort" | null;

export interface InlineModelStripConfig {
  readonly traits: TraitsSelectionInput | null;
  readonly runtimeMode: RuntimeMode;
  readonly runtimeModeOptions: ReadonlyArray<RuntimeModeOption>;
  readonly onRuntimeModeChange: (mode: RuntimeMode) => void;
}

const MINI_POPUP_CLASS =
  "flex flex-col overflow-hidden rounded-xl border border-border/80 bg-popover text-popover-foreground shadow-lg";

const STRIP_SLOT_CLASS =
  "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs text-foreground/90 outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:bg-foreground/[0.09] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap";

const STRIP_SLOT_OPEN_CLASS = "border-foreground/14 bg-foreground/[0.08] text-foreground";

const ROW_CLASS =
  "flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs text-foreground outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.09] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Concept D: Quiet Inline Strip for switching provider, model, reasoning depth,
 * response speed, and runtime permissions in a compact bar styled for Compose's
 * warm parchment-on-obsidian aesthetic.
 */
export const InlineModelStrip = memo(function InlineModelStrip(props: {
  environmentId: EnvironmentId | null;
  activeInstanceId: ProviderInstanceId;
  model: string;
  modelLabel: string;
  lockedProvider: ProviderInstanceEntry["driverKind"] | null;
  lockedContinuationGroupKey: string | null;
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  keybindings?: ResolvedKeybindingsConfig | undefined;
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  disabled?: boolean | undefined;
  searchInputRef?: RefObject<HTMLInputElement | null> | undefined;
  getModelDisabledReason?:
    | ((instanceId: ProviderInstanceId, model: string) => string | null)
    | undefined;
  onInstanceModelChange: (instanceId: ProviderInstanceId, model: string) => void;
  onOpenProviderSetup?: ((instanceId: ProviderInstanceId) => void) | undefined;
  onAddProvider?: (() => void) | undefined;
  onRequestClose: () => void;
  strip: InlineModelStripConfig;
}) {
  const gt = useGT();
  const messages = useMessages();
  const view = useOwnerWindow();
  const stripRootRef = useRef<HTMLDivElement>(null);
  const localSearchRef = useRef<HTMLInputElement>(null);
  const searchInputRef = props.searchInputRef ?? localSearchRef;
  const providerSlotRef = useRef<HTMLButtonElement>(null);
  const modelSlotRef = useRef<HTMLButtonElement>(null);
  const effortSlotRef = useRef<HTMLButtonElement>(null);

  const [openSlot, setOpenSlot] = useState<OpenSlot>("model");
  const [query, setQuery] = useState("");
  const [showLegacy, setShowLegacy] = useState(false);

  const primaryKeybindings = useAtomValue(primaryServerKeybindingsAtom);
  const keybindings = props.keybindings ?? primaryKeybindings;
  const { favorites } = useEnvironmentModelPreferences(props.environmentId);
  const toggleFavorite = useToggleEnvironmentModelFavorite(props.environmentId);

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- publishes this picker's mount to global keydown handlers
  useLayoutEffect(() => registerModelPickerContent(view.document), [view]);

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- focuses the search field when the model mini-popover opens
  useEffect(() => {
    if (openSlot === "model") {
      const id = view.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => view.cancelAnimationFrame(id);
    }
    return undefined;
  }, [openSlot, searchInputRef, view]);

  const activeEntry =
    props.instanceEntries.find((entry) => entry.instanceId === props.activeInstanceId) ?? null;

  const favoritesSet = new Set(favorites.map((fav) => providerModelKey(fav.provider, fav.model)));

  const visibleEntries = props.instanceEntries.filter((entry) => {
    if (entry.instanceId !== props.activeInstanceId && !isProviderInstancePickerVisible(entry)) {
      return false;
    }
    if (props.lockedProvider !== null && entry.driverKind !== props.lockedProvider) {
      return entry.instanceId === props.activeInstanceId;
    }
    if (
      props.lockedContinuationGroupKey &&
      entry.continuationGroupKey &&
      entry.continuationGroupKey !== props.lockedContinuationGroupKey
    ) {
      return entry.instanceId === props.activeInstanceId;
    }
    return true;
  });

  const activeOptions = props.modelOptionsByInstance.get(props.activeInstanceId) ?? [];
  const selectedOption = resolveModelPickerSelectedModel({
    driverKind: activeEntry?.driverKind,
    model: props.model,
    options: activeOptions,
  });

  const modelItems = activeOptions
    .filter((option) => !option.isUnavailable || option.slug === props.model)
    .map((option) => ({
      ...option,
      instanceId: props.activeInstanceId,
      driverKind: activeEntry?.driverKind ?? ("codex" as ProviderInstanceEntry["driverKind"]),
      instanceDisplayName: activeEntry?.displayName ?? props.activeInstanceId,
    }));
  const sortedModels = sortProviderModelItems(modelItems, {
    favoriteModelKeys: favoritesSet,
    groupFavorites: true,
  });
  const trimmedQuery = query.trim();
  const rankedModels = trimmedQuery
    ? rankModelPickerSearch(sortedModels, trimmedQuery, (option) => ({
        name: option.name,
        slug: option.slug,
        ...(option.shortName ? { shortName: option.shortName } : {}),
        ...(option.subProvider ? { subProvider: option.subProvider } : {}),
        driverKind: option.driverKind,
        providerDisplayName: option.instanceDisplayName,
      }))
    : sortedModels;

  const currentModels: typeof rankedModels = [];
  const legacyModels: typeof rankedModels = [];
  for (const option of rankedModels) {
    const isFav = favoritesSet.has(providerModelKey(props.activeInstanceId, option.slug));
    if (option.isLegacy && !isFav && option.slug !== props.model && !trimmedQuery) {
      legacyModels.push(option);
    } else {
      currentModels.push(option);
    }
  }

  const displayedModels = showLegacy ? [...currentModels, ...legacyModels] : currentModels;

  const traitsVisibility = props.strip.traits
    ? getTraitsSectionVisibility({ ...props.strip.traits, resolve: messages })
    : null;
  const hasEffortSlot = Boolean(traitsVisibility?.hasAnyControls);

  const effortLabel = (() => {
    if (!props.strip.traits || !traitsVisibility?.primarySelectDescriptor) return null;
    const desc = traitsVisibility.primarySelectDescriptor;
    const selectedId =
      props.strip.traits.modelOptions?.find((opt) => opt.id === desc.id)?.value ??
      desc.currentValue;
    const option = desc.options?.find((opt) => opt.id === selectedId);
    return option?.label ?? null;
  })();

  const showInstanceBadge =
    activeEntry !== null && shouldShowInstanceBadge(activeEntry, props.instanceEntries);
  const instanceBadgeText =
    activeEntry !== null && showInstanceBadge
      ? resolveProviderInstanceInitials(activeEntry, props.instanceEntries)
      : undefined;

  const handleToggleSlot = (slot: Exclude<OpenSlot, null>) => {
    setOpenSlot((current) => (current === slot ? null : slot));
  };

  const handleSelectProvider = (entry: ProviderInstanceEntry) => {
    const isReady = isProviderInstancePickerReady(entry);
    if (!isReady) {
      if (props.onOpenProviderSetup) {
        props.onRequestClose();
        props.onOpenProviderSetup(entry.instanceId);
      }
      return;
    }
    if (entry.instanceId === props.activeInstanceId) {
      setOpenSlot("model");
      return;
    }
    const nextOptions = props.modelOptionsByInstance.get(entry.instanceId) ?? [];
    const fallback =
      nextOptions.find((option) => option.isDefault && !option.isUnavailable && !option.isLegacy) ??
      nextOptions.find((option) => !option.isUnavailable && !option.isLegacy) ??
      nextOptions[0];
    if (fallback) {
      props.onInstanceModelChange(entry.instanceId, fallback.slug);
    }
    setQuery("");
    setShowLegacy(false);
    setOpenSlot("model");
  };

  const handleSelectModel = (slug: string) => {
    if (props.disabled) return;
    const reason = props.getModelDisabledReason?.(props.activeInstanceId, slug);
    if (reason) return;
    props.onInstanceModelChange(props.activeInstanceId, slug);
    setOpenSlot(null);
    setQuery("");
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape" && openSlot !== null) {
      event.preventDefault();
      event.stopPropagation();
      const targetRef =
        openSlot === "provider"
          ? providerSlotRef
          : openSlot === "model"
            ? modelSlotRef
            : effortSlotRef;
      setOpenSlot(null);
      targetRef.current?.focus();
    }
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && displayedModels.length > 0) {
      event.preventDefault();
      const first = displayedModels[0];
      if (first) handleSelectModel(first.slug);
    }
  };

  const popupAlign =
    openSlot === "provider" ? "items-start" : openSlot === "effort" ? "items-end" : "items-start";

  return (
    <div
      ref={stripRootRef}
      data-model-picker-content
      className={cn("flex flex-col gap-2", popupAlign)}
      onKeyDown={handleKeyDown}
    >
      {openSlot === "provider" ? (
        <div
          role="listbox"
          aria-label={gt`Choose provider`}
          className={cn(MINI_POPUP_CLASS, "min-w-56 max-w-72 p-1.5")}
        >
          <div className="px-2 pt-1 pb-1.5 font-medium text-3xs text-muted-foreground uppercase tracking-wider">
            <T>Providers</T>
          </div>
          {visibleEntries.map((entry) => {
            const isSelected = entry.instanceId === props.activeInstanceId;
            const isReady = isProviderInstancePickerReady(entry);
            const badgeText = shouldShowInstanceBadge(entry, props.instanceEntries)
              ? resolveProviderInstanceInitials(entry, props.instanceEntries)
              : undefined;
            return (
              <button
                key={entry.instanceId}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={cn(
                  ROW_CLASS,
                  isSelected && "bg-foreground/[0.08] text-foreground",
                  !isReady && "opacity-60",
                )}
                onClick={() => handleSelectProvider(entry)}
              >
                <ProviderInstanceIcon
                  driverKind={entry.driverKind}
                  displayName={entry.displayName}
                  accentColor={entry.accentColor}
                  acpRegistryAgentId={entry.acpRegistryAgentId}
                  acpRegistryIconUrl={entry.acpRegistryIconUrl}
                  showBadge={shouldShowInstanceBadge(entry, props.instanceEntries)}
                  badgeText={badgeText}
                  className="size-4 shrink-0"
                  iconClassName="size-4"
                />
                <span className="min-w-0 flex-1 truncate">{entry.displayName}</span>
                {!isReady ? (
                  <span className="text-2xs text-muted-foreground">
                    <T>Set up</T>
                  </span>
                ) : isSelected ? (
                  <CheckIcon aria-hidden="true" className="size-3.5 text-foreground/85" />
                ) : null}
              </button>
            );
          })}
          {props.onAddProvider ? (
            <button
              type="button"
              className={cn(
                ROW_CLASS,
                "mt-1 border-t border-border/60 rounded-t-none pt-1 text-muted-foreground hover:text-foreground",
              )}
              onClick={() => {
                props.onRequestClose();
                props.onAddProvider?.();
              }}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              <span>
                <T>Add provider…</T>
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {openSlot === "model" ? (
        <div
          aria-label={gt`Choose model`}
          className={cn(MINI_POPUP_CLASS, "w-[min(22rem,calc(100vw-2rem))]")}
        >
          <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
            <SearchIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={gt`Search models...`}
              aria-label={gt`Search models`}
              className="min-w-0 flex-1 bg-transparent font-sans text-foreground text-xs outline-none placeholder:text-muted-foreground/70"
            />
          </div>
          <div
            role="listbox"
            aria-label={gt`Models`}
            className="flex max-h-64 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5"
          >
            {displayedModels.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-muted-foreground text-xs">
                <T>No matching models.</T>
              </div>
            ) : (
              displayedModels.map((option, index) => {
                const isSelected = (selectedOption?.slug ?? props.model) === option.slug;
                const favoriteKey = providerModelKey(props.activeInstanceId, option.slug);
                const isFav = favoritesSet.has(favoriteKey);
                const disabledReason = props.getModelDisabledReason?.(
                  props.activeInstanceId,
                  option.slug,
                );
                const jumpCommand =
                  index < MODEL_PICKER_JUMP_KEYBINDING_COMMANDS.length
                    ? MODEL_PICKER_JUMP_KEYBINDING_COMMANDS[index]
                    : undefined;
                const jumpLabel = jumpCommand
                  ? shortcutLabelForCommand(keybindings, jumpCommand)
                  : null;
                return (
                  <div
                    key={option.slug}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={disabledReason !== null && disabledReason !== undefined}
                    className={cn(
                      ROW_CLASS,
                      "group",
                      isSelected && "bg-foreground/[0.08] text-foreground",
                      disabledReason && "cursor-not-allowed opacity-50",
                    )}
                    onClick={() => handleSelectModel(option.slug)}
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {getDisplayModelName(option)}
                    </span>
                    {isSelected ? (
                      <CheckIcon
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-foreground/85"
                      />
                    ) : null}
                    <button
                      type="button"
                      aria-label={
                        isFav
                          ? messages(msg`Unpin ${{ model: getDisplayModelName(option) }}`)
                          : messages(msg`Pin ${{ model: getDisplayModelName(option) }}`)
                      }
                      className={cn(
                        "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground",
                        isFav
                          ? "opacity-100 text-foreground/90"
                          : "opacity-0 group-hover:opacity-100",
                      )}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleFavorite(props.activeInstanceId, option.slug);
                      }}
                    >
                      <StarIcon
                        aria-hidden="true"
                        className="size-3"
                        fill={isFav ? "currentColor" : "none"}
                      />
                    </button>
                    {jumpLabel ? (
                      <span className="shrink-0 font-mono text-3xs text-muted-foreground/70">
                        {jumpLabel}
                      </span>
                    ) : null}
                  </div>
                );
              })
            )}
            {legacyModels.length > 0 && !query.trim() ? (
              <button
                type="button"
                className={cn(ROW_CLASS, "mt-0.5 text-muted-foreground hover:text-foreground")}
                onClick={() => setShowLegacy((current) => !current)}
              >
                <span>{showLegacy ? <T>Show fewer</T> : <T>Show more</T>}</span>
                <span className="ms-auto text-2xs opacity-70">{legacyModels.length}</span>
              </button>
            ) : null}
          </div>
          <ChatGptSharingControl provider={activeEntry?.snapshot ?? null} />
        </div>
      ) : null}

      {openSlot === "effort" && hasEffortSlot ? (
        <div
          data-model-picker-effort
          className={cn(MINI_POPUP_CLASS, "flex max-h-72 w-56 flex-col")}
        >
          <ComposerEffortColumn traits={props.strip.traits} />
        </div>
      ) : null}

      {/* Sleek horizontal Inline Strip (Concept D) */}
      <div className="flex flex-wrap items-center gap-0.5 self-end rounded-xl border border-border/80 bg-popover p-1 shadow-lg">
        <button
          ref={providerSlotRef}
          type="button"
          aria-expanded={openSlot === "provider"}
          className={cn(STRIP_SLOT_CLASS, openSlot === "provider" && STRIP_SLOT_OPEN_CLASS)}
          onClick={() => handleToggleSlot("provider")}
        >
          {activeEntry ? (
            <ProviderInstanceIcon
              driverKind={activeEntry.driverKind}
              displayName={activeEntry.displayName}
              accentColor={activeEntry.accentColor}
              acpRegistryAgentId={activeEntry.acpRegistryAgentId}
              acpRegistryIconUrl={activeEntry.acpRegistryIconUrl}
              showBadge={showInstanceBadge}
              badgeText={instanceBadgeText}
              className="size-3.5 shrink-0"
              iconClassName="size-3.5"
            />
          ) : null}
          <span>{activeEntry?.displayName ?? gt`Provider`}</span>
          <ChevronDownIcon aria-hidden="true" className="size-3 text-muted-foreground" />
        </button>

        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border/60" />

        <button
          ref={modelSlotRef}
          type="button"
          aria-expanded={openSlot === "model"}
          className={cn(STRIP_SLOT_CLASS, openSlot === "model" && STRIP_SLOT_OPEN_CLASS)}
          onClick={() => handleToggleSlot("model")}
        >
          <span className="max-w-44 truncate font-medium">{props.modelLabel}</span>
          <ChevronDownIcon aria-hidden="true" className="size-3 text-muted-foreground" />
        </button>

        {hasEffortSlot ? (
          <>
            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border/60" />
            <button
              ref={effortSlotRef}
              type="button"
              aria-expanded={openSlot === "effort"}
              className={cn(STRIP_SLOT_CLASS, openSlot === "effort" && STRIP_SLOT_OPEN_CLASS)}
              onClick={() => handleToggleSlot("effort")}
            >
              <span className="text-muted-foreground">
                <T>Depth</T>
              </span>
              {effortLabel ? <span className="font-medium">{effortLabel}</span> : null}
              <ChevronDownIcon aria-hidden="true" className="size-3 text-muted-foreground" />
            </button>
          </>
        ) : null}

        {props.strip.traits ? (
          <>
            <SpeedControl traits={props.strip.traits} />
            <UltracodeControl traits={props.strip.traits} />
          </>
        ) : null}

        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border/60" />

        <PermissionsMenu
          runtimeMode={props.strip.runtimeMode}
          options={props.strip.runtimeModeOptions}
          onChange={props.strip.onRuntimeModeChange}
        />
      </div>
    </div>
  );
});
