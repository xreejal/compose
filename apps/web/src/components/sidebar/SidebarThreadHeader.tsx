import { useTeams } from "../team/teamStore";
import { selectSession } from "../team/teamSessions";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { WorkspaceGlyph } from "./WorkspaceGlyph";
import { useGT } from "gt-react";
import { ChevronRight, SearchIcon, XIcon } from "lucide-react";
import {
  useState,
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
  const navigate = useNavigate();
  const isTeamsRoute = useLocation({
    select: (location) => location.pathname === "/teams",
  });
  const [team, save, sessions] = useTeams();
  const [expanded, setExpanded] = useState(false);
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
      <div className="flex items-center gap-1">
        <SidebarMenuButton
          type="button"
          variant="compose"
          size="compose"
          isActive={isTeamsRoute}
          className="min-w-0 flex-1"
          onClick={() => {
            if (isMobile) setOpenMobile(false);
            void navigate({ to: "/teams" });
          }}
        >
          <WorkspaceGlyph name="teams" className="size-4 text-(--sidebar-icon-color)" />
          <span>{gt`Teams`}</span>
        </SidebarMenuButton>
        {sessions.length > 0 && (
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={gt`Team sessions`}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronRight className={expanded ? "rotate-90" : ""} />
          </Button>
        )}
      </div>
      {expanded && sessions.length > 0 && (
        <div className="ml-4 max-h-44 overflow-y-auto border-l border-border/60 pl-2">
          {sessions.map((session) => {
            const isSelectedSession =
              isTeamsRoute &&
              team.selectedProjectKey === session.key &&
              team.projects.some((p) => p.key === session.key && p.threadKey === session.threadKey);
            return (
              <button
                key={session.threadKey}
                type="button"
                onClick={() => {
                  save((current) => selectSession(current, session.key, session.threadKey));
                  if (isMobile) setOpenMobile(false);
                  void navigate({ to: "/teams" });
                }}
                className={
                  isSelectedSession
                    ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-sidebar-row-active px-2 py-1.5 text-left text-sm text-sidebar-foreground outline-hidden ring-ring hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset"
                    : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-sidebar-muted-foreground outline-hidden ring-ring hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset"
                }
              >
                <span className="truncate">{session.title}</span>
                <time className="ml-auto shrink-0 text-xs" dateTime={session.createdAt}>
                  {new Date(session.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </time>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
