import assert from "node:assert/strict";
import { runHistoryScreens } from "../history/session.browser.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
import { profile, evaluation } from "../ui-review/catalog-fixtures.mjs";

profile.distribution = { r5: 6, r4: 5, r3: 3, r2: 1, r1: 0 };
profile.tags = [
  { tagName: "Tough but fair", tagCount: 5 },
  { tagName: "Caring", tagCount: 4 },
  { tagName: "Lots of homework", tagCount: 3 },
];
evaluation.metrics.push({
  ...evaluation.primary,
  instrument: "SEI",
  score: 3.7,
});
evaluation.primary.trend.unshift({
  ...evaluation.primary.trend[0],
  term: "Autumn 2025",
  sortKey: 20253,
  score: 3.98,
});
await runHistoryScreens(
  "ratings",
  async ({ page, context, origin, capture, width, t }) => {
    await isolate(context, origin, "home", t("en", "zh"), new Set());
    const goto = (path) =>
      page.goto(origin + path, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
    await goto("/?q=MATH+1151&campus=col&term=1268&filters=1");
    const card = page.locator(".course-card").first();
    await card.locator("[data-period]").first().waitFor();
    const accent = (locator) =>
      locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    const swatches = (locator) =>
      locator.evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).backgroundColor),
      );
    assert.equal(
      new Set(await swatches(card.locator("[data-period] [data-rating-fill]")))
        .size,
      2,
    );
    await card.scrollIntoViewIfNeeded();
    await capture("search");
    await card.locator('[data-analytics-action="course_open"]').click();
    const meters = page
      .locator(".dw-teacher-scores")
      .first()
      .locator(".dw-score-meter i");
    await meters.nth(2).waitFor();
    const light = await swatches(meters);
    assert.equal(new Set(light).size, 3);
    await meters.first().scrollIntoViewIfNeeded();
    await capture("sections");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(
      ([fill]) =>
        getComputedStyle(document.querySelector(".dw-score-meter i"))
          .backgroundColor !== fill,
      light,
    );
    const dark = await swatches(meters);
    assert.equal(new Set(dark).size, 3);
    assert(dark.every((v, i) => v !== light[i]));
    await capture("sections-dark");
    await page.locator('[data-tab-value="ratings"]').first().click();
    const chart = page.locator("[data-trend-chart]");
    await chart.waitFor();
    const line = chart.locator("polyline").first();
    async function checkTooltip() {
      const ratios = await chart
        .locator("[data-trend-tooltip]")
        .evaluate((el) => {
          function luma(node) {
            const [r, g, b] = getComputedStyle(node)
              .fill.match(/\d+/g)
              .map((v) => Number(v) / 255)
              .map((v) =>
                v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
              );
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          }
          const bg = luma(el.querySelector("rect"));
          return [...el.querySelectorAll("text")].map((text) => {
            const fg = luma(text);
            return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
          });
        });
      assert.equal(ratios.length, 3);
      assert(
        ratios.every((r) => r >= 4.5),
        "Tooltip contrast: " + ratios.join(", "),
      );
    }
    const darkLine = await line.evaluate((el) => getComputedStyle(el).stroke);
    await chart.locator("[data-trend-point]").first().focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(
      await chart
        .locator("[data-trend-point]:focus")
        .getAttribute("data-trend-point"),
      "1",
    );
    await capture("trend-dark");
    await checkTooltip();
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(
      (old) =>
        getComputedStyle(document.querySelector("[data-trend-chart] polyline"))
          .stroke !== old,
      darkLine,
    );
    await capture("trend");
    await checkTooltip();
    await page
      .getByRole("tab", { name: t("RMP student reviews", "RMP 学生评论") })
      .first()
      .click();
    const scales = page
      .locator(".we-overview-rmp-scores")
      .first()
      .locator(".we-mini-scale > span");
    await scales.nth(1).waitFor();
    assert.notEqual(await accent(scales.first()), await accent(scales.nth(1)));
    await scales.first().scrollIntoViewIfNeeded();
    await capture("rmp");
    await goto("/rmp/123");
    const dist = page.locator("[data-rmp-distribution]");
    if (width < 600)
      await page
        .getByRole("button", { name: t(/Rating distribution/, /评分分布/) })
        .first()
        .click();
    await dist.waitFor();
    const bins = dist.locator("li [data-rating-fill]");
    assert.equal(new Set(await swatches(bins)).size, 5);
    assert.equal(
      await bins.last().evaluate((el) => el.getBoundingClientRect().width),
      0,
    );
    await dist.scrollIntoViewIfNeeded();
    await capture("faculty");
    if (width < 650)
      await page
        .getByRole("button", { name: t(/RMP tags/, /评价标签/) })
        .click();
    const tags = page.locator("[data-rmp-cloud] [data-cloud-word]");
    await tags.nth(2).waitFor();
    const tones = await tags.evaluateAll((words) =>
      words.map((word) => [word.dataset.tone, getComputedStyle(word).color]),
    );
    assert.deepEqual(
      new Set(tones.map(([tone]) => tone)),
      new Set(["mixed", "concern", "praise"]),
    );
    assert.equal(new Set(tones.map(([, color]) => color)).size, 3);
    await tags.first().scrollIntoViewIfNeeded();
    await capture("feedback");
    console.log({ light, dark, darkLine });
  },
);
