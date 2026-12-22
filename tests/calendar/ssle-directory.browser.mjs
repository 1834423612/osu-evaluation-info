import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  adaptSSLECourses,
  buildSSLEWindows,
  getSSLECatalogTermCode,
  getSSLECourseNotice,
} from "../../src/lib/calendar/ssle-lifecycle.ts";
import { newYorkTime } from "../../src/lib/calendar/dates.ts";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.SSLE_OUTPUT ?? join(tmpdir(), "ssle-directory");
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
await mkdir(output, { recursive: true });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("course-atlas:locale:v1", "zh");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
  });
  const json = async (path) => {
    const res = await page.request.get(origin + path);
    assert.equal(res.status(), 200, path);
    return res.json();
  };
  const [head] = await json("/api/ssle/roster");
  assert(head, "Publish a roster before running the live directory check.");
  const snapshot = "/api/ssle/roster?snapshot=" + encodeURIComponent(head.id);
  const [rows, catalog, calendar] = await Promise.all([
    json(snapshot),
    json(snapshot + "&view=catalog"),
    json("/api/calendar/academic?scope=ssle"),
  ]);
  assert(catalog.length && rows.length && calendar.days.length);
  const courseKey = (row) =>
    JSON.stringify([row.campus, row.subject, row.catalogNumber]);
  const courses = new Set(rows.map(courseKey)).size;
  const classes = new Set(
    rows.map((row) =>
      JSON.stringify([courseKey(row), row.component, row.classNumber]),
    ),
  ).size;
  await page.goto(origin + "/ssle?term=" + encodeURIComponent(head.term), {
    waitUntil: "domcontentloaded",
  });
  const workspace = page.locator("[data-ssle-workspace]");
  await workspace.locator("[data-ssle-row]").first().waitFor();
  const catalogTitles = new Set(catalog.map((c) => c.title));
  await page.waitForFunction(
    (titles) =>
      [...document.querySelectorAll("[data-ssle-row] th [data-tooltip]")].some(
        (el) => titles.includes(el.textContent),
      ),
    [...catalogTitles],
  );
  const summary = await workspace
    .locator("#ssle-roster-heading + p")
    .innerText();
  for (const count of [rows.length, classes, courses])
    assert(summary.includes(count.toLocaleString("en-US")), summary);
  // Minimal Linux browser installations may lack a CJK system font. Load the site's
  // own Noto face under its existing CSS family without modifying layout styles.
  await page.evaluate(async () => {
    const face = await new FontFace(
      "Noto Sans SC",
      "url(/fonts/noto-sans-sc-regular.woff2)",
    ).load();
    document.fonts.add(face);
    await document.fonts.ready;
  });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow at " + width,
    );
    if (width < 1024) {
      const splitDeadlines = await workspace
        .locator("[data-ssle-row] td:first-of-type")
        .evaluateAll((cells) => {
          const split = [];
          for (const cell of cells) {
            const walker = document.createTreeWalker(
              cell,
              NodeFilter.SHOW_TEXT,
            );
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const match = /\d{1,2}\/\d{1,2}\s*截止/.exec(node.textContent);
              if (!match) continue;
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              if (
                new Set(
                  [...range.getClientRects()].map((rect) =>
                    Math.round(rect.top),
                  ),
                ).size > 1
              )
                split.push(match[0]);
            }
          }
          return split;
        });
      assert.deepEqual(
        splitDeadlines,
        [],
        "the closing date and label stay together at " + width,
      );
    }
    await page.screenshot({ path: join(output, "roster-" + width + ".png") });
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.screenshot({ path: join(output, "system-dark-1024.png") });
  await workspace.getByRole("button", { name: "展开月历" }).click();
  const month = workspace.locator("[data-ssle-calendar]");
  await month.waitFor();
  const sessions = month.getByRole("combobox");
  if (await sessions.count()) {
    await sessions.click();
    await page.getByRole("option").nth(1).click();
  }
  await page.screenshot({ path: join(output, "calendar.png") });
  const entry = month.locator('[role="group"] button[tabindex="0"]');
  assert.equal(await entry.count(), 1);
  await entry.focus();
  const initial = await entry.getAttribute("aria-label");
  await page.keyboard.press("ArrowRight");
  assert.notEqual(await entry.getAttribute("aria-label"), initial);
  assert(await entry.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("ArrowLeft");
  assert.equal(await entry.getAttribute("aria-label"), initial);
  await page.keyboard.press("PageDown");
  assert.notEqual(await entry.getAttribute("aria-label"), initial);
  assert(await entry.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("PageUp");
  await month.getByRole("button", { name: "下个月", exact: true }).click();
  await month.getByRole("button", { name: "上个月", exact: true }).click();
  await workspace.getByRole("button", { name: "收起月历" }).click();
  const filter = workspace.getByRole("button", { name: /^筛选/ });
  await filter.click();
  await workspace.getByLabel("筛选 SSLE 状态").click();
  await page.locator('[data-choice-value="open"]').click();
  await filter.click();
  assert.equal(await filter.getAttribute("aria-expanded"), "false");
  assert.match(await filter.innerText(), /1/);
  await workspace.getByRole("button", { name: "清除筛选" }).click();
  await workspace.getByLabel("每页班次数").click();
  await page.locator('[data-choice-value="25"]').click();
  if (classes > 25)
    await workspace.getByLabel("下一页", { exact: true }).click();
  const field = workspace.getByLabel("搜索参与名单");
  await field.fill(rows[0].classNumber);
  const row = workspace.locator("[data-ssle-row]").first();
  const disclosure = row.getByRole("button");
  await row.getByRole("rowheader").click();
  assert.equal(await disclosure.getAttribute("aria-expanded"), "true");
  await disclosure.focus();
  await disclosure.press("Enter");
  assert.equal(await disclosure.getAttribute("aria-expanded"), "false");
  const event = page.waitForEvent("download");
  await workspace.getByRole("button", { name: "导出日程" }).click();
  assert.match((await event).suggestedFilename(), /^SSLE-\d{4}\.ics$/);
  if (process.env.SSLE_PREVIEW_CHECK === "1") {
    const dev = page.locator("[data-debug-tools]");
    const toggle = dev.getByRole("button", { name: "DEV", exact: true });
    if ((await toggle.getAttribute("aria-expanded")) !== "true")
      await toggle.click();
    const panel = dev.locator("[data-ssle-preview]");
    const previewDate = async (value) => {
      const group = panel.getByRole("group", { name: "自选日期（美东中午）" });
      for (const [i, part] of value.split("-").entries()) {
        const field = group.getByRole("combobox", {
          name: ["年", "月", "日"][i],
          exact: true,
        });
        if ((await field.innerText()).trim() === part) continue;
        await field.click();
        await dev.getByRole("option", { name: part, exact: true }).click();
      }
      await page.waitForFunction(
        (stamp) =>
          JSON.parse(sessionStorage.getItem("ssle:dev-preview"))?.stamp ===
          stamp,
        Date.parse(newYorkTime(value, 720)),
      );
    };
    await panel.locator("summary").click();
    await panel.getByLabel("预览阶段").click();
    await page
      .getByRole("option", { name: "评价已更新（模拟一门课程）" })
      .click();
    await page
      .locator('[data-ssle-global-banner][data-phase="updated"]')
      .waitFor();
    const windows = buildSSLEWindows(calendar.days).filter(
      (w) => w.term === head.term,
    );
    const full =
      windows.find((w) => /full.*term/i.test(w.session)) ?? windows[0];
    const date = new Date(Date.parse(full.opens.date) + 86400000)
      .toISOString()
      .slice(0, 10);
    await previewDate(date);
    await page
      .locator('[data-ssle-global-banner][data-phase="open"]')
      .waitFor();
    const banner = page.locator("[data-ssle-global-banner]");
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await banner.evaluate((el) => {
        const font = (node) => parseFloat(getComputedStyle(node).fontSize);
        const timer = el.querySelector("[data-ssle-countdown]");
        const action = el.querySelector("a");
        return {
          header: font(document.querySelector(".brand-school")),
          title: font(el.querySelector("p")),
          date: font(el.querySelector("p + p")),
          digits: font(timer.querySelector("strong:last-of-type")),
          action: font(action),
          clear:
            timer.getBoundingClientRect().right <=
              action.getBoundingClientRect().left ||
            timer.getBoundingClientRect().top >=
              action.getBoundingClientRect().bottom,
        };
      });
      assert(
        metrics.date >= metrics.header &&
          metrics.action >= metrics.header &&
          metrics.digits > metrics.title &&
          metrics.clear,
        JSON.stringify(metrics),
      );
      await banner.screenshot({
        path: join(output, `mobile-banner-${width}.png`),
      });
    }
    const termCode = getSSLECatalogTermCode(head.term);
    const cycle = { termCode, windows, reportsAt: null };
    const now = new Date(newYorkTime(date, 720));
    const courses = adaptSSLECourses({
      roster: {
        ...head,
        rows: rows.map((row) => ({ ...row, accurateAsOf: head.accurateAsOf })),
      },
      catalog,
      days: calendar.days,
      calendarFreshness: "current",
      rosterFreshness: "current",
    });
    const course = courses.find(
      (c) =>
        getSSLECourseNotice(c, { cycle, calendarFreshness: "current" }, now)
          .phase === "open",
    );
    assert(course, "a catalog-matched course must be open on the preview date");
    await page.goto(
      origin +
        "/?" +
        new URLSearchParams({
          term: termCode,
          campus: course.campusCode.toLowerCase(),
          q: course.subject + " " + course.catalogNumber,
        }),
      { waitUntil: "domcontentloaded" },
    );
    await page
      .locator("[data-ssle-ribbon]")
      .filter({ hasText: "SSLE OPEN" })
      .first()
      .waitFor();
    if ((await toggle.getAttribute("aria-expanded")) !== "true")
      await toggle.click();
    if (!(await panel.evaluate((el) => el.open)))
      await panel.locator("summary").click();
    const second = windows.find((w) => /7.week session 2/i.test(w.session));
    if (
      second &&
      full.opens.date < date &&
      date < second.opens.date &&
      second.opens.date < full.closes.date
    ) {
      const banner = page.locator("[data-ssle-global-banner]");
      assert.match(await banner.innerText(), /全学期 SSLE 已开放/);
      for (const width of [320, 390, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        const timer = banner.locator("[data-ssle-countdown]");
        assert.match(await timer.innerText(), /7 周时段 2 开放倒计时/);
        if (second.opens.time)
          assert.match(await timer.getAttribute("aria-label"), /7 周时段 2/);
        assert.doesNotMatch(
          await banner.locator("p + p").innerText(),
          /7 周时段 2/,
        );
        assert(await banner.evaluate((el) => el.scrollWidth <= el.clientWidth));
      }
      await previewDate(second.opens.date);
      await banner
        .getByText("全部参与课程 SSLE 已开放", { exact: true })
        .waitFor();
      assert.doesNotMatch(await banner.innerText(), /7 周时段 2|全学期/);
    }
    await panel.getByLabel("预览阶段").click();
    await page
      .getByRole("option", { name: "报告即将发布", exact: true })
      .click();
    const flag = page
      .locator('.course-card > [data-ribbon-shape="flag"]')
      .first();
    await flag.waitFor();
    assert.match(await flag.innerText(), /· .* SSLE 报告发布/);
    await toggle.click();
    for (const width of [320, 390, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const bounds = await flag.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
      assert(
        await flag.evaluate((el) => {
          const box = el.getBoundingClientRect(),
            card = el.parentElement;
          const edge = card.getBoundingClientRect();
          return (
            Math.abs(edge.right - box.right) <= 2 &&
            Math.abs(edge.top - box.top) <= 2 &&
            [
              ...card.querySelectorAll(
                ".course-code, .course-eyeline button, h2",
              ),
            ].every((item) => {
              const rect = item.getBoundingClientRect();
              return (
                rect.bottom <= box.top ||
                rect.top >= box.bottom ||
                rect.right <= box.left ||
                rect.left >= box.right
              );
            })
          );
        }),
        "Report flag must meet the upper-right corner and clear the identity and actions",
      );
      await flag
        .locator("xpath=ancestor::*[contains(@class,'course-card')][1]")
        .screenshot({ path: join(output, `report-card-${width}.png`) });
    }
    await toggle.click();
    if (!(await panel.evaluate((el) => el.open)))
      await panel.locator("summary").click();
    await panel.getByRole("button", { name: "恢复真实时间" }).click();
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("ssle:dev-preview")),
      null,
    );
  }
  console.log(
    JSON.stringify({
      term: head.term,
      accurateAsOf: head.accurateAsOf,
      rows: rows.length,
      classes,
      courses,
      matchedCatalog: catalog.length,
      calendarEvents: calendar.days.length,
      output,
    }),
  );
} finally {
  await browser.close();
}
