import type { PullRequestChangeBreakdown } from "@compose/contracts";
import { summarizeChangedFiles } from "@compose/shared/changedFileKind";
import type { ProviderFileStats } from "@compose/source-control-core/server/PullRequestProvider";

export function toChangeBreakdown(stats: ProviderFileStats): PullRequestChangeBreakdown {
  if (stats.truncated) return null;
  return summarizeChangedFiles(stats.files);
}
