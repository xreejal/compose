import { describe, expect, it } from "vite-plus/test";
import { parseLearningCommand, readLearningMode, setLearningMode } from "./learningMode";

describe("learning mode", () => {
  it("accepts only a leading command token", () => {
    for (const text of [
      "mention /learn",
      '"/learn"',
      "`/learn`",
      "\x60\x60\x60\n/learn\n\x60\x60\x60",
      "/learning",
      "    /learn",
      "> /learn",
    ])
      expect(parseLearningCommand(text)).toBeNull();
    expect(parseLearningCommand("/learn")).toEqual({ active: true, topic: "" });
    expect(parseLearningCommand("/learn off ")).toEqual({ active: false, topic: "" });
    expect(parseLearningCommand("/learn off by one\nexamples")).toEqual({
      active: true,
      topic: "off by one\nexamples",
    });
  });
  it("keeps repeated activation local to one environment and thread", () => {
    const thread = "local:a";
    setLearningMode(thread, true);
    setLearningMode(thread, true);
    expect(readLearningMode(thread)).toBe(true);
    expect(readLearningMode("remote:a")).toBe(false);
    expect(readLearningMode("local:b")).toBe(false);
    setLearningMode(thread, false);
    expect(readLearningMode(thread)).toBe(false);
  });
});
