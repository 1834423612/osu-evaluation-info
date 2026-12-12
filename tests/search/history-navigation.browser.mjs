import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fixtureResponse } from "../ui-review/fixtures.mjs";
import { course, facets } from "../ui-review/catalog-fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import {
  OFFICIAL_ENDPOINTS,
  officialEndpointPlan,
} from "../../src/lib/catalog/official-endpoints.ts";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.HISTORY_TEST_OUTPUT ?? "/tmp/osu-history-navigation";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [1440, "en"],
    [320, "zh"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const t = (en, zh) => (locale === "en" ? en : zh);
    await context.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    const requests = [];
    await context.route("**/*", async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.href === OFFICIAL_ENDPOINTS.terms)
        return route.fulfill({
          json: {
            data: {
              data: [{ classSearch: "Y", strm: "1272", descr: "Spring 2027" }],
            },
          },
        });
      if (url.origin + url.pathname === OFFICIAL_ENDPOINTS.search)
        return route.fulfill({
          json: {
            data: { courses: [], totalItems: 0, totalPages: 0, filters: [] },
          },
        });
      if (url.origin !== origin || url.pathname.startsWith("/_vercel/"))
        return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (request.resourceType() === "script")
        return route.fulfill({
          contentType: "application/javascript",
          body: "void 0",
        });
      if (url.pathname === "/api/catalog" && !url.search)
        return route.fulfill({ json: officialEndpointPlan("catalog") });
      if (url.pathname === "/api/catalog/search") {
        const q = url.searchParams.get("q");
        // The local sandbox uses the search endpoint for facet-only requests too.
        if (url.searchParams.get("limit") !== "1")
          requests.push(Object.fromEntries(url.searchParams));
        return route.fulfill({
          json: {
            ...fixtureResponse(new URL("/api/catalog", origin), "home").json,
            courses: [
              {
                ...course,
                title:
                  "Fixture " +
                  q +
                  " · " +
                  (url.searchParams.get("sort") || "default"),
              },
            ],
            terms:
              q === "missing terms"
                ? undefined
                : !q && url.searchParams.get("component") === "lab"
                  ? [{ code: "1272", label: "Spring 2027" }]
                  : [{ code: "1268", label: "Autumn 2026" }],
            sourceMode: "index",
            filters: facets,
            searchInfo: {
              engine: "bm25-2",
              kind: "keyword",
              query: q,
              complete: true,
              suggestions: [],
            },
          },
        });
      }
      if (url.pathname === "/api/catalog/subjects")
        return route.fulfill({ json: { filters: facets } });
      return route.fulfill(
        fixtureResponse(
          url,
          "home",
          request.headers()["content-type"]?.includes("application/json") &&
            request.postData()
            ? request.postDataJSON()
            : null,
        ),
      );
    });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.stack || e.message);
      console.error(e.stack);
    });
    try {
      const first = "math1151";
      const second = "math1131";
      const advanced = 'calculus instructor:"Sam Field"';
      const initial = new URLSearchParams({
        q: first,
        term: "1268",
        campus: "mns",
        component: "lec",
        "instruction-mode": "P",
        searchMode: "index",
        filters: "1",
      });
      const primary = page.getByRole("searchbox", {
        name: t("Search courses and instructors", "搜索课程与教师"),
        exact: true,
      });
      const recent = page
        .getByRole("region", {
          name: t("Recent searches", "最近搜索"),
          exact: true,
        })
        .first();
      async function expectResult(q, sort) {
        await page
          .locator(".course-card h2")
          .filter({ hasText: "Fixture " + q + " · " + (sort || "default") })
          .waitFor();
        await page.waitForFunction(
          ({ q, sort }) => {
            const params = new URLSearchParams(location.search);
            return (
              params.get("q") === q &&
              params.get("sort") === sort &&
              JSON.parse(
                localStorage.getItem("course-atlas:history:v1") ?? "[]",
              ).some((entry) => {
                const saved = new URL(entry.href, location.origin).searchParams;
                return (
                  entry.kind === "search" &&
                  saved.get("q") === q &&
                  saved.get("sort") === sort
                );
              })
            );
          },
          { q, sort },
        );
        assert.equal(await primary.inputValue(), q);
        assert.equal(requests.at(-1).q, q);
        assert.equal(requests.at(-1).sort ?? null, sort);
      }
      if (locale === "en") {
        await page.goto(origin + "/?component=lab&filters=1");
        await page.waitForFunction(() =>
          JSON.parse(
            localStorage.getItem("course-atlas:history:v1") ?? "[]",
          ).some(
            (item) =>
              new URL(item.href, location.origin).searchParams.get("term") ===
              "1272",
          ),
        );
        // The next URL has no explicit term. Its new result supplies a different
        // implicit term, despite the previous result remaining on screen.
        await primary.fill("implicit term");
        await primary.press("Enter");
        await expectResult("implicit term", null);
        await primary.fill("missing terms");
        await primary.press("Enter");
        await page
          .locator(".course-card h2")
          .filter({ hasText: "Fixture missing terms" })
          .waitFor();
        const entries = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("course-atlas:history:v1"))
            .filter((item) => item.kind === "search")
            .map((item) => {
              const p = new URL(item.href, location.origin).searchParams;
              return [p.get("q"), p.get("component"), p.get("term")];
            }),
        );
        assert.deepEqual(entries, [
          ["implicit term", "lab", "1268"],
          [null, "lab", "1272"],
        ]);
      }
      await page.goto(origin + "/?" + initial);
      await expectResult(first, null);
      await primary.fill(second);
      await page.locator(".course-card h2 button").first().click();
      await page.getByRole("dialog").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("q"), first);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(await primary.inputValue(), second);
      await page
        .locator(".active-filters")
        .getByRole("button", { name: "In Person", exact: true })
        .click();
      await expectResult(second, null);
      assert.equal(requests.at(-1)["instruction-mode"], undefined);
      await page.locator("#sort-select").click();
      await page
        .getByRole("option", {
          name: t("Subject Z–A", "学科 Z–A"),
          exact: true,
        })
        .click();
      await expectResult(second, "-subject");
      await primary.fill(advanced);
      await primary.press("Enter");
      await expectResult(advanced, "-subject");
      await page.locator("#sort-select").click();
      await page
        .getByRole("option", {
          name: t("Course number ↑", "课程编号升序"),
          exact: true,
        })
        .click();
      await expectResult(advanced, "catalogNumber");
      const previous = recent
        .getByRole("link")
        .filter({ hasText: t("Subject Z–A", "学科 Z–A") })
        .filter({ hasText: "Sam Field" });
      await previous.waitFor();
      assert(
        (await previous.innerText()).includes(t("Autumn 2026", "2026 秋季")),
      );
      assert(
        (await previous.innerText()).includes(t("Mansfield", "曼斯菲尔德")),
      );
      await previous.click();
      await expectResult(advanced, "-subject");
      await page.goBack();
      await expectResult(advanced, "catalogNumber");
      await page.locator(".course-card h2 button").first().click();
      await page.getByRole("dialog").waitFor();
      await page.reload();
      await page.getByRole("dialog").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("q"), advanced);
      await page.goBack();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await expectResult(advanced, "catalogNumber");
      await recent
        .getByRole("link", { name: t("All history", "全部记录") })
        .click();
      await page.waitForURL("**/history");
      const entry = page
        .getByRole("main")
        .getByRole("link")
        .filter({ hasText: "Sam Field" })
        .filter({ hasText: t("Subject Z–A", "学科 Z–A") });
      await entry.waitFor();
      if (width === 320) {
        const scroller = entry.locator(
          "xpath=ancestor::*[@data-slot='history-scroll']",
        );
        await scroller.focus();
        await scroller.press("ArrowRight");
        await page.waitForFunction(() => document.activeElement.scrollLeft > 0);
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
      }
      await page.screenshot({
        path: join(output, "history-" + locale + ".png"),
      });
      await entry.click();
      await expectResult(advanced, "-subject");
      assert.equal(requests.at(-1).campus, "mns");
      assert.equal(requests.at(-1).component, "lec");
      assert.equal(requests.at(-1).term, "1268");
      await page.goto(origin + "/history");
      await page.getByRole("banner").locator('a[href="/"]').first().click();
      await expectResult(advanced, "-subject");
      await page.screenshot({
        path: join(output, "recent-" + locale + ".png"),
      });
      await page.goto(origin + "/history");
      await page
        .getByRole("button", {
          name: t("History on", "记录已开启"),
          exact: true,
        })
        .click();
      await page.goto(
        origin + "/?q=unrecorded&searchMode=index&term=1268&filters=1",
      );
      await page
        .locator(".course-card h2")
        .filter({ hasText: "Fixture unrecorded" })
        .waitFor();
      assert(
        await page.evaluate(
          () =>
            !localStorage
              .getItem("course-atlas:history:v1")
              ?.includes("unrecorded") &&
            !sessionStorage.getItem("course-atlas:last-search-id:v1"),
        ),
      );
      await page.goto(origin);
      await page.waitForURL((url) => url.searchParams.get("filters") === "1");
      assert.equal(await primary.inputValue(), "");
      assert.deepEqual(errors, []);
      console.log(
        width,
        locale,
        "draft, repeated terms, history, details, reload and return passed",
      );
    } catch (error) {
      console.error(
        page.url(),
        requests.at(-1),
        errors,
        (
          await page
            .locator("main")
            .innerText({ timeout: 2000 })
            .catch(() => "")
        ).slice(0, 1400),
      );
      throw error;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
