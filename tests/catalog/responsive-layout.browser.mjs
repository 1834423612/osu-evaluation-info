import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.SEARCH_TEST_BASE_URL ?? "http://localhost:3000";
const output = process.env.SEARCH_QA_DIR ?? "/tmp/osu-responsive-layout";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const evaluation = {
  status: "no-data",
  primary: null,
  metrics: [],
  instructors: [],
  source: { importedAt: null },
  methodologyVersion: "response-decay-v1",
};
const course = {
  id: "responsive-course",
  courseId: "012345",
  subject: "CSE",
  subjectName: "Computer Science and Engineering",
  catalogNumber: "2221",
  title:
    "International interdisciplinary software components, specification and development — " +
    "LongUnbrokenCourseTitle".repeat(4),
  description:
    "Software components and university course requirements. ".repeat(30),
  creditsMin: 4,
  creditsMax: 4,
  campus: "Columbus",
  campusCode: "col",
  term: "Spring 2027",
  termCode: "1272",
  academicCareer: "Undergraduate",
  attributes: [
    "Open educational materials",
    "Writing and Information Literacy",
  ],
  fees: [],
  sections: [],
  sectionsPartial: false,
  evaluation,
};
course.sections = [
  {
    id: "responsive-section",
    classNumber: "12345",
    section: "0010",
    component: "Lecture",
    instructionMode: "In Person",
    enrollmentStatus: "",
    enrollmentTotal: null,
    waitlistTotal: null,
    session: "Regular Academic Session",
    sessionCode: "1",
    courseId: "012345",
    termCode: "1272",
    campusCode: "COL",
    instructors: [
      { name: "Alexandra Catherine Montgomery", email: "teacher.1@osu.edu" },
    ],
    meetings: [
      {
        days: [0, 2, 4],
        startTime: "09:10",
        endTime: "10:05",
        location: "Dreese Laboratories 0357",
        startDate: "2027-01-10",
        endDate: "2027-05-01",
      },
    ],
  },
];
const facets = [
  {
    slug: "subject",
    title: "Subject",
    items: Array.from({ length: 12 }, (_, i) => ({
      value: i === 0 ? "CSE" : "SUBJECT" + i,
      label:
        i === 0
          ? "Computer Science and Engineering · Interdisciplinary Software Systems"
          : `Department ${i} with a long academic subject name`,
      count: 1234567 - i,
      selected: false,
    })),
  },
  {
    slug: "gen-categories",
    title: "General education",
    items: [
      {
        value: "writing",
        label:
          "Writing and Information Literacy — Advanced Interdisciplinary Studies",
        count: 999999,
        selected: false,
      },
    ],
  },
  {
    slug: "instruction-mode",
    title: "Instruction mode",
    items: [{ value: "P", label: "In Person", count: 12345, selected: false }],
  },
  {
    slug: "campus",
    title: "Campus",
    items: [
      { value: "col", label: "Columbus", count: 1234567, selected: true },
    ],
  },
];
const catalog = {
  courses: [course],
  page: 1,
  nextCursor: null,
  hasMore: false,
  totalItems: 1,
  matchedSections: 1,
  totalCourses: 1,
  totalPages: 1,
  capped: false,
  filters: facets,
  terms: [{ code: "1272", label: "Spring 2027" }],
  source: "fixture",
  fetchedAt: "2026-11-29T00:00:00Z",
  evaluationStatus: "unavailable",
};
const records = [];
let active;
async function bounds(locator) {
  return locator.evaluate((n) => {
    const r = n.getBoundingClientRect();
    return {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      right: r.right,
      bottom: r.bottom,
      scrollWidth: n.scrollWidth,
      clientWidth: n.clientWidth,
    };
  });
}
try {
  for (const locale of ["en", "zh"])
    for (const [width, height] of [
      ...[
        320, 390, 600, 768, 800, 801, 900, 1000, 1001, 1023, 1024, 1280, 1440,
      ].map((w) => [w, 900]),
      [844, 390],
    ].filter(
      ([width]) =>
        !process.env.RESPONSIVE_TEST_WIDTH ||
        width === Number(process.env.RESPONSIVE_TEST_WIDTH),
    )) {
      const touch = width <= 844;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: locale === "zh" ? "zh-CN" : "en-US",
        hasTouch: touch,
        isMobile: touch,
        reducedMotion: "reduce",
      });
      await context.addInitScript((locale) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      }, locale);
      const page = await context.newPage();
      active = page;
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin)
          return route.fulfill({
            contentType: "application/javascript",
            body: "",
          });
        if (!url.pathname.startsWith("/api/")) return route.continue();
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
        if (url.pathname === "/api/debug/session")
          return route.fulfill({
            json: { authorized: false, configured: true },
          });
        if (url.pathname === "/api/catalog")
          return route.fulfill({ json: catalog });
        if (url.pathname === "/api/catalog/facets")
          return route.fulfill({
            json: { filters: facets, terms: catalog.terms },
          });
        if (url.pathname === "/api/catalog/course")
          return route.fulfill({
            json: {
              course,
              sourceMode: "official",
              source: "https://classes.osu.edu",
              fetchedAt: catalog.fetchedAt,
            },
          });
        if (url.pathname === "/api/evaluations")
          return route.fulfill({
            json: { summaries: { [course.id]: evaluation } },
          });
        if (url.pathname === "/api/rmp/summaries")
          return route.fulfill({
            json: {
              summaries: {
                [course.id]: { status: "no-data", reviewCount: 0, tags: [] },
              },
            },
          });
        if (url.pathname === "/api/catalog/sections")
          return route.fulfill({
            json: { course, sections: course.sections, totalItems: 1 },
          });
        if (url.pathname.startsWith("/api/syllabus"))
          return route.fulfill({
            json: { documents: [], status: "unavailable" },
          });
        return route.fulfill({ json: {} });
      });
      const t = (en, zh) => (locale === "en" ? en : zh);
      await page.goto(base + "/?term=1272&campus=col", {
        waitUntil: "networkidle",
      });
      await page.waitForFunction(
        (locale) =>
          document.documentElement.lang === (locale === "zh" ? "zh-CN" : "en"),
        locale,
      );
      const trigger = page.locator(".mobile-filter-trigger"),
        aside = page.locator(".desktop-filters");
      assert.equal(
        await trigger.isVisible(),
        width < 1024,
        `${locale}/${width}: filter entry breakpoint`,
      );
      assert.equal(
        await aside.isVisible(),
        width >= 1024,
        `${locale}/${width}: desktop filter breakpoint`,
      );
      if (width < 1024) {
        if (touch) await trigger.tap();
        else await trigger.click();
        await page.locator(".mobile-filter-sheet").waitFor();
      }
      const filterSurface =
        width < 1024 ? page.locator(".mobile-filter-sheet") : aside;
      const panel = filterSurface.locator("[data-filter-panel]");
      const filterBounds = await bounds(panel);
      assert(
        filterBounds.width >= Math.min(220, width - 56),
        `${locale}/${width}: filter content is too narrow ${JSON.stringify(filterBounds)}`,
      );
      assert(
        filterBounds.scrollWidth <= filterBounds.clientWidth + 1,
        `${locale}/${width}: filter content overflows`,
      );
      const facet = panel.locator('[data-filter-facet="subject"]');
      const option = facet.locator(".filter-chip-list button").first();
      await option.scrollIntoViewIfNeeded();
      const optionLayout = await option.evaluate((n) => {
        const label = n.children[0].getBoundingClientRect(),
          count = n.children[1].getBoundingClientRect(),
          r = n.getBoundingClientRect();
        return {
          width: r.width,
          labelWidth: label.width,
          labelRight: label.right,
          countX: count.x,
          countRight: count.right,
          right: r.right,
          countHeight: count.height,
          countLine: parseFloat(getComputedStyle(n.children[1]).lineHeight),
        };
      });
      assert(
        optionLayout.labelWidth >= 80 &&
          optionLayout.labelRight <= optionLayout.countX + 1 &&
          optionLayout.countRight <= optionLayout.right + 1,
        `${locale}/${width}: label and count collide ${JSON.stringify(optionLayout)}`,
      );
      assert(
        optionLayout.countHeight <= optionLayout.countLine + 1,
        `${locale}/${width}: count wraps unexpectedly`,
      );
      if (touch) await option.tap();
      else await option.click();
      await page.waitForURL((url) => url.searchParams.get("subject") === "CSE");
      if (width < 1024) {
        await page.keyboard.press("Escape");
        await page.locator(".mobile-filter-sheet").waitFor({ state: "hidden" });
        await page.waitForFunction(
          () => document.activeElement?.matches(".mobile-filter-trigger"),
          null,
          { timeout: 3000 },
        );
        assert(
          await trigger.evaluate((n) => n === document.activeElement),
          "filter focus must return to its trigger",
        );
      }
      await page
        .getByRole("button", { name: course.title, exact: true })
        .click();
      const dialog = page
        .getByRole("dialog")
        .filter({ has: page.locator(".course-details") });
      await dialog.waitFor();
      const details = await bounds(dialog);
      if (width <= 800) {
        const handle = dialog.locator(
          '[data-slot="drawer-handle"][data-vaul-handle]',
        );
        const handleLayout = await handle.evaluate((node) => {
          const box = node.getBoundingClientRect(),
            style = getComputedStyle(node);
          return {
            width: box.width,
            height: box.height,
            background: style.backgroundColor,
            touchAction: style.touchAction,
          };
        });
        assert(
          handleLayout.width >= details.width - 40 && handleLayout.height >= 40,
          `${locale}/${width}: drawer handle target is compressed ${JSON.stringify(handleLayout)}`,
        );
        assert.equal(
          handleLayout.background,
          "rgba(0, 0, 0, 0)",
          "the handle hit area should stay transparent around its grip",
        );
        assert.equal(
          handleLayout.touchAction,
          "none",
          "native touch must reach the drawer drag handler",
        );
        assert.equal(
          await dialog
            .locator('[data-slot="drawer-header"]')
            .evaluate((node) => getComputedStyle(node).textAlign),
          "left",
          "course reading headers align with body text",
        );
      }
      assert(
        details.x >= -1 &&
          details.right <= width + 1 &&
          details.height <= height + 1,
        `${locale}/${width}: dialog outside viewport ${JSON.stringify(details)}`,
      );
      assert(
        details.width >= Math.min(720, width * 0.85),
        `${locale}/${width}: course details too narrow ${JSON.stringify(details)}`,
      );
      const content = await bounds(dialog.locator(".course-details"));
      assert(
        content.clientWidth >= details.width - 90 &&
          content.scrollWidth <= content.clientWidth + 1,
        `${locale}/${width}: inner details constrained ${JSON.stringify(content)}`,
      );
      const title = dialog.getByRole("heading").first();
      const titleBounds = await bounds(title);
      assert(
        titleBounds.x >= details.x - 1 &&
          titleBounds.right <= details.right + 1,
        "long course title must stay inside the detail panel",
      );
      const syllabusTab = dialog.getByRole("tab", {
        name: t("Syllabus", "教学大纲"),
        exact: true,
      });
      await syllabusTab.click();
      await syllabusTab.locator(':scope[data-state="active"]').waitFor();
      if (width > 800)
        await page.waitForFunction(
          (width) =>
            (document
              .querySelector(".course-detail-panel")
              ?.getBoundingClientRect().width ?? 0) >=
            Math.min(1120, width * 0.96) - 1,
          width,
          { timeout: 3000 },
        );
      const reader = await bounds(dialog);
      assert(
        reader.width >= details.width - 1,
        `${locale}/${width}: syllabus unexpectedly shrinks`,
      );
      if (width > 800)
        assert(
          reader.width >= Math.min(1120, width * 0.96) - 1,
          `${locale}/${width}: syllabus reader too narrow ${JSON.stringify(reader)}`,
        );
      const pageWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      assert(
        pageWidth <= width + 1,
        `${locale}/${width}: document overflow ${pageWidth}`,
      );
      assert.deepEqual(errors, [], `${locale}/${width}: browser errors`);
      const record = {
        locale,
        width,
        height,
        filter: filterBounds.width,
        details: details.width,
        syllabus: reader.width,
      };
      records.push(record);
      console.log("PASS", JSON.stringify(record));
      if ([320, 801, 1024, 1440].includes(width) || height === 390)
        await page.screenshot({
          path: resolve(output, `responsive-${locale}-${width}-${height}.png`),
          fullPage: false,
        });
      if (width === 320) {
        const handle = await dialog
          .locator('[data-slot="drawer-handle"]')
          .boundingBox();
        const client = await context.newCDPSession(page);
        const x = handle.x + handle.width / 2,
          y = handle.y + handle.height / 2;
        await client.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        for (const dy of [20, 70, 140, 200])
          await client.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: y + dy }],
          });
        await client.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await dialog.waitFor({ state: "hidden" });
        await client.detach();
      }
      await context.close();
      active = null;
    }
  await writeFile(
    resolve(output, "responsive-layout.json"),
    JSON.stringify(records, null, 2),
  );
} catch (error) {
  if (active && !active.isClosed()) {
    console.error(
      await active.evaluate(() => ({
        url: location.href,
        text: document.body.innerText.slice(-1000),
      })),
    );
    await active.screenshot({
      path: resolve(output, "responsive-failure.png"),
      fullPage: false,
    });
  }
  throw error;
} finally {
  await browser.close();
}
