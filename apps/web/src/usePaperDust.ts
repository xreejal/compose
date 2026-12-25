import * as Schema from "effect/Schema";
import { useLocalStorage } from "./hooks/useLocalStorage";

const preferences = Schema.Struct({
  enabled: Schema.Boolean,
  interactive: Schema.Boolean,
  density: Schema.Number,
  visibility: Schema.Number,
});

export const defaultDust = { enabled: true, interactive: true, density: 25, visibility: 15 };

export function usePaperDust() {
  return useLocalStorage("compose:paper-dust:v1", defaultDust, preferences);
}
