import { Link } from "@tanstack/react-router";
import { WorkspaceGlyph } from "./WorkspaceGlyph";
import { useGT } from "gt-react";
import { SearchIcon, XIcon } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { Button } from "../ui/button";
import { SidebarInput, SidebarMenuButton, useSidebarMobile } from "../ui/sidebar";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { textDirection } from "~/textDirection";

export interface SidebarThreadHeaderProps {
  searchOpen: boolean;
  onCloseSearch: () => void;
  projectScope: ReactNode;
  onNewThread: (event: ReactMouseEvent) => void;
  newThreadDisabled: boolean;
  newThreadShortcutLabel: string | null | undefined;
  newThreadInProjectShortcutLabel: string | null | undefined;
  showNewThreadInProjectHint: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearchFocus: () => void;
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  isSearching: boolean;
  searchResultCount: number;
  activeSearchResultIndex: number;
  onClearSearch: () => void;
}

export function SidebarThreadHeader({
  searchOpen,
  onCloseSearch,
  projectScope,
  onNewThread,
  newThreadDisabled,
  newThreadShortcutLabel,
  newThreadInProjectShortcutLabel,
  showNewThreadInProjectHint,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onSearchFocus,
  onSearchKeyDown,
  isSearching,
  searchResultCount,
  activeSearchResultIndex,
  onClearSearch,
}: SidebarThreadHeaderProps) {
  const gt = useGT();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const focusSearch = (input: HTMLInputElement | null) => {
    searchInputRef.current = input;
    input?.focus();
  };
  const resultsVisible = searchResultCount > 0;
  // Shrinking results can remove the active option; never leave aria-activedescendant pointing at it.
  const activeResultExists =
    activeSearchResultIndex >= 0 && activeSearchResultIndex < searchResultCount;
  const newThreadLabel = newThreadShortcutLabel
    ? gt`New thread (${{ shortcut: newThreadShortcutLabel }})`
    : gt`New thread`;

  if (searchOpen)
    return (
      <div className="flex items-center gap-1 rounded-lg border border-sidebar-border bg-sidebar-row-hover/50 pe-1 focus-within:border-ring">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-within:bg-sidebar-row-hover focus-within:text-sidebar-foreground">
          <SearchIcon className="size-4 shrink-0 text-(--sidebar-icon-color)" />
          <SidebarInput
            ref={focusSearch}
            nativeInput
            type="search"
            dir={textDirection(searchQuery) ?? "auto"}
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.currentTarget.value)}
            onFocus={onSearchFocus}
            onKeyDown={onSearchKeyDown}
            placeholder={gt({ context: "search field placeholder" })`Search`}
            aria-label={gt`Search threads`}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={resultsVisible}
            aria-controls={resultsVisible ? "sidebar-thread-search-results" : undefined}
            aria-activedescendant={
              activeResultExists
                ? `sidebar-thread-search-result-${activeSearchResultIndex}`
                : undefined
            }
            className="min-w-0 flex-1"
          />
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            aria-label={isSearching ? gt`Clear thread search` : gt`Close search`}
            onClick={() => {
              if (!isSearching) return onCloseSearch();
              onClearSearch();
              searchInputRef.current?.focus();
            }}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      </div>
    );
  return (
    <div className="isolate flex flex-col gap-0.5 pb-1 [-webkit-app-region:no-drag]">
      <SharedTooltipTrigger
        label={
          showNewThreadInProjectHint ? (
            <span className="flex flex-col gap-0.5">
              <span>{newThreadLabel}</span>
              <span className="text-muted-foreground">
                {newThreadInProjectShortcutLabel
                  ? gt`New thread in current project: Shift+click (${{ shortcut: newThreadInProjectShortcutLabel }})`
                  : gt`New thread in current project: Shift+click`}
              </span>
            </span>
          ) : (
            newThreadLabel
          )
        }
        render={
          <SidebarMenuButton
            aria-label={gt`New thread`}
            disabled={newThreadDisabled}
            onClick={onNewThread}
            variant="compose"
            size="compose"
          />
        }
      >
        <WorkspaceGlyph name="write" />
        <span>{gt`New thread`}</span>
        {newThreadShortcutLabel ? (
          <kbd aria-hidden className="ms-auto text-xs font-sans text-sidebar-muted-foreground">
            {newThreadShortcutLabel}
          </kbd>
        ) : null}
      </SharedTooltipTrigger>
      {projectScope}
      <Link
        to="/teams"
        onClick={() => {
          if (isMobile) setOpenMobile(false);
        }}
        className="flex h-9 min-w-0 items-center pointer-coarse:min-h-11 gap-2.5 rounded-lg px-2 text-sm text-sidebar-foreground outline-hidden ring-ring hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset"
        activeProps={{ className: "bg-sidebar-row-active" }}
      >
        <WorkspaceGlyph name="teams" className="size-4 text-(--sidebar-icon-color)" />
        {gt`Teams`}
      </Link>
    </div>
  );
}
