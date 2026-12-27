import * as Schema from "effect/Schema";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../../hooks/useLocalStorage";

const key = (thread: string) => `compose:learn:${thread}`;
export function useLearningMode(thread: string) {
  return useLocalStorage(key(thread), false, Schema.Boolean)[0];
}
export function setLearningMode(thread: string, active: boolean) {
  writeLocalStorageValue(key(thread), active, false, Schema.Boolean, { keepRejected: true });
}
export function readLearningMode(thread: string) {
  return readLocalStorageValue(key(thread), false, Schema.Boolean);
}
export function parseLearningCommand(prompt: string) {
  if (!/^\/learn(?:\s|$)/u.test(prompt)) return null;
  const topic = prompt.slice(6).trim();
  return topic === "off" ? { active: false, topic: "" } : { active: true, topic };
}
