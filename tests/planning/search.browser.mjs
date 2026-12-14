import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { emptyPlan, PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { course } from "../user-data/fixtures.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3000";
let plan = addPlanningCourse(
  emptyPlan(),
  { subject: "CSE", number: "2200" },
  "Spring2027",
  () => "search-family",
);
plan.semesters
  .find((s) => s.term === "Spring2027")
  .courses.push({
    ...plan.semesters.find((s) => s.term === "Spring2027").courses[0],
    id: "category-placeholder",
    subject: null,
    number: null,
    title: "Historical and Cultural Studies",
    kind: "placeholder",
  });
// A long semester exercises the viewport and the lower edge of its own column.
for (let i = 0; i < 16; i++) {
  plan = addPlanningCourse(
    plan,
    { subject: "CSE", number: String(3000 + i) },
    "Spring2027",
    () => "scroll-course-" + i,
  );
}
const variants = Array.from({ length: 8 }, (_, i) => ({
  ...course,
  id: `1272-CSE-2200.0${i + 1}-COL`,
  subject: "CSE",
  catalogNumber: `2200.0${i + 1}`,
  title: `Published variant ${i + 1}`,
  termCode: "1272",
  term: "Spring 2027",
  description: "Software methods. Prereq: MATH 1151.01.",
  sections: [],
}));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const output = process.env.SEARCH_QA_DIR ?? "/tmp/osu-planning-search";
await mkdir(output, { recursive: true });
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
        viewport: { width, height: 950 },
        serviceWorkers: "block",
      }),
      errors = [],
      queries = [];
    await context.addInitScript(
      ({ plan, key }) => {
        localStorage.setItem(key, JSON.stringify(plan));
        localStorage.setItem("course-atlas:locale:v1", "en");
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        Object.defineProperty(navigator, "doNotTrack", {
          value: "1",
          configurable: true,
        });
      },
      { plan, key: PLAN_STORAGE_KEY },
    );
    await context.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== new URL(base).origin) return route.abort();
      if (u.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (u.pathname === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            development: false,
            accountId: null,
            expiresAt: null,
          },
        });
      if (u.pathname === "/api/catalog/course") {
        const found = variants.find(
          (c) => c.catalogNumber === u.searchParams.get("catalog"),
        );
        return route.fulfill({
          status: found ? 200 : 404,
          json: {
            course: found ? { ...found, sections: course.sections } : null,
          },
        });
      }
      if (u.pathname === "/api/catalog/search") {
        queries.push(u.searchParams.get("q"));
        if (
          u.searchParams.get("q") === "CSE2200" &&
          queries.filter((q) => q === "CSE2200").length === 1
        )
          return route.fulfill({
            status: 429,
            json: { error: "search_busy" },
          });
        return route.fulfill({
          json: {
            sourceMode: "index",
            courses: variants,
            searchInfo: {
              engine: "bm25-2",
              query: u.searchParams.get("q"),
              kind: "course",
              suggestions: [],
              complete: true,
            },
            hasMore: false,
            nextCursor: null,
            terms: [],
            filters: [],
            totalCourses: 8,
            totalItems: 8,
            totalPages: 1,
            page: 1,
            evaluationStatus: "unavailable",
          },
        });
      }
      if (u.pathname === "/api/evaluations")
        return route.fulfill({ json: { summaries: {} } });
      if (
        u.pathname.startsWith("/api/") ||
        /^\/(?:_vercel|ingest)\//.test(u.pathname)
      )
        return route.fulfill({
          status: 503,
          json: { error: "Isolated course search fixture" },
        });
      if (!["GET", "HEAD"].includes(route.request().method()))
        return route.fulfill({
          status: 503,
          body: "Fixture blocks non-read requests",
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
    await page.goto(base + "/planning");
    const spring = page.getByRole("region", {
      name: "Spring 2027",
      exact: true,
    });
    const campus = spring.getByRole("combobox", { name: "Spring 2027 campus" });
    const firstCourse = spring
      .getByRole("button", { name: "CSE 2200", exact: true })
      .first();
    await firstCourse.waitFor();
    assert.ok(
      (await campus.boundingBox()).y < (await firstCourse.boundingBox()).y,
      "campus belongs above the course list",
    );
    const bar = spring.getByRole("group", { name: "Spring 2027 actions" });
    const geometry = () =>
      bar.evaluate((el) => {
        const b = el.getBoundingClientRect(),
          section = el.closest("section").getBoundingClientRect();
        return {
          top: b.top,
          bottom: b.bottom,
          sectionBottom: section.bottom,
          viewport: innerHeight,
        };
      });
    await spring.evaluate((el) =>
      window.scrollBy({
        top: el.getBoundingClientRect().top + 150,
        behavior: "instant",
      }),
    );
    const pinned = await geometry();
    assert.ok(
      pinned.sectionBottom > pinned.viewport + 30 &&
        Math.abs(pinned.bottom - pinned.viewport) < 6,
      JSON.stringify(pinned),
    );
    await page.screenshot({
      path: output + "/semester-actions-" + width + ".png",
    });
    await spring.evaluate((el) =>
      window.scrollBy({
        top: el.getBoundingClientRect().bottom - innerHeight + 150,
        behavior: "instant",
      }),
    );
    const docked = await geometry();
    assert.ok(
      docked.bottom <= docked.sectionBottom &&
        docked.bottom < docked.viewport - 50,
      JSON.stringify(docked),
    );
    await page
      .locator('[data-analytics-area="planning_board"]')
      .getByRole("button", { name: "CSE 2200", exact: true })
      .first()
      .click();
    const details = page.locator(
      '[data-analytics-area="planning_course_details"]',
    );
    const family = details.getByRole("region", {
      name: "Available course variants",
    });
    await family.waitFor();
    assert.equal(await family.getByRole("button").count(), 8);
    await family.getByRole("button", { name: /CSE 2200.02/ }).click();
    await details
      .getByRole("heading", { name: "Published variant 2" })
      .waitFor();
    assert.ok(queries.includes("CSE 2200"));
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.screenshot({
      path: `${output}/family-${width}.png`,
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .last()
      .click();
    await page
      .getByRole("button", {
        name: "Select a course to fulfill this requirement",
      })
      .click();
    const search = page.locator('[data-analytics-area="planning_search"]');
    await search
      .getByRole("navigation", { name: "Search path" })
      .getByRole("button", { name: "All courses" })
      .click();
    assert.equal(
      await search.getByRole("navigation", { name: "Search path" }).count(),
      0,
    );
    const field = search.getByRole("searchbox", {
      name: "Course code or keyword",
    });
    await field.fill("CSE2200");
    await field.press("Enter");
    const retry = search.getByRole("button", {
      name: "Retry search",
      exact: true,
    });
    await retry.waitFor({ timeout: 8000 }).catch(async (e) => {
      console.error(queries, await search.innerText());
      throw e;
    });
    await retry.click();
    assert.equal(await field.inputValue(), "CSE2200");
    await search.getByRole("button", { name: /^CSE 2200.02/ }).waitFor();
    assert.equal(queries.filter((q) => q === "CSE2200").length, 2);
    assert.ok(queries.includes("CSE2200"));
    await field.fill('prereq:"MATH 1151.01"');
    assert.equal(
      await search.getByRole("button", { name: /^CSE 2200.02/ }).count(),
      0,
    );
    await search
      .locator("form")
      .getByRole("button", { name: "Search", exact: true })
      .click();
    await search.getByRole("button", { name: /^CSE 2200.01/ }).waitFor();
    assert.ok(queries.includes('prereq:"MATH 1151.01"'));
    await search.getByRole("button", { name: "Advanced search" }).click();
    await page.screenshot({
      path: `${output}/advanced-${width}.png`,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    if (width === 1440) {
      // A second tab imports an audit, while the current tab keeps its local plan.
      await page.evaluate((key) => {
        const saved = JSON.parse(localStorage.getItem(key));
        const documentId = "course-choice-audit",
          programId = "course-choice-program";
        saved.documents.push({
          id: documentId,
          source: "expanded-audit",
          pdfOrigin: "export",
          catalogTerm: null,
          auditMode: "official",
        });
        saved.programs.push({
          id: programId,
          documentId,
          code: "CSE",
          title: "Computer Science",
          appliedVersion: null,
          catalogTerm: null,
          declaration: "declared",
          remainingCredits: null,
        });
        const rule = {
          documentId,
          programId,
          parentId: null,
          kind: "courses",
          minimumCourses: 1,
          minimumCredits: null,
          reportedStatus: "remaining",
          page: 1,
        };
        saved.requirements.push(
          {
            ...rule,
            id: "previous-rule",
            title: "Historical and Cultural Studies",
            alternatives: [],
          },
          {
            ...rule,
            id: "current-rule",
            title: "Programming core",
            alternatives: [{ subject: "CSE", number: "2200.02" }],
          },
        );
        localStorage.setItem(key, JSON.stringify(saved));
        window.dispatchEvent(new StorageEvent("storage", { key }));
      }, PLAN_STORAGE_KEY);
      await page
        .getByRole("button", {
          name: "Select a course to fulfill this requirement",
        })
        .click();
      await page
        .getByRole("region", { name: "Semester course assistant" })
        .getByText("Historical and Cultural Studies", { exact: true })
        .first()
        .waitFor();
      await page
        .getByRole("group", { name: "Choose a tool" })
        .getByRole("button", { name: "Requirements", exact: true })
        .click();
      const tree = page.getByRole("region", { name: "Degree requirements" });
      await tree
        .getByRole("searchbox", { name: "Find a requirement or course" })
        .fill("CSE2200.02");
      await tree
        .getByRole("button", { name: "CSE 2200.02", exact: true })
        .click();
      await details
        .getByRole("button", { name: "Add to selected semester" })
        .click();
      await page.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).allocations.some(
            (a) => a.requirementId === "current-rule",
          ),
        PLAN_STORAGE_KEY,
      );
      const saved = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      );
      const assignment = saved.allocations.find(
        (a) => a.requirementId === "current-rule",
      );
      assert.equal(
        saved.allocations.some((a) => a.requirementId === "previous-rule"),
        false,
      );
      assert.equal(
        saved.semesters
          .flatMap((s) => s.courses)
          .some((c) => c.id === "category-placeholder"),
        true,
      );
      assert.equal(
        saved.schedule.groups.find((g) => g.requirementId === "current-rule")
          .credits[assignment.courseId],
        course.creditsMin,
      );
      await details
        .getByRole("button", { name: "MATH 1151.01", exact: true })
        .click();
      await details
        .getByRole("button", { name: "Add to selected semester" })
        .click();
      await page.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).semesters.some((s) =>
            s.courses.some(
              (c) => c.subject === "MATH" && c.number === "1151.01",
            ),
          ),
        PLAN_STORAGE_KEY,
      );
      const afterPrerequisite = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      );
      assert.deepEqual(afterPrerequisite.allocations, saved.allocations);
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `Course family ${width}px: all eight decimal variants and exact selection passed`,
    );
  }
} finally {
  await browser.close();
}
