import { expect, it } from "vitest";
import { AGENT_AVATARS } from "@superhive/protocol";
import { readFileSync } from "node:fs";
import { light, dark } from "./palette";
import logos from "./provider-logos.json";

const tokens = readFileSync(new URL("../../web/src/styles/tokens.css", import.meta.url), "utf8");
const shared = {
  bg: "bg-main",
  sidebar: "bg-sidebar",
  elevated: "bg-elevated",
  primary: "button-primary-bg",
  inverse: "button-primary-text",
  question: "chat-question",
  questionLine: "chat-question-line",
  marker: "chat-marker",
  amber: "chat-amber",
  selected: "chat-selected",
  link: "chat-blue",
  danger: "chat-danger",
  green: "success",
} as const;

// 检测桌面主题变动，手机运行时不需要加载桌面的 CSS。
it.each([
  ["light", light],
  ["dark", dark],
] as const)("matches the %s desktop theme", (mode, palette) => {
  const selector = mode === "light" ? ":root" : ':root[data-theme="dark"]';
  const start = tokens.indexOf(selector + " {");
  expect(start).toBeGreaterThanOrEqual(0);
  const body = tokens.slice(start, tokens.indexOf("}", start));
  for (const key of Object.keys(shared) as (keyof typeof shared)[]) {
    expect(body).toContain("--" + shared[key] + ": " + palette[key] + ";");
  }
});

it("ships an offline icon for every desktop Agent avatar", () => {
  expect(Object.keys(logos).sort()).toEqual([...AGENT_AVATARS].sort());
  for (const svg of Object.values(logos)) {
    expect(svg).toMatch(/^<svg .*<\/svg>$/);
    expect(svg).not.toMatch(/<(?:image|script|foreignObject)\b|https?:\/\//i);
  }
});
