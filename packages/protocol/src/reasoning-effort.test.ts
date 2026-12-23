import { describe, expect, it } from "vitest";
import {
  RUNTIME_REASONING_EFFORTS,
  runtimeReasoningEfforts,
  sortReasoningEfforts,
  supportsReasoningEffort,
} from "./reasoning-effort.js";

describe("reasoning effort support", () => {
  it("supports agy with its ordered effort levels", () => {
    expect(supportsReasoningEffort("agy")).toBe(true);
    expect(runtimeReasoningEfforts("agy")).toEqual([
      "none",
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
    ]);
    expect(RUNTIME_REASONING_EFFORTS.agy).toEqual([
      "none",
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
    ]);
    expect(supportsReasoningEffort("gemini")).toBe(false);
    expect(runtimeReasoningEfforts("gemini")).toEqual([]);
  });

  it("sorts reasoning efforts from lowest to highest with unknown levels last", () => {
    expect(sortReasoningEfforts(["xhigh", "low", "high", "medium", "low"])).toEqual([
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
  });
});
