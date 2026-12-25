import { Link } from "@tanstack/react-router";
import { msg, useGT, useMessages, type Msg } from "gt-react";

import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { SETTINGS_NAV_LABELS, settingsParentPage } from "./settingsSearch";

const SETTINGS_LABEL = msg("Settings");

const SETTINGS_BREADCRUMB_LABELS: Readonly<Record<string, string | Msg>> = {
  ...SETTINGS_NAV_LABELS,
  "/settings/diagnostics": msg("Diagnostics"),
  "/settings/open-source-licenses": msg("Open source licenses"),
};

function settingsBreadcrumbLabel(pathname: string): string | Msg | null {
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  return SETTINGS_BREADCRUMB_LABELS[normalizedPathname] ?? null;
}

export function SettingsBreadcrumb({ pathname }: { pathname: string }) {
  const gt = useGT();
  const m = useMessages();
  const parent = settingsParentPage(pathname);
  const sectionLabel = settingsBreadcrumbLabel(pathname);

  return (
    <WorkspaceBreadcrumb ariaLabel={gt`Settings breadcrumb`}>
      {parent ? (
        <>
          <WorkspaceBreadcrumbItem>
            <Link to={parent} replace className="hover:text-foreground">
              {m(SETTINGS_NAV_LABELS[parent])}
            </Link>
          </WorkspaceBreadcrumbItem>
          <WorkspaceBreadcrumbSeparator />
        </>
      ) : null}
      <WorkspaceBreadcrumbItem current className="truncate">
        <span className="text-lg font-medium tracking-tight">
          {m(sectionLabel ?? SETTINGS_LABEL)}
        </span>
      </WorkspaceBreadcrumbItem>
    </WorkspaceBreadcrumb>
  );
}
