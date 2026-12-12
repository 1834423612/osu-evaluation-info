import assert from "node:assert/strict";
import { date, isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const failures = [];

async function checkTarget(field, description) {
  const result = await field.evaluate(async (element) => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    return {
      focused: document.activeElement === element,
      uncovered: [
        rect.top + 3,
        rect.top + rect.height / 2,
        rect.bottom - 3,
      ].every((y) => element.contains(document.elementFromPoint(x, y))),
    };
  });
  if (!result.focused || !result.uncovered)
    failures.push({ description, ...result });
}

async function tabTo(page, target) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((node) => node === document.activeElement))
      return;
    await page.keyboard.press("Tab");
  }
  throw Error("Unreachable keyboard target " + target);
}

async function review(width, height, scenario) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: width < 1000,
    isMobile: width < 1000,
    locale: "zh-CN",
    reducedMotion: "reduce",
  });
  try {
    await isolate(context, origin, scenario, "zh", new Set());
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(date));
    await page.goto(origin + "/" + scenario);
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    const check = async (field, description) => {
      await tabTo(page, field);
      await checkTarget(field, width + " " + description);
    };
    if (scenario === "saved") {
      await button("新建分组").click();
      const dialog = page.getByRole("dialog");
      const name = dialog.getByLabel("名称", { exact: true });
      await name.waitFor();
      await name.focus();
      await checkTarget(name, width + " collection name");
      await check(dialog.getByPlaceholder("例如：专业必修"), "collection tags");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await button("管理").click();
      await button("简略列表").waitFor();
      await page.locator("main button:visible:not(:disabled)").first().focus();
      await check(button("分享课程"), "share saved course");
      await check(button("修改收藏夹 · MATH 1151"), "edit course collections");
    } else {
      await button("MATH 1151").waitFor();
      await page.locator("main button:visible:not(:disabled)").first().focus();
      await check(button("MATH 1151"), "inspect planned course");
      await check(
        page.getByRole("combobox", { name: "设置手动状态 MATH 1151" }),
        "change course status",
      );
      await check(button("拖动 MATH 1151"), "move planned course");
    }
  } finally {
    await context.close();
  }
}
try {
  for (const [width, height] of [
    [667, 320],
    [844, 390],
    [390, 844],
    [1390, 900],
  ]) {
    await review(width, height, "saved");
    await review(width, height, "planning");
  }
  assert.deepEqual(
    failures,
    [],
    "Focused controls must remain visible beside sticky actions",
  );
  console.log(
    "Portrait, landscape and desktop keyboard navigation passed in saved collections and planning.",
  );
} finally {
  await browser.close();
}
