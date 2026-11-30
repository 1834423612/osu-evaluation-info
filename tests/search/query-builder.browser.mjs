import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { parseCourseQuery } from "../../src/lib/catalog/course-query.ts";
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
const base = process.env.SEARCH_TEST_BASE_URL ?? "http://localhost:3100",
  output = process.env.SEARCH_QA_DIR ?? "/tmp/osu-query-builder-qa";
await mkdir(output, { recursive: true });
let active;
try {
  for (const [locale, width] of [
    ["en", 1440],
    ["en", 320],
    ["zh", 390],
  ]) {
    const zh = locale === "zh";
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    const page = await context.newPage();
    active = page;
    const errors = [];
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.stack ?? error.message);
    });
    page.on("console", (message) => {
      if (message.type() === "error") console.error(message.text());
    });
    console.log(`Checking visual search ${locale} ${width}`);
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin === new URL(base).origin &&
        !url.pathname.startsWith("/api/")
      )
        return route.continue();
      if (url.href === OFFICIAL_ENDPOINTS.terms)
        return route.fulfill({
          json: {
            data: {
              data: [{ classSearch: "Y", strm: "1272", descr: "Spring 2027" }],
            },
          },
        });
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
      if (url.pathname === "/api/catalog/search")
        return route.fulfill({
          json: {
            courses: [],
            sourceMode: "index",
            source: "snapshot",
            snapshotAt: "2026-11-28T12:00:00Z",
            fetchedAt: "2026-11-28T12:00:00Z",
            terms: [{ code: "1272", label: "Spring 2027" }],
            filters: [],
            page: 1,
            nextCursor: null,
            hasMore: false,
            capped: false,
            totalCourses: 0,
            totalItems: 0,
            totalPages: 0,
            matchedSections: 0,
            evaluationStatus: "unavailable",
            searchInfo: {
              engine: "bm25-2",
              kind: "keyword",
              query: url.searchParams.get("q"),
              complete: true,
              suggestions: [],
            },
          },
        });
      if (url.pathname === "/api/catalog/subjects")
        return route.fulfill({ json: { filters: [] } });
      if (route.request().resourceType() === "script") {
        console.log("Stubbed optional script", url.href);
        return route.fulfill({
          contentType: "application/javascript",
          body: "void 0;",
        });
      }
      const resource = {
        "/api/catalog": "catalog",
        "/api/catalog/facets": "facets",
        "/api/catalog/course": "course",
        "/api/catalog/availability": "availability",
      }[url.pathname];
      return route.fulfill({
        json: resource
          ? officialEndpointPlan(resource)
          : { summaries: {}, results: [], data: [] },
      });
    });
    await page.goto(base + "/?q=software&term=1272&campus=col", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForURL((url) => url.searchParams.get("filters") === "1");
    const builder = page.locator("[data-course-search-help]");
    const trigger = builder.getByRole("button", {
      name: zh ? "高级搜索" : "Advanced search",
    });
    const primary = page.getByRole("searchbox", {
      name: zh ? "搜索课程" : "Search courses",
    });
    await page
      .locator(".result-count strong", { hasText: /^0$/ })
      .first()
      .waitFor();
    await page.evaluate(() => document.fonts.ready);
    const before = await primary.boundingBox();
    await trigger.focus();
    await trigger.press("Enter");
    const controls = builder
      .locator("form")
      .filter({
        has: page.getByRole("button", {
          name: zh ? "应用筛选" : "Apply filters",
        }),
      });
    await controls.waitFor();
    assert.equal(await controls.getByRole("searchbox").count(), 5);
    for (const input of await controls.getByRole("searchbox").all()) {
      assert(
        await input.evaluate(
          (node) => parseFloat(getComputedStyle(node).borderTopWidth) >= 1,
        ),
      );
    }
    const after = await primary.boundingBox();
    assert(
      Math.abs(before.width - after.width) <= 1 &&
        Math.abs(before.y - after.y) <= 1,
      `Opening the field builder moved the main search bar: ${JSON.stringify({ before, after })}`,
    );
    const bounds = await controls.boundingBox();
    assert(bounds.width >= (await builder.boundingBox()).width - 2);
    assert(bounds.height < (width >= 1024 ? 230 : 430));
    await controls.getByRole("searchbox").first().press("Escape");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert(await trigger.evaluate((node) => node === document.activeElement));
    await trigger.press("Space");

    await builder
      .getByLabel(zh ? "先修课程" : "Prerequisite", { exact: true })
      .fill("MATH 1151.01");
    await builder
      .getByLabel(zh ? "教师姓名" : "Instructor", { exact: true })
      .fill("Jane Smith");
    await builder
      .getByLabel(zh ? "科目代码" : "Subject", { exact: true })
      .fill("CSE");
    await builder
      .getByLabel(zh ? "课程标题" : "Course title", { exact: true })
      .fill("Software");
    await builder
      .getByLabel(zh ? "课程号" : "Course number", { exact: true })
      .fill("2221");
    await builder
      .getByRole("button", {
        name: zh ? "应用筛选" : "Apply filters",
        exact: true,
      })
      .click();
    await page.waitForURL((url) =>
      url.searchParams.get("q")?.includes("subject:CSE"),
    );
    let query = parseCourseQuery(new URL(page.url()).searchParams.get("q"));
    assert.equal(query.text, "software");
    assert.equal(query.filters.length, 5);
    assert.equal(new URL(page.url()).searchParams.get("campus"), "col");
    assert.equal(new URL(page.url()).searchParams.get("term"), "1272");
    await builder
      .getByRole("button", {
        name: zh
          ? "移除 先修课程：MATH 1151.01"
          : "Remove prereq: MATH 1151.01",
        exact: true,
      })
      .click();
    await page.waitForURL(
      (url) => !url.searchParams.get("q")?.includes("prereq:"),
    );
    query = parseCourseQuery(new URL(page.url()).searchParams.get("q"));
    assert.equal(query.filters.length, 4);
    await trigger.click();
    await page
      .locator(".result-count strong", { hasText: /^0$/ })
      .first()
      .waitFor();
    await page.screenshot({
      path: `${output}/builder-${locale}-${width}.png`,
      fullPage: true,
    });
    await builder
      .getByRole("button", {
        name: zh ? "清除字段筛选" : "Clear field filters",
        exact: true,
      })
      .click();
    await page.waitForURL((url) => url.searchParams.get("q") === "software");
    await builder
      .getByRole("button", { name: /Remove |移除 / })
      .last()
      .waitFor({ state: "detached" });
    assert.equal(
      await builder.getByRole("button", { name: /Remove |移除 / }).count(),
      0,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await primary.fill("biology");
    await primary.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("q") === "biology");
    assert.equal(new URL(page.url()).searchParams.get("term"), "1272");
    assert.equal(new URL(page.url()).searchParams.get("campus"), "col");
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    "Visual course filters: add/edit/remove/clear, keywords+term+campus retained, en/zh and 320/390/1440 passed.",
  );
} catch (error) {
  if (active && !active.isClosed()) {
    await active.screenshot({ path: `${output}/failed.png`, fullPage: true });
    console.error((await active.locator("body").innerText()).slice(-3000));
  }
  throw error;
} finally {
  await browser.close();
}
