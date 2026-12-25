export const TEXT_BRIGHTNESS_STORAGE_KEY = "compose:text-brightness:v1";
export const MIN_TEXT_BRIGHTNESS = 40;
export const MAX_TEXT_BRIGHTNESS = 150;
export const DEFAULT_TEXT_BRIGHTNESS = 100;

export function clampTextBrightness(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TEXT_BRIGHTNESS;
  return Math.min(MAX_TEXT_BRIGHTNESS, Math.max(MIN_TEXT_BRIGHTNESS, Math.round(value)));
}

export function applyTextBrightness(root: HTMLElement, rawBrightness: number): void {
  const brightness = clampTextBrightness(rawBrightness);
  root.style.setProperty("--text-brightness-base", `${Math.min(brightness, 100)}%`);
  root.style.setProperty("--text-brightness-boost", `${Math.max(brightness - 100, 0)}%`);
}
