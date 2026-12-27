import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { T, useGT } from "gt-react";
import { memo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";

import { useAtomValue } from "@effect/atom-react";
import { useClientSettings, useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { shortcutLabelForCommand } from "../../keybindings";
import {
  navigateHistory,
  useCanNavigateHistory,
  type HistoryDirection,
} from "../../navigationHistory";
import { hasMcpFailuresAtom } from "../../state/presentation";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { cn, isMacPlatform } from "../../lib/utils";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import {
  resolveEnvironmentIdentificationPillLabel,
  resolveSidebarStageBackdropVariant,
  SidebarStageBackdrop,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebarMobile,
} from "../ui/sidebar";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { WorkspaceGlyph } from "./WorkspaceGlyph";
import { isSidebarUtilityPage, useNavigateToMainApp } from "./mainAppLocation";
import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";
import { SidebarHostPressureWarning } from "./SidebarHostPressureWarning";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";
import { SidebarUpdateArchitectureWarning, SidebarUpdatePill } from "./SidebarUpdatePill";
import { observeResize } from "~/lib/observeResize";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
  searchOpen,
  onSearch,
}: {
  isElectron: boolean;
  searchOpen: boolean;
  onSearch: () => void;
}) {
  const stageLabel = useEnvironmentStageLabel();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const gt = useGT();
  const backdropVariant = resolveSidebarStageBackdropVariant(
    stageLabel,
    environmentIdentificationMode,
  );
  const pillLabel =
    environmentIdentificationMode === "pill"
      ? resolveEnvironmentIdentificationPillLabel(stageLabel)
      : null;

  return (
    <div
      data-tauri-drag-region="deep"
      className={cn(
        "relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 pr-1.5",
        isElectron && "drag-region",
      )}
    >
      {backdropVariant ? <SidebarStageBackdrop variant={backdropVariant} /> : null}
      <div className="relative top-[calc(var(--workspace-controls-top)-env(safe-area-inset-top))] z-10 ml-[calc(var(--workspace-controls-left)-env(safe-area-inset-left))] flex shrink-0 items-center md:hidden">
        <SidebarTrigger
          variant={backdropVariant ? "media-navigation" : "ghost"}
          className="relative top-auto translate-y-0"
          aria-label={gt`Toggle main sidebar`}
        />
      </div>
      <div className="relative z-10 flex h-8 min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 overflow-hidden py-0.5">
        <div className="flex shrink-0 items-center gap-1">
          <SidebarBrand onBackdrop={backdropVariant !== null} />
          {isElectron ? (
            <div className="hidden items-center md:flex">
              <HistoryNavigationButton direction="back" onBackdrop={backdropVariant !== null} />
              <HistoryNavigationButton direction="forward" onBackdrop={backdropVariant !== null} />
            </div>
          ) : null}
        </div>
        {pillLabel ? (
          <div className="ml-1 flex h-7 items-center">
            <Badge data-environment-identification="pill" size="sm" variant="secondary">
              {pillLabel}
            </Badge>
          </div>
        ) : null}
      </div>
      <Button
        variant="ghost-muted"
        size="icon-sm"
        className="relative z-10 shrink-0 [-webkit-app-region:no-drag]"
        aria-expanded={searchOpen}
        aria-label={searchOpen ? gt`Close thread search` : gt`Search threads`}
        onClick={onSearch}
      >
        {searchOpen ? <XIcon className="size-4" /> : <SearchIcon className="size-4" />}
      </Button>
    </div>
  );
});

export function SidebarBrandWidthProbe({
  isElectron,
  onWidthChange,
}: {
  isElectron: boolean;
  onWidthChange: (width: number) => void;
}) {
  const observeWidth = (probe: HTMLDivElement) => {
    return observeResize(probe, ([entry]) => {
      if (entry) onWidthChange(entry.borderBoxSize[0]?.inlineSize ?? probe.offsetWidth);
    });
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none invisible fixed top-0 left-0 flex w-max border-r border-transparent pr-1.5"
      ref={observeWidth}
    >
      <div className="ml-[calc(var(--workspace-titlebar-content-left)-0.5rem)] flex gap-1">
        <SidebarBrandMark onBackdrop={false} />
        <div className="w-8" />
        {isElectron ? <div className="w-12" /> : null}
      </div>
    </div>
  );
}

function HistoryNavigationButton({
  direction,
  onBackdrop,
}: {
  direction: HistoryDirection;
  onBackdrop: boolean;
}) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const enabled = useCanNavigateHistory(direction);
  const gt = useGT();
  const label = direction === "back" ? gt`Go back` : gt`Go forward`;
  const shortcutLabel = shortcutLabelForCommand(
    keybindings,
    direction === "back" ? "navigation.back" : "navigation.forward",
  );
  const Icon = direction === "back" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          aria-label={label}
          className={cn(
            "[-webkit-app-region:no-drag]",
            onBackdrop && "relative top-auto translate-y-0",
          )}
          disabled={!enabled}
          onClick={() => navigateHistory(direction)}
          size="icon-xs"
          variant={onBackdrop ? "media-navigation" : "ghost"}
        />
      }
      label={
        <>
          {label}
          {shortcutLabel ? ` (${shortcutLabel})` : ""}
        </>
      }
      side="bottom"
    >
      <Icon className="size-3.5" />
    </SharedTooltipTrigger>
  );
}

function SidebarBrand({ onBackdrop }: { onBackdrop: boolean }) {
  const gt = useGT();
  return (
    <Link
      aria-label={gt`compose home`}
      className={cn(
        "relative z-10 ml-[calc(var(--workspace-titlebar-content-left)-0.5rem)] hidden h-7 w-fit min-w-0 shrink-0 items-center overflow-hidden rounded-md outline-hidden ring-ring focus-visible:ring-2 focus-visible:ring-inset md:flex",
        onBackdrop ? "text-white" : "text-foreground",
      )}
      to="/"
    >
      <SidebarBrandMark onBackdrop={onBackdrop} />
    </Link>
  );
}

function SidebarBrandMark({ onBackdrop }: { onBackdrop: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center font-sans text-xl leading-none tracking-tight",
        onBackdrop ? "text-white" : "text-foreground",
      )}
    >
      {"compose"}
    </span>
  );
}

function SidebarUtilityItem({
  icon,
  label,
  onClick,
  detail,
}: {
  icon: ReactNode;
  label: string;
  detail?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-start text-sm hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:min-h-11 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
      onClick={onClick}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {detail != null ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
    </button>
  );
}

interface FooterProps {
  isElectron: boolean;
  environmentLabel: string | undefined;
  settledCount: number;
  onShowSettled: () => void;
}

export const SidebarChromeFooter = memo(function SidebarChromeFooter({
  isElectron,
  environmentLabel,
  settledCount,
  onShowSettled,
}: FooterProps) {
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const accountRow = useRef<HTMLDivElement>(null);
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const isOnUtilityPage = useLocation({
    select: (location) => isSidebarUtilityPage(location.pathname),
  });
  const hasMcpFailures = useAtomValue(hasMcpFailuresAtom);
  const showReviews = usePullRequestsSupported();
  const showIssues = useIssuesSupported();
  const advancedSettingsEnabled = useClientSettings((settings) => settings.advancedSettingsEnabled);
  const [hiddenEntries] = useHiddenNavigationEntries();
  const reviewsVisible = showReviews && !hiddenEntries.includes("pullRequests");
  const issuesVisible = showIssues && advancedSettingsEnabled && !hiddenEntries.includes("issues");
  const closeForNavigation = () => {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
  };
  // A local Mac's default device name includes its owner. Custom and remote names stay intact.
  const owner =
    isElectron && isMacPlatform(navigator.platform)
      ? environmentLabel?.match(/^(.+?)['’]s (?:Mac|iMac)/u)?.[1]
      : undefined;
  const name = owner ?? environmentLabel ?? gt`Account`;
  const avatar = (
    <span
      aria-hidden
      className="grid size-7 shrink-0 place-items-center rounded-full border border-current/25 bg-current/5 text-sm italic"
    >
      {Array.from(name)[0]?.toLocaleUpperCase()}
    </span>
  );
  return (
    <SidebarFooter className="@container">
      <SidebarUpdateArchitectureWarning />
      <SidebarMenu className="flex-row items-center empty:hidden">
        <SidebarThreadUndoNotice />
        <SidebarUpdatePill />
        <SidebarHostPressureWarning />
      </SidebarMenu>
      {isOnUtilityPage ? (
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => {
                closeForNavigation();
                void navigateToMainApp();
              }}
            >
              <ArrowLeftIcon />
              <span>
                <T>Back</T>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      ) : null}
      <div
        ref={accountRow}
        className="flex items-center gap-1 border-t border-sidebar-border pt-2 [-webkit-app-region:no-drag]"
      >
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            aria-label={gt`Account menu`}
            render={
              <SidebarMenuButton
                variant="compose"
                size="compose"
                className="min-w-0 flex-1"
                isActive={open}
              />
            }
          >
            {avatar}
            <span className="flex-1 truncate text-start">{owner?.split(" ")[0] ?? name}</span>
            {hasMcpFailures ? (
              <span aria-hidden className="size-2 rounded-full bg-warning" />
            ) : null}
            <ChevronUpIcon
              className={cn(
                "size-3.5 shrink-0 text-sidebar-muted-foreground",
                open && "rotate-180",
              )}
            />
          </PopoverTrigger>
          <PopoverPopup
            keepMounted
            side="top"
            align="start"
            sideOffset={8}
            padding="none"
            anchor={accountRow}
            aria-label={gt`Account menu`}
          >
            <div className="max-h-(--available-height) w-[clamp(13rem,var(--anchor-width),20rem)] overflow-y-auto p-1.5">
              <div className="mb-1 flex items-center gap-2.5 border-b border-border px-2 pt-1.5 pb-3">
                {avatar}
                <div className="min-w-0 flex-1 text-sm">
                  <div className="truncate">{name}</div>
                  {owner ? (
                    <div className="truncate text-xs text-muted-foreground">{environmentLabel}</div>
                  ) : null}
                </div>
                <Button
                  variant="ghost-muted"
                  size="icon-xs"
                  aria-label={gt`Close account menu`}
                  onClick={() => setOpen(false)}
                >
                  <XIcon className="size-3.5" />
                </Button>
              </div>
              <SidebarUtilityItem
                icon={<WorkspaceGlyph name="settings" />}
                label={gt`Settings`}
                detail={
                  hasMcpFailures ? (
                    <span className="block size-2 rounded-full bg-warning" />
                  ) : isElectron ? (
                    isMacPlatform(navigator.platform) ? (
                      "⌘,"
                    ) : (
                      "Ctrl+,"
                    )
                  ) : null
                }
                onClick={() => {
                  closeForNavigation();
                  void navigate({ to: "/settings" });
                }}
              />
              <SidebarUtilityItem
                icon={<WorkspaceGlyph name="teams" />}
                label={gt`Teams`}
                onClick={() => {
                  closeForNavigation();
                  void navigate({ to: "/teams" });
                }}
              />
              <SidebarUtilityItem
                icon={<WorkspaceGlyph name="archive" />}
                label={gt`Settled threads`}
                detail={settledCount}
                onClick={() => {
                  setOpen(false);
                  onShowSettled();
                }}
              />
              {reviewsVisible || issuesVisible ? (
                <div className="mt-1 border-t border-border pt-1">
                  {reviewsVisible ? (
                    <SidebarUtilityItem
                      icon={<WorkspaceGlyph name="review" />}
                      label={gt`Pull requests`}
                      onClick={() => {
                        closeForNavigation();
                        void navigate({
                          to: "/pull-requests",
                          search: readPullRequestListPreferences(),
                        });
                      }}
                    />
                  ) : null}
                  {issuesVisible ? (
                    <SidebarUtilityItem
                      icon={<WorkspaceGlyph name="issues" />}
                      label={gt({ context: "sidebar link to the list of issues" })`Issues`}
                      onClick={() => {
                        closeForNavigation();
                        void navigate({ to: "/issues", search: readIssueListPreferences() });
                      }}
                    />
                  ) : null}
                </div>
              ) : null}
              <div className="mt-1 border-t border-border pt-1 empty:hidden">
                <SidebarProviderUpdatePill onNavigate={closeForNavigation} />
              </div>
            </div>
          </PopoverPopup>
        </Popover>
        {!hiddenEntries.includes("usage") ? (
          <SharedTooltipTrigger
            label={gt`Usage`}
            render={
              <Button
                aria-label={gt`Usage`}
                size="icon-sm"
                variant="ghost-muted"
                onClick={() => {
                  closeForNavigation();
                  void navigate({ to: "/usage" });
                }}
              />
            }
          >
            <WorkspaceGlyph name="usage" className="size-4.5" />
          </SharedTooltipTrigger>
        ) : null}
      </div>
    </SidebarFooter>
  );
});
