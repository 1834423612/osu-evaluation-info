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
const metric = {
  instrument: "SSLE",
  score: 4.42,
  unadjustedScore: 4.42,
  responseCount: 26,
  invitedCount: 40,
  responseRate: 65,
  sectionCount: 1,
  termCount: 1,
  firstTerm: "Spring 2026",
  lastTerm: "Spring 2026",
  lastTermSortKey: 1262,
  weightedResponseCount: 26,
  confidence: "limited",
  recommendation: "positive",
  trend: [
    {
      term: "Spring 2026",
      sortKey: 1262,
      score: 4.42,
      responses: 26,
      sections: 1,
      responseRate: 65,
    },
  ],
};
const evaluation = {
  status: "available",
  primary: metric,
  metrics: [metric],
  instructors: [],
  source: {
    provider: "OSU",
    url: "https://registrar.osu.edu/",
    mode: "postgres",
    importedAt: "2026-11-29T00:00:00Z",
    latestTerm: "Spring 2026",
    coverage: null,
  },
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
const firstSection = course.sections[0];
course.sections.push(
  {
    ...firstSection,
    id: "alternative",
    section: "0020",
    classNumber: "22222",
    meetings: [
      {
        ...firstSection.meetings[0],
        days: [1, 3],
        startTime: "14:00",
        endTime: "15:20",
      },
    ],
  },
  {
    ...firstSection,
    id: "async",
    section: "0001",
    classNumber: "33333",
    instructionMode: "Online asynchronous",
    meetings: [],
  },
);
// The same section repeats its lecture pattern on a later date and also has a separate lab meeting.
firstSection.meetings[0].endDate = "2027-02-12";
firstSection.meetings.push(
  {
    ...firstSection.meetings[0],
    startDate: "2027-03-01",
    endDate: "2027-04-02",
  },
  {
    ...firstSection.meetings[0],
    days: [5],
    startTime: "11:10",
    endTime: "12:05",
    location: "Laboratory",
  },
);
firstSection.instructors.push(
  { name: "Rowan Herrera" },
  { name: "Morgan Patel" },
);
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
  evaluationStatus: "available",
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
        320, 360, 390, 540, 541, 600, 639, 640, 768, 800, 801, 900, 1000, 1001,
        1023, 1024, 1280, 1440, 1920,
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
        localStorage.setItem("course-atlas:translation-model:v1", "ollama");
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
        if (url.pathname === "/api/catalog/search")
          return route.fulfill({ json: { ...catalog, sourceMode: "index" } });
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
        if (url.pathname === "/api/translate") {
          const { items } = route.request().postDataJSON();
          return route.fulfill({
            json: {
              version: 1,
              results: items.map((item) => ({
                id: item.id,
                target: item.target,
                status: "translated",
                provider: "ollama",
                cache: "miss",
                durationMs: 1,
                translation: "课程说明，包含软件组件以及团队项目。".repeat(30),
              })),
            },
          });
        }
        if (url.pathname === "/api/rmp/summaries")
          return route.fulfill({
            json: {
              summaries: {
                0: {
                  status: "available",
                  identityBasis: "verified",
                  matchedInstructorCount: 1,
                  reviewCount: 11,
                  quality: 4,
                  qualityCount: 7,
                  difficulty: 3,
                  difficultyCount: 5,
                  difficultyPeriod: "historical",
                  tags: [
                    "Clear grading",
                    "Tough grader",
                    "Group projects",
                    "Accessible",
                    "Reading",
                  ].map((tag, i) => ({ tag, count: 5 - i })),
                },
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
      const card = page.locator(".course-card").first();
      const opener = card.getByRole("button", {
        name: course.title,
        exact: true,
      });
      await opener.waitFor();
      const codeBox = await bounds(card.locator(".course-code"));
      const termBox = await bounds(card.locator(".course-code + span"));
      const titleBox = await bounds(opener);
      assert(titleBox.y >= Math.max(codeBox.bottom, termBox.bottom), "title starts below code and term");
      assert(Math.abs(titleBox.x - codeBox.x) <= 1, "title shares the code's left edge");
      assert(titleBox.scrollWidth <= titleBox.clientWidth + 1, "long title wraps within its card");
      if ([320, 390, 1440].includes(width)) {
        const campus = t("Columbus", "哥伦布");
        await page.locator("#search-campus [data-campus-icon]").waitFor();
        assert.equal(await page.locator("#search-campus").innerText(), campus);
        assert.equal(
          await card.locator("[data-campus-label]").first().innerText(),
          campus,
        );
        const watch = page.locator(".results-area > .enrollment-watch-control");
        const toggle = watch.getByRole("switch");
        await toggle.scrollIntoViewIfNeeded();
        const position = await bounds(toggle);
        const tools = await bounds(page.locator(".results-toolbar"));
        assert(
          position.y >= tools.bottom,
          "seat watch has its own row after the toolbar",
        );
        await toggle.focus();
        await page.keyboard.press("Space");
        await watch.getByRole("combobox").waitFor();
        const enabled = await bounds(toggle);
        if (width <= 540) {
          const copy = await bounds(watch.locator(".enrollment-watch-copy"));
          const interval = await bounds(
            watch.locator(".enrollment-watch-frequency"),
          );
          assert(
            interval.y >= copy.bottom - 1,
            "refresh controls never overlap the seat-watch label or hint",
          );
        }
        assert.equal(enabled.x, position.x);
        assert.equal(enabled.y, position.y);
        await page.keyboard.press("Space");
        await watch.getByRole("combobox").waitFor({ state: "hidden" });
        assert.equal(await toggle.isChecked(), false);
      }

      if (width === 390 || width === 1440) {
        const visibleHint = opener.getByText(t("View details", "查看详情"), { exact: true });
        assert(await visibleHint.isVisible());
        const preview = card.locator("[data-preview]");
        const description = await bounds(preview.locator(":scope > span").first());
        const translate = await bounds(preview.locator("[data-translation-action]"));
        assert(translate.y >= description.bottom - 1 && Math.abs(translate.x - description.x) < 2,
          "translation starts below the complete description column");
        await card.locator(".course-code").click();
        await page.getByRole("tab", {name: t("Class sections", "开课班次"), selected:true}).waitFor();
        await page.goBack();
        await page.getByRole("dialog").waitFor({state:"hidden"});
        await card.focus();
        await page.keyboard.press("Space");
        await page.getByRole("dialog").waitFor();
        await page.goBack();
        await page.getByRole("dialog").waitFor({state:"hidden"});
      }
      assert.deepEqual(
        await opener.evaluate((n) => {
          const s = getComputedStyle(n);
          return [s.textAlign, s.fontSize, s.lineHeight];
        }),
        ["left", "18px", "26px"],
      );
      assert(
        await card
          .getByText("09:10–10:05", { exact: false })
          .first()
          .isVisible(),
      );
      await card.locator("[data-rmp-preview]").scrollIntoViewIfNeeded();
      await card
        .locator('[data-cloud-word][data-original="Tough grader"]')
        .waitFor();
      assert.match(
        await card.locator(".rating-trigger").innerText(),
        /4.42.*SSLE.*26/s,
      );
      assert.equal(await card.locator(".rating-trigger [data-signal]").count(), 0);
      assert(await card.locator(".rating-trigger").getByText(t("1 term", "1 学期"), {exact:false}).isVisible());
      const rmp = card.locator("[data-rmp-preview]");
      assert(await rmp.locator('[data-period="recent"]').getByText(t("7 ratings · 2 years", "7 条评分 · 近两年"), {exact:true}).isVisible());
      assert(await rmp.locator('[data-period="historical"]').getByText(t("5 ratings · all-time · May be outdated", "5 条评分 · 历史 · 可能过时"), {exact:true}).isVisible());
      const section = card.locator(
        '[data-summary-section="responsive-section"]',
      );
      const cardWidth = (await bounds(card)).width - 2;
      const lecture = section.getByRole("img", {
        name: t("Monday, Wednesday, Friday", "星期一、星期三、星期五"),
        exact: true,
      });
      assert.equal(await lecture.locator("[data-active]").count(), 7);
      assert.equal(await lecture.locator("[data-active=true]").count(), 3);
      assert.equal(
        await section
          .getByRole("img", { name: t("Saturday", "星期六"), exact: true })
          .isVisible(),
        cardWidth >= 640,
      );
      const roster = card.locator(".preview-instructor-group");
      assert.equal(await roster.locator(".preview-avatar").count(), 3);
      assert(
        await roster
          .getByText(t("3 instructors", "3 位教师"), { exact: true })
          .isVisible(),
      );
      const cells = card.locator("[data-seat-distribution] > [data-seat-tone]");
      assert.equal(await cells.count(), 3);
      assert(
        await cells.evaluateAll((nodes) =>
          nodes.every((node) => {
            const box = node.getBoundingClientRect();
            return box.width === box.height && box.width > 0;
          }),
        ),
        "each loaded section occupies one square",
      );
      if (width === 390 || width === 1440) {
        const firstSeat = cells.first().getByRole("button");
        const nextSeat = cells.nth(1).getByRole("button");
        await firstSeat.focus();
        await page.keyboard.press("ArrowRight");
        assert(await nextSeat.evaluate((el) => el === document.activeElement));
        assert.equal(await nextSeat.getAttribute("tabindex"), "0");
        await page.keyboard.press("Home");
        assert(await firstSeat.evaluate((el) => el === document.activeElement));
        await page.keyboard.press("Enter");
        const number = course.sections[0].classNumber;
        await page.locator(`[data-class-number="${number}"][data-focused="true"]`).waitFor();
        assert.equal(new URL(page.url()).searchParams.get("focusSection"), number);
        await page.goBack();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await card.locator(".preview-availability").click();
        await page
          .getByRole("tab", {
            name: t("Class sections", "开课班次"),
            selected: true,
          })
          .waitFor();
        await page.goBack();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await card
          .getByRole("button", {
            name: t("RMP student reviews", "RMP 学生评价"),
            exact: true,
          })
          .click();
        await page
          .getByRole("tab", {
            name: t("Evaluations & trends", "教学评价与趋势"),
            selected: true,
          })
          .waitFor();
        assert.equal(
          new URL(page.url()).searchParams.get("ratingSource"),
          "rmp",
        );
        await page.goBack();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
      }
      const dates = section
        .locator("summary")
        .filter({ hasText: t("+1 date range", "+1 个日期范围") });
      await dates.focus();
      await page.keyboard.press("Enter");
      assert(
        await section
          .getByText("2027-03-01 – 2027-04-02", { exact: true })
          .isVisible(),
      );
      await page.keyboard.press("Enter");
      const more = card.locator(".preview-schedule button[aria-expanded]");
      assert.match(await more.innerText(), cardWidth >= 640 ? /\+2/ : /\+3/);
      assert.equal(
        await card.locator('[data-summary-section="alternative"]').count(),
        0,
      );
      await more.focus();
      await page.keyboard.press("Enter");
      assert(await section.getByText("11:10–12:05").isVisible());
      assert(
        await card
          .locator('[data-summary-section="alternative"]')
          .getByRole("img", {
            name: t("Tuesday, Thursday", "星期二、星期四"),
            exact: true,
          })
          .isVisible(),
      );
      assert(
        await card
          .getByText(t("Asynchronous online", "线上异步"), { exact: true })
          .isVisible(),
      );
      await page.keyboard.press("Enter");
      assert.equal(await page.getByRole("dialog").count(), 0);
      const cloud = card.locator("[data-rmp-cloud]");
      assert.equal(await cloud.count(), 1);
      const [identity, official, feedback, rosterArea, schedule] =
        await Promise.all([
          bounds(card.locator(".course-content")),
          bounds(card.locator(".rating-trigger")),
          bounds(card.locator("[data-rmp-preview]")),
          bounds(card.locator(".course-preview")),
          bounds(card.locator(".preview-schedule")),
        ]);
      assert(
        official.y >= identity.bottom - 1 && feedback.y >= official.bottom - 1,
      );
      assert(schedule.y >= Math.max(rosterArea.bottom, feedback.bottom) - 1);
      if (cardWidth >= 640) {
        assert(
          rosterArea.x >= official.right &&
            Math.abs(rosterArea.y - official.y) <= 2,
        );
      } else {
        assert(
          rosterArea.y >= feedback.bottom - 1,
          "roster follows feedback on narrow cards",
        );
      }
      assert.equal(await cloud.locator('[data-original="Clear grading"]').getAttribute("data-tone"),"praise");
      assert.equal(await cloud.locator('[data-original="Tough grader"]').getAttribute("data-tone"),"concern");
      assert.equal(await cloud.locator('[data-original="Group projects"]').getAttribute("data-tone"),"neutral");
      const totals = cloud.locator("[data-feedback-mentions]");
      assert.equal(await totals.locator('[data-mention-tone="praise"]').innerText(), t("Positive 7", "积极 7"));
      assert.equal(await totals.locator('[data-mention-tone="concern"]').innerText(), t("Negative 4", "负面 4"));
      assert.equal(await totals.locator('[data-mention-tone="neutral"]').innerText(), t("Neutral 4", "中立 4"));
      assert.equal(await cloud.locator("[data-cloud-word]").count(), 4);
      await cloud.locator("button[aria-expanded]").click();
      assert.equal(await cloud.locator("[data-cloud-word]").count(), 5);
      await cloud.locator("button[aria-expanded]").click();
      const gridButton = page.getByRole("radio", {
        name: t("Course grid", "课程网格"),
      });
      const resultWidth = await page
        .locator(".results-area")
        .evaluate((node) => node.clientWidth);
      if (resultWidth >= 812) {
        await gridButton.click();
        const tracks = await page
          .locator('[data-course-results-view="grid"]')
          .evaluate((node) =>
            getComputedStyle(node).gridTemplateColumns.split(" "),
          );
        assert(
          tracks.length >= 2,
          "grid offers at least two distinct course columns",
        );
        await page
          .getByRole("radio", { name: t("Course list", "课程列表") })
          .click();
      } else {
        assert.equal(
          await gridButton.count(),
          0,
          "a single-column catalog omits its layout switch",
        );
      }
      if (
        [
          320, 360, 390, 540, 541, 600, 639, 640, 768, 1024, 1440, 1920,
        ].includes(width) ||
        height === 390
      ) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: resolve(output, `search-${locale}-${width}-${height}.png`),
        });
      }
      if (width === 390 || width === 1440) {
        const preview = card.locator("[data-preview]");
        const action = preview.locator("[data-translation-action]");
        assert.equal(
          await preview
            .locator(":scope > span")
            .first()
            .evaluate((n) => getComputedStyle(n).webkitLineClamp),
          "2",
        );
        await action.click();
        await preview.locator("[lang]").waitFor();
        assert.equal(
          await preview
            .locator("[lang]")
            .evaluate((n) => getComputedStyle(n).webkitLineClamp),
          "1",
        );
        await preview.locator("[data-translation-settings]").click();
        await page
          .locator('[data-analytics-action="translation_mode_replace"]')
          .click();
        assert.equal(
          await preview
            .locator("[lang]")
            .evaluate((n) => getComputedStyle(n).webkitLineClamp),
          "2",
        );
        assert(await action.isVisible());
      }
      const trigger = page.locator(".mobile-filter-trigger");
      assert(await trigger.isVisible());
      if (touch) await trigger.tap();
      else await trigger.click();
      const filterSurface = page.locator(
        width < 768 ? ".mobile-filter-sheet" : "#catalog-result-filters",
      );
      await filterSurface.waitFor();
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
      if (width < 768) {
        const subject = panel.locator('[data-filter-category="subject"]');
        if (touch) await subject.tap();
        else await subject.click();
        await panel.locator('[data-filter-facet="subject"]').waitFor();
      }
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
      {
        await page.keyboard.press("Escape");
        await filterSurface.waitFor({ state: "hidden" });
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
      await page.waitForFunction(() => {
        const dialog = document.querySelector("[role=dialog]");
        if (!dialog) return false;
        const r = dialog.getBoundingClientRect();
        return (
          r.right <= document.documentElement.clientWidth + 1 &&
          r.bottom <= window.innerHeight + 1
        );
      });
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
      if (width === 390 || width === 1440) {
        const ratingsTab = dialog.getByRole("tab", {
          name: t("Evaluations & trends", "教学评价与趋势"),
          exact: true,
        });
        await ratingsTab.focus();
        await page.keyboard.press("Enter");
        await dialog.getByRole("tab", { name: /OSU/ }).waitFor();
        await page.screenshot({
          path: resolve(output, `ratings-${locale}-${width}.png`),
        });
      }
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
      if (width === 390 || width === 1440) {
        await dialog
          .getByRole("button", {
            name: t("Close course details", "关闭课程详情"),
            exact: true,
          })
          .click();
        await dialog.waitFor({ state: "hidden" });
        await page.waitForFunction(() =>
          document.activeElement?.matches(
            '[data-analytics-action="course_open"]',
          ),
        );
        const normal = {
          ...course,
          title: "Software Components",
          description:
            "Component-based software design, implementation and testing.",
          attributes: [],
          sections: course.sections.slice(0, 1),
        };
        const pending = {
          ...normal,
          id: "pending",
          catalogNumber: "2222",
          title: "Program Design",
          sections: [],
          sectionsPartial: true,
        };
        const tba = {
          ...normal,
          id: "tba",
          catalogNumber: "2223",
          title: "Program Analysis",
          sections: [{ ...firstSection, meetings: [] }],
        };
        await page.route("**/api/catalog/search?*", (route) =>
          route.fulfill({
            json: {
              ...catalog,
              sourceMode: "index",
              totalCourses: 3,
              courses: [normal, pending, tba],
            },
          }),
        );
        await page.goto(base + "/?filters=1&term=1272&campus=col", {
          waitUntil: "networkidle",
        });
        await page
          .getByRole("button", { name: normal.title, exact: true })
          .waitFor();
        await page
          .locator("[data-rmp-preview]")
          .first()
          .scrollIntoViewIfNeeded();
        await page
          .locator('[data-cloud-word][data-original="Tough grader"]')
          .first()
          .waitFor();
        assert(
          await page
            .getByText(t("Sections not loaded", "班次尚未加载"), {
              exact: true,
            })
            .isVisible(),
        );
        assert(
          await page
            .getByText(t("Time TBA", "时间待定"), { exact: true })
            .isVisible(),
        );
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await page.screenshot({
          path: resolve(output, `normal-search-${locale}-${width}.png`),
        });
        await page
          .locator(".course-card")
          .first()
          .screenshot({
            path: resolve(output, `normal-summary-${locale}-${width}.png`),
          });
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
        viewport: [
          window.innerWidth,
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth,
        ],
        outside: [...document.querySelectorAll("body *")]
          .filter(
            (n) =>
              n.getBoundingClientRect().right >
              document.documentElement.clientWidth + 1,
          )
          .map((n) => [
            n.tagName,
            String(n.className).slice(0, 65),
            n.getBoundingClientRect().right,
          ])
          .slice(0, 40),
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
