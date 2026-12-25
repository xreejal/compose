import { RefreshIcon } from "~/components/ui/refresh-icon";
import { T, useGT, Var } from "gt-react";
import { PlusIcon, SearchIcon } from "lucide-react";

import { openCommandPalette } from "../../commandPaletteBus";
import { Button } from "../ui/button";
import { PullRequestListGhost } from "./PullRequestGhosts";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";

const queryGraphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function shortQuery(query: string): string {
  if (query.length <= 48) return query;
  // Cut between grapheme clusters so a flag or joined emoji is never left half drawn.
  let shown = "";
  for (const { segment } of queryGraphemes.segment(query)) {
    if (shown.length + segment.length > 48) break;
    shown += segment;
  }
  return `${shown.trimEnd()}…`;
}

function ReviewMark() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 96 76"
      className="h-16 w-20 text-foreground/75"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="rotate(-12 46 40)" opacity=".45">
        <rect x="21" y="11" width="43" height="56" rx="5" fill="currentColor" fillOpacity=".09" />
      </g>
      <g transform="rotate(6 50 38)">
        <rect x="32" y="8" width="44" height="57" rx="5" className="fill-background" />
        <path d="M41 20h25M41 26h15" opacity=".5" />
        <path d="M46 39v12m15 0v-9q0-5-5-5h-4m3-3-3 3 3 3" />
        <circle cx="46" cy="36" r="3" />
        <circle cx="46" cy="54" r="3" />
        <circle cx="61" cy="54" r="3" />
      </g>
    </svg>
  );
}

export function PullRequestListEmptyState({
  query,
  filtered,
  searching,
  hasProjects,
  canLoadMore,
  loadingMore,
  refreshing,
  onClearQuery,
  onLoadMore,
  onRefresh,
}: {
  query: string;
  filtered: boolean;
  searching: boolean;
  hasProjects: boolean;
  canLoadMore: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  onClearQuery: () => void;
  onLoadMore: () => void;
  onRefresh: () => void;
}) {
  const gt = useGT();
  const shownQuery = shortQuery(query);
  if (!hasProjects) {
    return (
      <Empty size="hero">
        <ReviewMark />
        <EmptyHeader>
          <EmptyTitle>
            <T>No projects in this workspace</T>
          </EmptyTitle>
          <EmptyDescription>
            <T>Add a project, and the pull requests from its repository appear here.</T>
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" onClick={() => openCommandPalette({ open: "add-project" })}>
            <PlusIcon className="size-3.5" />
            <T>Add project</T>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  if (searching) {
    return (
      <PullRequestListGhost
        rows={5}
        caption={gt`Searching every host for “${{ query: shownQuery }}”`}
      />
    );
  }

  if (query.length > 0) {
    return (
      <Empty size="hero">
        <ReviewMark />
        <EmptyHeader>
          <EmptyTitle>
            <T>
              Nothing matches “<Var>{shownQuery}</Var>”
            </T>
          </EmptyTitle>
          <EmptyDescription>
            <T>
              The hosts were searched for it. Try fewer words, or search by number, author or
              branch.
            </T>
          </EmptyDescription>
        </EmptyHeader>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" variant="outline" onClick={onClearQuery}>
            <SearchIcon className="size-3.5" />
            <T>Clear search</T>
          </Button>
          <Button size="sm" variant="outline" disabled={refreshing} onClick={onRefresh}>
            <RefreshIcon size="sm" refreshing={refreshing} />
            {refreshing ? gt`Checking...` : gt`Check again`}
          </Button>
        </div>
      </Empty>
    );
  }

  return (
    <Empty size="hero">
      <ReviewMark />
      <EmptyHeader>
        <EmptyTitle>{filtered ? gt`Nothing under these filters` : gt`No pull requests`}</EmptyTitle>
        <EmptyDescription>
          {filtered
            ? gt`Widen the state, involvement or project filter to see more.`
            : gt`Pull requests from every project in this workspace appear here.`}
        </EmptyDescription>
      </EmptyHeader>
      <div className="flex flex-wrap justify-center gap-2">
        {canLoadMore ? (
          <Button size="sm" variant="outline" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore ? gt`Loading...` : gt`Load more pull requests`}
          </Button>
        ) : null}
        <Button size="sm" variant="outline" disabled={refreshing} onClick={onRefresh}>
          <RefreshIcon size="sm" refreshing={refreshing} />
          {refreshing ? gt`Checking...` : gt`Check again`}
        </Button>
      </div>
    </Empty>
  );
}
