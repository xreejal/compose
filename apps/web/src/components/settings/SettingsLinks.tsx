import { Link } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { SettingsBreadcrumb } from "./SettingsBreadcrumb";
import { cn } from "../../lib/utils";
import { useClientSettings } from "../../hooks/useSettings";
import { settingsNavGroups, SETTINGS_NAV_LABELS } from "./settingsSearch";
import { useHasMcpGatewayEnvironment } from "./useAvailableSettingsSearchItems";
import { useSettingsSectionPrefetch } from "./useSettingsSectionPrefetch";

export function SettingsLinks({ pathname }: { pathname: string }) {
  const m = useMessages();
  const gt = useGT();
  const preload = useSettingsSectionPrefetch();
  const advancedSettingsEnabled = useClientSettings((settings) => settings.advancedSettingsEnabled);
  const group = settingsNavGroups(useHasMcpGatewayEnvironment(), advancedSettingsEnabled).find(
    ({ page, paths }) => page === pathname || paths.some((path) => path === pathname),
  );
  if (!group) return <SettingsBreadcrumb pathname={pathname} />;
  const { page } = group;
  const tabs = [page, ...group.paths];
  return (
    <nav aria-label={gt`Related settings`} className="flex min-w-0 flex-wrap items-center gap-x-4">
      {tabs.map((to) => {
        const isActive = pathname === to;
        return (
          <Link
            key={to}
            to={to}
            replace
            aria-current={isActive ? "page" : undefined}
            onFocus={() => preload(to)}
            onPointerEnter={() => preload(to)}
            className={cn(
              "-mb-px flex min-h-10 items-center border-b-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              isActive
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:border-foreground/30 hover:text-foreground",
            )}
          >
            {m(SETTINGS_NAV_LABELS[to])}
          </Link>
        );
      })}
    </nav>
  );
}
