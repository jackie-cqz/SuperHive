// 用空库沙箱和真实的 Chrome 检查长草稿的点击区域，jsdom 不做命中测试。
// pnpm preview:sandbox -- node scripts/attention-layout.smoke.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findChrome, initialStorage, launchChrome } from "./screenshot.mjs";

const url = new URL("/", process.env.SANDBOX_URL);
const health = await fetch(new URL("/health", url)).then((response) => response.json());
assert.equal(health.sandbox, true, "请通过 preview:sandbox 运行");
const fixture = readFileSync(new URL("./fixtures/attention-alerts.js", import.meta.url), "utf8");

// 在浏览器里等编辑器和常驻提醒都出来，展开 40 行草稿。
async function expandDraft(rich, shown) {
  const editor = rich ? ".rich-composer .tiptap" : ".composer textarea";
  const deadline = Date.now() + 15000;
  while (
    !document.querySelector(editor) ||
    document.querySelectorAll(".attention-toast.decide").length !== shown ||
    document.getElementById("boot-splash")
  ) {
    if (Date.now() > deadline) throw Error("等待输入框或任务提醒超时");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await document.fonts.ready;
  document.querySelector(".composer-expand").click();
}

async function checkLayout() {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const editor = document.querySelector(".composer-input");
  const { right, top } = editor.getBoundingClientRect();
  const dock = document.querySelector(".corner-dock").getBoundingClientRect();
  if (dock.bottom > top) throw Error(`悬浮提醒盖住了输入区 ${dock.bottom - top}px`);
  const panel = editor.closest(".chat-panel").getBoundingClientRect();
  for (const selector of [".composer-expand", ".composer-send"]) {
    const button = document.querySelector(selector);
    const box = button.getBoundingClientRect();
    if (
      box.bottom > panel.bottom + 1 ||
      !button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    )
      throw Error(`${selector} 被长草稿挤出了对话区`);
  }
  const field = editor.querySelector("textarea, .rich-composer");
  if (field.scrollHeight > field.clientHeight + 1 && getComputedStyle(field).overflowY === "hidden")
    throw Error("长草稿无法在输入框内滚动");
  const points = [
    [right - 120, top + 12],
    [right - 40, top + 36],
  ];
  if (innerWidth === 1280 && innerHeight === 720) points.push([1082, 191]);
  for (const [x, y] of points) {
    if (!editor.contains(document.elementFromPoint(x, y)))
      throw Error(`点击 (${x}, ${y}) 未命中编辑区`);
  }

  const context = document.createElement("canvas").getContext("2d");
  // 紧凑布局里「等你决定」不能把成员名挤没。即使长名省略，也要看得见首字。
  for (const name of document.querySelectorAll(".attention-toast.decide bdi")) {
    context.font = getComputedStyle(name).font;
    const first = Array.from(name.textContent)[0];
    if (name.getBoundingClientRect().width < context.measureText(first + "…").width)
      throw Error(`提醒里看不清成员名 ${name.textContent}`);
  }

  // 几条提醒来自同一个 Agent。横滑到每张卡片时，要能从「# 房间 · 详情」里认出房间。
  for (const body of document.querySelectorAll(
    ".attention-toast-list .attention-toast-text > span",
  )) {
    const room = body.textContent.split(" · ")[0];
    context.font = getComputedStyle(body).font;
    if (body.getBoundingClientRect().width < context.measureText(room + "…").width)
      throw Error(`提醒里看不全房间名 ${room}`);
  }

  // 不能靠藏起提醒通过检查，跳转和关闭都得点得到。
  for (const selector of [
    ".attention-toast-open",
    ".attention-toast-close",
    ".attention-toasts-bar button",
  ]) {
    const button = document.querySelector(selector);
    const box = button.getBoundingClientRect();
    if (!button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)))
      throw Error(`${selector} 不可点击`);
  }
}

const { cdp, close } = await launchChrome(findChrome());
try {
  await cdp.send("Page.enable");
  for (const mode of ["decide", "overflow"]) {
    url.searchParams.set("alerts", mode);
    const shown = mode === "decide" ? 2 : 3;
    for (const rich of [false, true]) {
      const settings = {
        ...initialStorage({ user: "rd", room: "general", theme: "light" }),
        "superhive.attention-delivery": "page",
        "superhive.members-collapsed": "true",
        "superhive.rich-composer": String(rich),
        "superhive.draft.rd.general": "正在编辑的长草稿，点击右侧仍应落在输入区。\n".repeat(40),
      };
      const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `for (const [key, value] of Object.entries(${JSON.stringify(settings)})) localStorage.setItem(key, value);\n${fixture}`,
      });
      await cdp.send("Page.navigate", { url: url.href });
      await cdp.evaluate(`(${expandDraft})(${rich}, ${shown})`);
      await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
      for (const [width, height] of [
        [1280, 720],
        [960, 640],
        [844, 390],
        [390, 844],
        [720, 375],
        [320, 568],
        [320, 480],
        [320, 420],
        [1280, 550],
      ]) {
        console.log(`${mode} ${rich ? "富文本" : "纯文本"} ${width}×${height}`);
        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await cdp.evaluate(`(${checkLayout})()`);
      }
      await cdp.send("Page.navigate", { url: "about:blank" });
    }
  }
} finally {
  await close();
}
