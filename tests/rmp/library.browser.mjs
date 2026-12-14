import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const base = process.env.RMP_TEST_BASE_URL ?? "http://localhost:3000";
const seeded = process.env.RMP_TEST_SEED === "1";
const output = process.env.RMP_TEST_OUTPUT ?? "/tmp/osu-rmp-library-qa";
await mkdir(output, { recursive: true });
let active;
try {
  for (const locale of ["en", "zh"])
    for (const width of [320, 390, 768, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        isMobile: width < 700,
        hasTouch: width < 700,
        reducedMotion: "reduce",
      });
      await context.addInitScript((locale) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      }, locale);
      const page = await context.newPage();
      active = page;
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(
        base + `/rmp?campus=${seeded ? "COL" : "MNS"}&identity=unverified`,
        {
          waitUntil: "domcontentloaded",
        },
      );
      const cards = page.locator("[data-rmp-profile]");
      await cards.first().waitFor();
      assert((await cards.count()) > 0);
      assert(
        !(await page.locator("[data-rmp-library-view]").innerText()).includes(
          "-1%",
        ),
      );
      assert(
        (await cards.first().innerText()).includes(
          locale === "zh" ? "RMP 档案未关联" : "RMP profile unlinked",
        ),
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      const query = page.getByRole("search").locator('input[name="q"]');
      const clearSearch = page.getByRole("button", {
        name: locale === "zh" ? "清除搜索内容" : "Clear search",
        exact: true,
      });
      assert(await clearSearch.isHidden());
      await query.fill("test");
      await clearSearch.click();
      assert.equal(await query.inputValue(), "");
      assert(await query.evaluate((node) => document.activeElement === node));
      await query.fill("test");
      await query.press("Escape");
      assert.equal(await query.inputValue(), "");
      assert(await clearSearch.isHidden());
      const views = page.locator("[data-rmp-library-view]");
      assert.equal(await views.getAttribute("data-rmp-library-view"), "list");
      const grid = page.getByRole("radio", {
        name: locale === "zh" ? "网格视图" : "Grid view",
      });
      const list = page.getByRole("radio", {
        name: locale === "zh" ? "列表视图" : "List view",
      });
      await grid.click();
      assert.equal(await views.getAttribute("data-rmp-library-view"), "grid");
      await grid.focus();
      await page.keyboard.press("ArrowRight");
      // Radix schedules roving focus after the key event.
      await page.waitForFunction(
        (node) => node === document.activeElement,
        await list.elementHandle(),
      );
      await page.keyboard.press("Space");
      assert.equal(await list.getAttribute("aria-checked"), "true");
      assert.equal(await views.getAttribute("data-rmp-library-view"), "list");
      await page.reload({ waitUntil: "domcontentloaded" });
      await cards.first().waitFor();
      assert.equal(await views.getAttribute("data-rmp-library-view"), "list");
      await page.screenshot({
        path: `${output}/library-list-${locale}-${width}.png`,
        fullPage: true,
      });
      await page
        .getByRole("radio", {
          name: locale === "zh" ? "网格视图" : "Grid view",
          exact: true,
        })
        .click();
      assert.equal(await views.getAttribute("data-rmp-library-view"), "grid");
      await page.screenshot({
        path: `${output}/library-${locale}-${width}.png`,
        fullPage: true,
      });
      if (seeded) {
        const choose = (id) => page.locator(`[data-compare-profile="${id}"]`);
        const tray = page.locator("[data-compare-tray]");
        await choose("128").click();
        assert(await page.locator("[data-open-compare]").isDisabled());
        await page
          .getByRole("link", {
            name: locale === "zh" ? "清除筛选" : "Clear filters",
            exact: true,
          })
          .click();
        await choose("125").waitFor();
        await choose("125").click();
        await choose("127").click();
        assert(await choose("123").isDisabled());
        await page.locator("[data-open-compare]").click();
        const comparison = page.locator("[data-faculty-comparison]");
        await comparison.waitFor();
        assert.deepEqual(
          await comparison
            .locator("thead a")
            .evaluateAll((links) =>
              links.map((link) => link.getAttribute("href")),
            ),
          ["/rmp/128", "/rmp/125", "/rmp/127"],
        );
        assert(
          await comparison
            .locator("thead a")
            .first()
            .evaluate(
              (link) =>
                link.getBoundingClientRect().left -
                  link.closest("table").getBoundingClientRect().left <=
                (innerWidth < 640 ? 16 : 200),
            ),
        );
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await page.screenshot({
          path: `${output}/compare-${locale}-${width}.png`,
        });
        await page.keyboard.press("Escape");
        await comparison.waitFor({ state: "hidden" });
        await tray
          .getByRole("button", {
            name: locale === "zh" ? "清空对比" : "Clear comparison",
            exact: true,
          })
          .click();
        assert.equal(await tray.count(), 0);
        await page.goBack();
        await page.waitForURL(
          (url) => url.searchParams.get("identity") === "unverified",
        );
        await page.waitForFunction(
          () =>
            document
              .querySelector("[data-rmp-profile]")
              ?.getAttribute("data-rmp-profile") === "128",
        );
      }
      await cards.first().getByRole("link").first().click();
      await page.waitForURL("**/rmp/*", { waitUntil: "domcontentloaded" });
      const reviews = page.locator("[data-library-review]");
      await reviews.first().waitFor();
      const heading = await page.locator("h1").innerText();
      assert(heading.length > 0);
      if (seeded) {
        const ratingChart = page.locator("[data-rmp-distribution]");
        if (width < 640) {
          assert(await ratingChart.isHidden());
          await page
            .getByRole("button", {
              name: locale === "zh" ? "评分分布" : "Rating distribution",
              exact: true,
            })
            .click();
        }
        await ratingChart.waitFor();
        const counts = await ratingChart
          .locator("li")
          .evaluateAll((nodes) =>
            nodes.map((row) => Number(row.lastElementChild.textContent)),
          );
        assert.equal(counts.length, 5);
        assert.equal(
          counts.reduce((a, b) => a + b, 0),
          8,
        );
        if (width < 650) {
          await page
            .getByRole("button", {
              name: locale === "zh" ? /评价标签/ : /RMP tags/,
            })
            .click();
        }
        await page
          .getByRole("button", {
            name: locale === "zh" ? "完整词云" : "Full word cloud",
            exact: true,
          })
          .click();
        const words = page.locator("[data-rmp-cloud] [data-cloud-word]");
        await words.first().waitFor();
        assert.equal(await words.count(), 8);
        await page
          .getByRole("button", {
            name: locale === "zh" ? "收起词云" : "Collapse word cloud",
            exact: true,
          })
          .click();
        await reviews
          .first()
          .locator("[data-rmp-review-details]")
          .press("Enter");
        assert(await reviews.first().locator("details[open] dl").isVisible());
        assert(await reviews.nth(1).locator("blockquote").isVisible());
      }
      if (width < 650) {
        const select = page.locator("main aside [data-choice-select]");
        await select.click();
        await page.getByRole("option").nth(1).click();
      } else {
        await page.locator("main aside a").nth(1).click();
      }
      await page.waitForFunction(() =>
        new URL(location.href).searchParams.has("course"),
      );
      const selected = new URL(page.url()).searchParams.get("course");
      await reviews.first().waitFor();
      await page.waitForFunction(
        (code) =>
          Array.from(document.querySelectorAll("[data-library-review]")).every(
            (el) => el.querySelector("strong")?.textContent?.trim() === code,
          ),
        selected,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.screenshot({
        path: `${output}/profile-${locale}-${width}.png`,
        fullPage: true,
      });
      const next = page.getByRole("link", {
        name: locale === "zh" ? "下一页" : "Next",
        exact: true,
      });
      if (await next.count()) {
        const first = await reviews.first().getAttribute("data-library-review");
        await next.click();
        await reviews.first().waitFor();
        await page.waitForFunction(
          (first) =>
            document
              .querySelector("[data-library-review]")
              ?.getAttribute("data-library-review") !== first,
          first,
        );
      }
      await page.goBack();
      assert.equal(await page.locator("h1").innerText(), heading);
      assert.deepEqual(errors, []);
      await context.close();
    }
  const extraContext = await browser.newContext({
    viewport: { width: 390, height: 900 },
  });
  await extraContext.addInitScript(() => {
    localStorage.setItem("course-atlas:locale:v1", "zh");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
  });
  const extra = await extraContext.newPage();
  active = extra;
  if (seeded) {
    // The development database has no unresolved supplements.
    await extra.route("**/api/rmp/professors/123?*", async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      data.supplements = ["first", "second"].map((key) => ({
        key,
        course: "MATH 1151",
        date: "2024-01-01",
        quality: 4,
        difficulty: 3,
        comment: "Historical note " + key,
      }));
      await route.fulfill({ response, json: data });
    });
  }
  await extra.goto(base + (seeded ? "/rmp/123" : "/rmp/582282"), {
    waitUntil: "domcontentloaded",
  });
  if (seeded) {
    const extraReviews = extra.locator("[data-library-review]");
    await extraReviews.first().waitFor();
    assert.equal(await extraReviews.count(), 12);
    const firstReview = await extraReviews
      .first()
      .getAttribute("data-library-review");
    await extra.getByRole("link", { name: "下一页", exact: true }).click();
    await extra.waitForURL((url) => url.searchParams.get("offset") === "12");
    await extraReviews.first().waitFor();
    assert.equal(await extraReviews.count(), 4);
    assert.notEqual(
      await extraReviews.first().getAttribute("data-library-review"),
      firstReview,
    );
    await extra.getByRole("link", { name: "上一页", exact: true }).click();
    await extra.waitForURL((url) => url.searchParams.get("offset") === "0");
    await extraReviews.first().waitFor();
    assert.equal(
      await extraReviews.first().getAttribute("data-library-review"),
      firstReview,
    );
  }
  const supplements = extra
    .locator("details")
    .filter({ has: extra.locator("summary", { hasText: "未核验的历史补充" }) });
  await supplements.locator("summary").click();
  assert.equal(await supplements.locator("article").count(), 2);
  await supplements.scrollIntoViewIfNeeded();
  await extra.screenshot({ path: output + "/historical-supplements-390.png" });
  await extraContext.close();
  console.log(
    seeded
      ? "RMP library seeded checks passed for comparison, profile charts, original course filters, review details, pagination, browser back and bilingual 320/390/768/1440px layouts"
      : "RMP library checks passed for unconfirmed profiles, original course filters, browser back and bilingual 320/390/768/1440px layouts",
  );
} catch (error) {
  await active
    ?.screenshot({ path: `${output}/failure.png`, fullPage: true })
    .catch(() => {});
  throw error;
} finally {
  await browser.close();
}
