import { msg, T, useGT, useMessages } from "gt-react";
import { MoonIcon, SunIcon } from "lucide-react";

import type { MessageResolver } from "../i18n/messages";
import { useTheme } from "../hooks/useTheme";
import {
  ADDON_ICON_CLASS,
  ITEM_ICON_CLASS,
  type CommandPaletteSubmenuItem,
} from "./CommandPalette.logic";
import { stackedThreadToast, toastManager } from "./ui/toast";

export const APPEARANCE_OPTIONS = [
  { mode: "dark", label: msg("Dark"), icon: MoonIcon },
  { mode: "light", label: msg("Light"), icon: SunIcon },
] as const;

export function notifyThemeSaveFailure(m: MessageResolver): void {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title: m(msg("Couldn't save appearance setting")),
      description: m(msg("Try again.")),
    }),
  );
}

export function useCommandPaletteThemeItems() {
  const { appearanceMode, setAppearanceMode } = useTheme();
  const gt = useGT();
  const messages = useMessages();

  const changeAppearanceItem: CommandPaletteSubmenuItem = {
    kind: "submenu",
    value: "action:change-appearance",
    searchTerms: ["change appearance", "light", "dark", "mode", "toggle"],
    title: gt`Change appearance`,
    icon:
      appearanceMode === "light" ? (
        <SunIcon className={ITEM_ICON_CLASS} />
      ) : (
        <MoonIcon className={ITEM_ICON_CLASS} />
      ),
    addonIcon:
      appearanceMode === "light" ? (
        <SunIcon className={ADDON_ICON_CLASS} />
      ) : (
        <MoonIcon className={ADDON_ICON_CLASS} />
      ),
    shortcutCommand: "appearance.cycle",
    groups: [
      {
        value: "appearance",
        label: gt`Change appearance`,
        items: APPEARANCE_OPTIONS.map(({ mode, label, icon: Icon }) => ({
          kind: "action",
          value: `appearance:${mode}`,
          title: messages(label),
          searchTerms: [messages(label), label, "appearance", "mode"],
          icon: <Icon className={ITEM_ICON_CLASS} />,
          titleTrailingContent:
            appearanceMode === mode ? (
              <span className="text-xs text-muted-foreground/70">
                <T context="the theme or mode in use now">Current</T>
              </span>
            ) : undefined,
          run: async () => {
            if (!setAppearanceMode(mode)) notifyThemeSaveFailure(messages);
          },
        })),
      },
    ],
  };

  return { changeAppearanceItem };
}
