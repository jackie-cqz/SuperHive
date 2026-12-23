// @vitest-environment jsdom

import { expect, it } from "vitest";
import { composerMaxHeight, resizeComposer } from "./composer-size";

it("会话导航压缩可用高度时，没到展开上限的草稿也能滚动", () => {
  const textarea = document.createElement("textarea");
  const content = composerMaxHeight(true) - 20;
  let available = content - 30;
  Object.defineProperties(textarea, {
    scrollHeight: { value: content },
    clientHeight: { get: () => available },
  });

  resizeComposer(textarea, true);
  expect(textarea.style.overflowY).toBe("auto");

  available = content;
  resizeComposer(textarea, true);
  expect(textarea.style.overflowY).toBe("hidden");
});
