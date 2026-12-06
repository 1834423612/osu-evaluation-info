import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = new URL(process.env.BASE_URL ?? "http://localhost:3000").origin;
const output = process.env.WORKSPACE_SCREENSHOT_DIR;
assert(
  output,
  "Set WORKSPACE_SCREENSHOT_DIR to an output directory outside the checkout.",
);
await mkdir(output, { recursive: true });

const courseId = "1272-BUSOBA-2320-MNS";
const search = new URLSearchParams({
  q: "BUSOBA 2320",
  term: "1272",
  campus: "mns",
});
const catalog = await fetch(origin + "/api/catalog/search?" + search);
assert(catalog.ok, "Real catalog search failed: " + catalog.status);
const course = (await catalog.json()).courses.find(
  (row) => row.id === courseId,
);
const section = course?.sections.find((row) => row.classNumber === "3823");
assert(
  section?.meetings.length >= 2,
  "Expected the Mansfield class with two scheduled meetings.",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const results = [];

async function position(dialog, target) {
  await target.evaluate((el) => {
    const panel = el.closest("[data-scroll-panel]");
    const tabsHeight = panel
      .querySelector(".detail-tabs-row")
      .getBoundingClientRect().height;
    panel.scrollTop +=
      el.getBoundingClientRect().top -
      panel.getBoundingClientRect().top -
      tabsHeight -
      12;
  });
  await dialog.page().evaluate(() => document.fonts.ready);
}
try {
  for (const width of [320, 390, 768, 1024]) {
    const height = width < 768 ? 844 : 960;
    const context = await browser.newContext({
      viewport: { width, height },
      locale: "zh-CN",
      reducedMotion: "reduce",
    });
    try {
      await context.addInitScript(() => {
        localStorage.setItem("course-atlas:locale:v1", "zh");
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      });
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const params = new URLSearchParams(search);
      params.set("course", course.id);
      params.set("detailTab", "sections");
      await page.goto(origin + "/?" + params, {
        waitUntil: "domcontentloaded",
      });
      const dialog = page.getByRole("dialog").first();
      const nav = dialog.getByRole("tablist", {
        name: "课程详情",
        exact: true,
      });
      const row = dialog.locator('[data-class-number="3823"]');
      const checks = [
        [
          "sections",
          "开课班次",
          async () => {
            await row.waitFor();
            await row.getByText("SEI", { exact: true }).first().waitFor();
            await dialog.getByText("已刷新 1/1", { exact: true }).waitFor();
            const fragments = await row
              .locator(".dw-small-score > :is(span:first-child,strong,small)")
              .evaluateAll((nodes) =>
                nodes.map((node) => {
                  const range = document.createRange();
                  range.selectNodeContents(node);
                  return range.getClientRects().length;
                }),
              );
            assert(
              fragments.length >= 9 && fragments.every((count) => count === 1),
              "A score or source name wraps within a word",
            );
            const meetings = row.locator("[data-section-meeting]");
            assert.equal(await meetings.count(), section.meetings.length);
            for (const [index, meeting] of section.meetings.entries())
              assert(
                (await meetings.nth(index).innerText()).includes(
                  meeting.location,
                ),
              );
            return row;
          },
        ],
        [
          "ratings",
          "教学评价与趋势",
          async () => {
            const summary = dialog.getByText("整门课程汇总 · 全部教师", {
              exact: true,
            });
            await summary.waitFor();
            await dialog
              .getByText("教学评分", { exact: true })
              .first()
              .waitFor();
            return dialog.getByRole("tablist", {
              name: "评价来源",
              exact: true,
            });
          },
        ],
        [
          "syllabus",
          "教学大纲",
          async () => {
            const card = dialog
              .locator('[data-syllabus-card][data-selected="true"]')
              .first();
            await card.waitFor();
            assert.equal(
              await card.locator("[data-section-meeting]").count(),
              section.meetings.length,
            );
            const highlights = dialog.getByRole("region", { name: "大纲速览" });
            await highlights
              .getByRole("tab", { name: "课程安排" })
              .first()
              .click();
            await dialog
              .getByRole("button", { name: /下载 PDF/i })
              .first()
              .waitFor();
            return highlights;
          },
        ],
      ];
      for (const [tab, label, verify] of checks) {
        const trigger = nav.getByRole("tab", { name: label, exact: true });
        if ((await trigger.getAttribute("aria-selected")) !== "true")
          await trigger.click();
        const target = await verify();
        await dialog.locator(".dw-title").click();
        await position(dialog, target);
        const sizes = await dialog.evaluate((el) =>
          [el, el.querySelector("[data-scroll-panel]")].map((node) => ({
            width: node.clientWidth,
            scrollWidth: node.scrollWidth,
          })),
        );
        assert(
          sizes.every((box) => box.scrollWidth <= box.width + 1),
          JSON.stringify({ width, tab, sizes }),
        );
        assert.equal(new URL(page.url()).searchParams.get("detailTab"), tab);
        const file = width + "-" + tab + ".png";
        await page.screenshot({
          path: join(output, file),
          animations: "disabled",
        });
        results.push({
          width,
          height,
          tab,
          file,
          course: course.id,
          classNumber: section.classNumber,
          meetings: section.meetings.map((m) => m.location),
          sizes,
        });
      }
      if (width === 390) {
        const query = new URLSearchParams({
          q: "CSE 2231",
          campus: "col",
          term: "1268",
          course: "1268-CSE-2231-COL",
          detailTab: "syllabus",
          focusSection: "5177",
        });
        await page.goto(origin + "/?" + query, {
          waitUntil: "domcontentloaded",
        });
        const choices = dialog.getByRole("radiogroup", {
          name: "选择班次大纲",
        });
        const selected = choices.locator('[data-syllabus-card="15pv5qx16"]');
        await selected.getByRole("radio").waitFor();
        const size = await choices.evaluate((el) => ({
          height: el.clientHeight,
          contentHeight: el.scrollHeight,
          rows: el.childElementCount,
        }));
        assert(
          size.rows > 4 &&
            size.contentHeight > size.height &&
            size.height <= height / 2,
          JSON.stringify(size),
        );
        const panel = dialog.locator("[data-scroll-panel]");
        const outerTop = await panel.evaluate((el) => el.scrollTop);
        await choices.evaluate((el) => {
          el.scrollTop = 100;
        });
        assert((await choices.evaluate((el) => el.scrollTop)) >= 99);
        assert.equal(await panel.evaluate((el) => el.scrollTop), outerTop);
        if (!(await selected.getByRole("radio").isChecked()))
          await selected.locator(".dw-syllabus-radio").click();
        const highlights = dialog.getByRole("region", { name: "大纲速览" });
        await highlights.getByRole("tab", { name: "课程安排" }).first().click();
        const week = highlights.getByText("第 2、3 周", { exact: true });
        await week.waitFor();
        assert(
          (await week.locator("..").innerText()).includes(
            "Kernel implementations",
          ),
        );
        await dialog.locator(".dw-title").click();
        await position(dialog, highlights);
        await page.screenshot({
          path: join(output, "390-cse2231-week-list.png"),
        });
        await writeFile(
          join(output, "long-syllabus.json"),
          JSON.stringify(
            {
              course: "1268-CSE-2231-COL",
              section: "5177",
              week: await week.innerText(),
              ...size,
            },
            null,
            2,
          ),
        );
      }
      await dialog
        .getByRole("button", { name: "关闭课程详情", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      assert(!new URL(page.url()).searchParams.has("course"));
      assert.deepEqual(errors, []);
      console.log(width + "px: verified all three tabs and close route");
    } finally {
      await context.close();
    }
  }
  await writeFile(
    join(output, "manifest.json"),
    JSON.stringify(
      { origin, capturedAt: new Date().toISOString(), screenshots: results },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
