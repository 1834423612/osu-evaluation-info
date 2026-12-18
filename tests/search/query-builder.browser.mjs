import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { parseCourseQuery } from "../../src/lib/catalog/course-query.ts";
import {
  officialEndpointPlan,
  OFFICIAL_ENDPOINTS,
} from "../../src/lib/catalog/official-endpoints.ts";
import { searchCorpus } from "../../src/lib/search/results.ts";
import { buildCatalogCorpus } from "../../src/lib/search/catalog-source.ts";
import {
  collectFieldValues,
  suggestFieldValues,
} from "../../src/lib/search/field-suggestions.ts";
import { parseCatalogSearch } from "../../src/lib/catalog/official-client.ts";

const identity = { subject: "CSE", catalog_number: "2221", campus_code: "COL" };
const corpus = buildCatalogCorpus(
  [
    {
      ...identity,
      data: {
        subject: "CSE",
        subjectDesc: "Computer Science and Engineering",
        catalogNumber: "2221",
        campusCode: "COL",
        courseId: "1",
        offeringNumber: "1",
        title: "Software Components",
        description: "Prereq: MATH 1151.01.",
      },
    },
  ],
  [
    {
      ...identity,
      data: {
        classNumber: "1111",
        termCode: "1272",
        courseId: "1",
        courseOfferingNumber: 1,
        section: "001",
        meetings: [{ instructors: [{ displayName: "Jane Smith" }] }],
        attributes: [],
      },
    },
  ],
  {
    term: "1272",
    run: "12345678-1234-1234-1234-123456789012",
    snapshotAt: "2026-11-28T12:00:00Z",
    terms: [],
  },
);
const psych = { subject: "PSYCH", catalog_number: "2300", campus_code: "COL" };
const psychology = buildCatalogCorpus(
  [
    {
      ...psych,
      data: {
        subject: "PSYCH",
        subjectDesc: "Psychology",
        catalogNumber: "2300",
        campusCode: "COL",
        courseId: "2",
        offeringNumber: "1",
        title: "Psychology of Development",
        description: "Prereq: 1100 or 1100H.",
      },
    },
  ],
  [
    {
      ...psych,
      data: {
        classNumber: "1112",
        termCode: "1272",
        courseId: "2",
        courseOfferingNumber: 1,
        section: "001",
        meetings: [],
        attributes: [],
      },
    },
  ],
  {
    term: corpus.term,
    run: corpus.run,
    snapshotAt: corpus.snapshotAt,
    terms: [],
  },
);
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
    ["zh", 1440],
  ]) {
    const zh = locale === "zh";
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      hasTouch: width < 500,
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
      if (url.pathname === "/api/catalog/search/suggestions") {
        const scope = parseCatalogSearch(url.searchParams);
        assert.equal(scope.campus, "col");
        assert.equal(scope.term, "1272");
        const field = url.searchParams.get("field");
        return route.fulfill({
          json: {
            suggestions: suggestFieldValues(
              collectFieldValues(
                url.searchParams.get("prefix") === "PSYHC1100"
                  ? psychology
                  : corpus,
                scope,
                field,
              ),
              field,
              url.searchParams.get("prefix"),
            ),
          },
        });
      }
      if (url.pathname === "/api/rmp/professors/names") {
        assert.equal(url.searchParams.get("campus"), "col");
        const profiles = [
          {
            id: "37",
            name: "Jane Smith",
            department: "Chemistry",
            username: null,
          },
          { id: "71", name: "Morgan Lee", department: "Music", username: null },
        ].filter((profile) => profile.name === url.searchParams.get("q"));
        return route.fulfill({ json: { profiles } });
      }
      if (
        url.pathname === "/api/catalog/search" &&
        url.searchParams.get("q") === "Jane Smith"
      )
        return route.fulfill({
          json: searchCorpus(corpus, parseCatalogSearch(url.searchParams)),
        });
      if (
        url.pathname === "/api/catalog/search" &&
        url.searchParams.get("q") === 'prereq:"PSYCH 1100"'
      )
        return route.fulfill({
          json: searchCorpus(psychology, parseCatalogSearch(url.searchParams)),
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
    const searchBar = page.locator("form.search-bar").filter({ has: primary });
    const searchBounds = await searchBar.boundingBox();
    for (const position of [
      { x: 21, y: 23 },
      { x: 58, y: 3 },
      { x: 57, y: searchBounds.height - 3 },
    ]) {
      await searchBar.click({ position });
      assert.ok(
        await primary.evaluate((el) => el === document.activeElement),
        "magnifier and edges focus primary course search",
      );
      await primary.blur();
    }
    const shortcuts = builder.getByRole("group", {
      name: zh ? "常用搜索字段" : "Common search fields",
    });
    for (const [field, label] of [
      ["instructor", zh ? "教师姓名" : "Instructor"],
      ["title", zh ? "课程标题" : "Course title"],
      ["prereq", zh ? "先修课程" : "Prerequisite"],
    ]) {
      const shortcut = shortcuts.getByRole("button", {
        name: label,
        exact: true,
      });
      await shortcut.press("Enter", { timeout: 5000 });
      const target = builder.locator('input[name="' + field + '"]');
      await page.waitForFunction(
        (el) => el === document.activeElement,
        await target.elementHandle(),
      );
      await target.press("Escape");
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      assert.ok(await shortcut.evaluate((el) => el === document.activeElement));
    }
    const before = await primary.boundingBox();
    await trigger.focus();
    await trigger.press("Enter");
    const controls = builder.locator("form").filter({
      has: page.getByRole("button", {
        name: zh ? "应用筛选" : "Apply filters",
      }),
    });
    await controls.waitFor();
    const inputFor = async (field) => {
      await controls
        .locator(`button[data-search-field-choice="${field}"]`)
        .press("Enter");
      const input = controls.locator(`input[name="${field}"]`);
      await input.waitFor();
      await page.waitForFunction(
        (el) => el === document.activeElement,
        await input.elementHandle(),
      );
      assert.equal(await controls.getByRole("combobox").count(), 1);
      assert.equal(
        await controls
          .locator(`button[data-search-field-choice="${field}"]`)
          .getAttribute("aria-pressed"),
        "true",
      );
      assert(
        await input.evaluate(
          (el) => parseFloat(getComputedStyle(el).borderTopWidth) >= 1,
        ),
      );
      return input;
    };
    assert.equal(
      await controls.locator("button[data-search-field-choice]").count(),
      5,
    );
    await page.waitForFunction(
      (el) => el === document.activeElement,
      await controls.getByRole("combobox").elementHandle(),
    );
    const after = await primary.boundingBox();
    assert(
      Math.abs(before.width - after.width) <= 1 &&
        Math.abs(before.y - after.y) <= 1,
      `Opening the field builder moved the main search bar: ${JSON.stringify({ before, after })}`,
    );
    const bounds = await controls.boundingBox();
    assert(bounds.width >= (await builder.boundingBox()).width - 2);
    assert(bounds.height < (width >= 1024 ? 230 : 430));
    await controls.getByRole("combobox").first().press("Escape");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert(await trigger.evaluate((node) => node === document.activeElement));
    await trigger.press("Space");

    if (width === 1440) {
      // On reopen the last list remains usable while the same URL refreshes.
      let loads = 0,
        release;
      const delivery = new Promise((resolve) => {
        release = resolve;
      });
      const url =
        /\/api\/catalog\/search\/suggestions\?.*prefix=refresh(?:&|$)/;
      await page.route(url, async (route) => {
        const initial = ++loads === 1;
        if (!initial) await delivery;
        const values = initial ? ["One", "Two", "Removed"] : ["Current"];
        return route.fulfill({
          json: {
            suggestions: values.map((value) => ({ value, label: value })),
          },
        });
      });
      const input = await inputFor("title");
      await input.fill("refresh");
      await controls.getByRole("option", { name: "Removed" }).waitFor();
      await input.press("Escape");
      await input.press("ArrowDown");
      await input.press("ArrowUp");
      assert.equal(
        await controls.getByRole("option", { selected: true }).textContent(),
        "Removed",
      );
      release();
      await controls.getByRole("option", { name: "Current" }).waitFor();
      assert.equal(await input.getAttribute("aria-activedescendant"), null);
      await input.press("ArrowDown");
      await input.press("Enter");
      assert.equal(await input.inputValue(), "Current");
      await input.fill("");
      await page.unroute(url);
    }
    if (width === 390) {
      const unavailable =
        /\/api\/catalog\/search\/suggestions\?.*prefix=timeout-test(?:&|$)/;
      await page.route(unavailable, (route) =>
        route.fulfill({ status: 503, json: { error: "offline" } }),
      );
      const input = await inputFor("title");
      await input.fill("timeout-test");
      await controls
        .getByRole("status")
        .filter({ hasText: zh ? /仍可直接应用筛选/ : /still apply/i })
        .waitFor({ timeout: 4000 });
      assert.equal(await input.inputValue(), "timeout-test");
      assert.equal(await input.getAttribute("aria-expanded"), "false");
      await input.fill("");
      await page.unroute(unavailable);
    }
    for (const [field, needle, value] of [
      ["prereq", "math 115", "MATH 1151.01"],
      ["instructor", "Ja* Sm*", "Jane Smith"],
      ["title", "componnts softw", "Software Components"],
      ["subject", "comp sci", "CSE"],
      ["number", "2212", "2221"],
    ]) {
      const input = await inputFor(field);
      await input.fill(needle);
      const help = await input.evaluate(
        (el) =>
          document.getElementById(el.getAttribute("aria-describedby"))
            ?.innerText,
      );
      const hints = {
        prereq: zh ? /先修要求/ : /prerequisite text/i,
        instructor: /Al\* Ri\*/,
        title: zh ? /标题中的/ : /words from the title/i,
        subject: zh ? /科目代码或英文名称/ : /subject code or name/i,
        number: zh ? /完整课程号/ : /full course number/i,
      };
      assert.match(
        help || "",
        hints[field],
        "explain the active field for keyboard and screen reader users",
      );
      assert.equal(
        await input.evaluate(
          (el) =>
            document
              .getElementById(el.getAttribute("aria-describedby"))
              .getBoundingClientRect().height > 0,
        ),
        true,
      );
      if (field !== "prereq") assert.doesNotMatch(help, /先修|prerequisite/i);

      const option = controls.getByRole("option").first();
      await option.waitFor({ timeout: 5000 });
      if (field === "instructor") {
        await page.screenshot({
          path: output + "/candidates-" + locale + "-" + width + ".png",
        });
        await input.press("Escape");
        assert.equal(await input.getAttribute("aria-expanded"), "false");
        assert.equal(await trigger.getAttribute("aria-expanded"), "true");
        assert.equal(await input.inputValue(), "Ja* Sm*");
        await input.press("ArrowDown");
        await option.waitFor();
      }
      if (width < 500) await option.tap();
      else {
        await input.press("ArrowDown");
        assert.ok(await input.getAttribute("aria-activedescendant"));
        await input.press("Enter");
      }
      assert.equal(await input.inputValue(), value);
      assert.equal(await input.getAttribute("aria-expanded"), "false");
      assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    }
    assert.equal(
      await (await inputFor("instructor")).inputValue(),
      "Jane Smith",
    );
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
    await primary.fill("Jane Smith");
    await primary.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("q") === "Jane Smith");
    const profiles = page.getByRole("region", {
      name: zh ? "RMP 教师档案" : "RMP faculty profiles",
    });
    await profiles
      .getByRole("link", { name: /Jane Smith/ })
      .waitFor({ timeout: 5000 });
    assert.equal(
      await profiles
        .getByRole("link", { name: /Jane Smith/ })
        .getAttribute("href"),
      "/rmp/37",
    );
    await page
      .locator(".course-card [data-search-match]")
      .filter({ hasText: "Jane Smith" })
      .waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await primary.fill("Morgan Lee");
    await primary.press("Enter");
    await profiles.getByRole("link", { name: /Morgan Lee/ }).waitFor();
    await page
      .getByRole("heading", {
        name: zh ? "未找到匹配课程" : "No matching classes",
      })
      .waitFor();
    assert.equal(
      await profiles.getByRole("link", { name: /Jane Smith/ }).count(),
      0,
    );
    await primary.fill("biology");
    await primary.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("q") === "biology");
    assert.equal(new URL(page.url()).searchParams.get("term"), "1272");
    assert.equal(new URL(page.url()).searchParams.get("campus"), "col");
    await profiles.waitFor({ state: "detached" });
    // A previous lookup must not narrow either autocomplete or submission.
    await primary.fill("PSYCH 1110");
    await shortcuts
      .getByRole("button", {
        name: zh ? "先修课程" : "Prerequisite",
        exact: true,
      })
      .click();
    const required = builder.locator('input[name="prereq"]');
    const request = page.waitForRequest(
      (r) =>
        r.url().includes("search/suggestions?") &&
        new URL(r.url()).searchParams.get("prefix") === "PSYHC1100",
    );
    await required.fill("PSYHC1100");
    assert.equal(new URL((await request).url()).searchParams.get("q"), "");
    await controls
      .getByRole("option", { name: "PSYCH 1100", exact: true })
      .click();
    await controls
      .getByRole("button", {
        name: zh ? "应用筛选" : "Apply filters",
        exact: true,
      })
      .click();
    await page.waitForURL(
      (url) => url.searchParams.get("q") === 'prereq:"PSYCH 1100"',
    );
    assert.equal(await primary.inputValue(), 'prereq:"PSYCH 1100"');
    await page.getByText("1100 or 1100H.", { exact: true }).first().waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
    await page.screenshot({
      path: output + "/prereq-" + locale + "-" + width + ".png",
    });
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    "Search field shortcuts, plain instructor names and scoped course filters passed in English and Chinese at 320/390/1440 px.",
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
