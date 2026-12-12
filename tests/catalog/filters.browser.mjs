import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  officialEndpointPlan,
  OFFICIAL_ENDPOINTS,
} from "../../src/lib/catalog/official-endpoints.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const base = process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000";
const output = process.env.SEARCH_QA_DIR ?? "/tmp/osu-reference-qa";
await mkdir(output, { recursive: true });
const filters = [
  {
    slug: "evening",
    title: "Evening",
    items: ["Daytime", "Evening"].map((term) => ({
      term,
      title: term,
      count: 3,
    })),
  },
  {
    slug: "subject",
    title: "Subject",
    items: [
      "Art",
      "Computer Science",
      "Mathematics",
      "English",
      "History",
      "Biology",
      "Physics",
      "Chemistry",
      "Psychology",
    ].map((title, index) => ({ term: title, title, count: 120 - index * 10 })),
  },
  {
    slug: "instruction-mode",
    title: "Instruction mode",
    items: [
      "In Person",
      "Hybrid",
      "Distance Enhanced",
      "Distance Learning",
    ].map((title) => ({ term: title, title, count: 20 })),
  },
  {
    slug: "component",
    title: "Component",
    items: ["Lecture", "Recitation", "Laboratory", "Seminar"].map((title) => ({
      term: title,
      title,
      count: 20,
    })),
  },
];
try {
  for (const width of [320, 390, 600, 601, 767, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      isMobile: width < 700,
      hasTouch: width < 700,
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      if (!localStorage.getItem("course-atlas:locale:v1"))
        localStorage.setItem("course-atlas:locale:v1", "zh");
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (url.pathname === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            development: false,
            accountId: null,
            expiresAt: null,
          },
        });
      if (
        url.origin === new URL(base).origin &&
        !url.pathname.startsWith("/api/")
      )
        return route.continue();
      if (["/api/build-info"].includes(url.pathname)) return route.continue();
      if (url.href === OFFICIAL_ENDPOINTS.terms)
        return route.fulfill({
          json: {
            data: {
              data: [{ classSearch: "Y", strm: "1272", descr: "Spring 2027" }],
            },
          },
        });
      if (url.origin === "https://content.osu.edu")
        return route.fulfill({
          json: {
            data: { courses: [], totalItems: 0, totalPages: 0, filters },
          },
        });
      const resource = {
        "/api/catalog": "catalog",
        "/api/catalog/facets": "facets",
        "/api/catalog/course": "course",
      }[url.pathname];
      return route.fulfill({
        json: resource ? officialEndpointPlan(resource) : {},
      });
    });
    await page.goto(`${base}/?term=1272`, { waitUntil: "networkidle" });
    const field = page.locator('input[name="q"]');
    await page.keyboard.press("Control+k");
    assert(await field.evaluate((el) => document.activeElement === el));
    await field.fill("MATH");
    await page.keyboard.press("Meta+k");
    assert.equal(await field.evaluate((el) => el.selectionEnd - el.selectionStart), 4);
    await field.fill("");
    const campus = page.locator("#search-campus");
    await campus.click();
    const choices = page.getByRole("option");
    assert.equal(await choices.count(), 7);
    assert.equal(
      await choices
        .locator("[data-campus-icon] svg, svg[data-campus-icon]")
        .count(),
      7,
    );
    assert.equal(
      new Set(
        await choices
          .locator("svg[data-campus-icon]")
          .evaluateAll((icons) => icons.map((icon) => icon.innerHTML)),
      ).size,
      7,
    );
    assert.equal(await choices.first().locator("[data-campus-name]").innerText(), "All campuses");
    assert.equal(await choices.first().locator("[data-campus-translation]").innerText(), "全部校区");
    const names = await choices.evaluateAll((rows) =>
      rows.map((row) => {
        const name = row.querySelector("[data-campus-name]");
        const translation = row.querySelector("[data-campus-translation]");
        return {
          name: name.textContent,
          bilingual: name.getBoundingClientRect().bottom <= translation.getBoundingClientRect().top &&
            parseFloat(getComputedStyle(name).fontSize) > parseFloat(getComputedStyle(translation).fontSize) &&
            getComputedStyle(name).color !== getComputedStyle(translation).color,
        };
      }),
    );
    assert.deepEqual(names.map((item) => item.name), ["All campuses", "Columbus", "Lima", "Mansfield", "Marion", "Newark", "Wooster"]);
    assert(names.every((item) => item.bilingual));
    if (width === 390 || width === 1440)
      await page.screenshot({ path: `${output}/campus-menu-${width}.png` });
    await page.locator(":focus").dispatchEvent("keydown", { key: "利" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-choice-value") === "lma");
    await page.keyboard.press("Escape");
    assert.equal(await campus.locator("svg[data-campus-icon]").count(), 1);
    assert.equal((await campus.innerText()).trim(), "哥伦布");
    await page.locator("#term-select").click();
    await page.getByRole("listbox").waitFor();
    await page
      .getByRole("option", { name: /2027/ })
      .locator("svg[data-term-icon]")
      .waitFor({ timeout: 6000 });
    await page.keyboard.press("Escape");
    const trigger = page.getByRole("button", { name: /^筛选(?: \(\d+\))?$/ });
    await trigger.focus();
    await trigger.press("Enter");
    const panel = page.locator("[data-filter-panel]");
    const facet = panel.locator('[data-filter-facet="subject"]');
    const categoryRows = width >= 768 ? panel.getByRole("tab") : panel.locator("[data-filter-category]");
    const visibleBoundaries = await categoryRows.evaluateAll((items) => items.every((item) => {
      const css = getComputedStyle(item);
      return css.borderBottomStyle === "solid" && parseFloat(css.borderBottomWidth) >= 1 &&
        css.borderBottomColor !== "rgba(0, 0, 0, 0)" && css.borderBottomColor !== css.backgroundColor;
    }));
    assert(visibleBoundaries, "Every filter category needs its own visible boundary");
    if (width >= 768) {
      const surface = page.getByRole("region", { name: "课程筛选" });
      const rect = await surface.boundingBox();
      const tools = await page.locator(".results-toolbar").boundingBox();
      assert(
        rect.y >= tools.y + tools.height - 1 &&
          Math.abs(rect.width - tools.width) < 2,
      );
      assert.equal(await page.getByRole("dialog").count(), 0);
      const list = panel.getByRole("tablist");
      const spaceBelow = await list.evaluate(
        (el) =>
          el.closest('[data-slot="tabs"]').getBoundingClientRect().bottom -
          el.getBoundingClientRect().bottom,
      );
      assert(
        spaceBelow >= 0 && spaceBelow < 17,
        `Category list leaves ${spaceBelow}px below its scroll area`,
      );
      await panel.getByRole("tab", { name: "学科" }).focus();
      await page.keyboard.press("ArrowDown");
      await panel.locator('[data-filter-facet="campus"]').waitFor();
      await page.keyboard.press("ArrowUp");
    } else {
      await page.getByRole("dialog", { name: "筛选" }).waitFor();
      await page.screenshot({
        path: `${output}/filter-categories-${width}.png`,
      });
      await panel.locator('[data-filter-category="campus"]').click();
      await panel.locator('[data-filter-facet="campus"]').waitFor();
      await panel.getByRole("button", { name: "筛选类别" }).click();
      assert.equal(
        await page.locator(":focus").getAttribute("data-filter-category"),
        "campus",
      );
      await panel.locator('[data-filter-category="subject"]').click();
    }
    const frame =
      width >= 768
        ? page.getByRole("region", { name: "课程筛选" })
        : page.getByRole("dialog", { name: "筛选" });
    const footer = frame.getByRole("button", { name: "查看结果" });
    async function positions() {
      const surface = await frame.boundingBox();
      const action = await footer.boundingBox();
      return [surface.y, surface.height, action.y];
    }
    const starting = await positions();
    await footer.locator("[data-result-preview]").waitFor();
    if (width < 768) {
      await page.keyboard.press("Control+k");
      assert(await frame.evaluate((el) => el.contains(document.activeElement)));
    }
    async function openCategory(slug, name) {
      if (width >= 768) {
        await panel.getByRole("tab", { name: new RegExp(name) }).click();
      } else {
        await panel.getByRole("button", { name: "筛选类别" }).click();
        await panel.locator('[data-filter-category="' + slug + '"]').click();
      }
      await panel.locator('[data-filter-facet="' + slug + '"]').waitFor();
    }
    await openCategory("evening", "上课时段");
    const timeFacet = panel.locator('[data-filter-facet="evening"]');
    const heading = await timeFacet.locator("legend").evaluate((el) => {
      const title = el.querySelector("[data-facet-title]");
      const description = el.querySelector("[data-facet-description]");
      const style = (node) => getComputedStyle(node);
      return {
        title: title.textContent,
        translation: description.textContent,
        smaller:
          parseFloat(style(description).fontSize) <
          parseFloat(style(title).fontSize),
        muted: style(description).color !== style(title).color,
        stacked:
          description.getBoundingClientRect().top >=
          title.getBoundingClientRect().bottom,
      };
    });
    assert.deepEqual(heading, {
      title: "Evening",
      translation: "上课时段",
      smaller: true,
      muted: true,
      stacked: true,
    });
    await timeFacet.getByRole("button", { name: /Daytime/ }).waitFor();
    await timeFacet.getByRole("button", { name: /Evening/ }).click();
    await timeFacet
      .getByRole("button", { name: /Evening/, pressed: true })
      .waitFor();
    assert.equal(new URL(page.url()).searchParams.get("evening"), "Evening");
    for (const [index, value] of (await positions()).entries()) {
      assert(
        Math.abs(value - starting[index]) <= 1,
        "Changing between nine subjects and two time periods moved the filter panel or footer",
      );
    }
    await page.screenshot({ path: output + "/time-of-day-" + width + ".png" });
    await openCategory("subject", "学科");
    const search = facet.getByRole("searchbox");
    await search.fill("Art");
    assert.equal(await facet.locator(".filter-chip-list button").count(), 1);
    await search.fill("");
    await facet.getByRole("button", { name: /Art/ }).click();
    await facet.getByRole("button", { name: /Art/, pressed: true }).waitFor();
    assert.equal(
      await facet
        .getByRole("button", { name: /Art/ })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.screenshot({
      path: `${output}/filters-${width}.png`,
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.activeElement?.matches(".mobile-filter-trigger"),
    );
    assert.equal(
      new URL(page.url()).searchParams.get("subject")?.toLowerCase(),
      "art",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (width === 1440) {
      await page.evaluate(() => localStorage.setItem("course-atlas:locale:v1", "en"));
      await page.reload({ waitUntil: "networkidle" });
      await campus.click();
      assert.equal((await choices.first().innerText()).trim(), "All campuses");
      assert.equal(await choices.locator("[data-campus-translation]").count(), 0);
      await choices.getByText("Lima", { exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get("campus") === "lma");
      await page.waitForFunction(() => document.querySelector("#search-campus")?.innerText.trim() === "Lima");
      await page.getByRole("button", { name: /^Filters?(?: \(\d+\))?$/i }).click();
      await panel.getByRole("tab", { name: /^Evening/ }).click();
      const legend = panel.locator('[data-filter-facet="evening"] legend');
      assert.equal((await legend.innerText()).trim(), "Evening");
      assert.equal(await legend.locator("[data-facet-description]").count(), 0);
      await page.screenshot({ path: output + "/time-of-day-en-1440.png" });
    }
    assert.equal(errors.length, 0, errors.join("\n"));
    await context.close();
  }
  console.log(
    "Filters: inline desktop filters, mobile sheet, category switching, option search, selection and focus restoration passed",
  );
} finally {
  await browser.close();
}
