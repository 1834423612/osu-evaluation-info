import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { normalizeDocument } from "../../src/lib/syllabus/normalize.ts";
import {
  createSavedSyllabus,
  syllabusHasUpdate,
} from "../../src/lib/syllabus/saved.ts";
import { documentFixture, componentId, snapshotId } from "./fixtures.mjs";
import { DEBUG_SESSION_KEY } from "../../src/lib/debug/flags.ts";
import { compareSyllabusRevisions, listSyllabusTextRevisions } from "../../src/lib/syllabus/diff.ts";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.SYLLABUS_TEST_BASE_URL ?? "http://localhost:3000";
const output = process.env.SYLLABUS_TEST_OUTPUT ?? "/tmp/osu-syllabus-qa";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const document = normalizeDocument(
  documentFixture({
    components: Array.from({ length: 14 }, (_, index) => ({
      component_id:
        index === 0
          ? componentId
          : `c69b8e20-e448-435d-bc41-${String(index).padStart(12, "0")}`,
      snapshot_id: snapshotId,
      is_public: true,
      locale: "en-US",
      sort_order: index,
      component_type: "content",
      html: `<div class="component" style="padding:0 24px"><h2 class="component-name app-name-view">${index === 0 ? "Syllabus - Grading" : index === 1 ? "Syllabus - Materials" : index === 2 ? "Syllabus - Schedule" : `Chapter ${index + 1}`}</h2><div class="fr-view">${index < 2 ? "<p>Short single-line information.</p>" : index === 2 ? `<p>Course Schedule by Week</p><table style="width:100%"><tr><th style="width:20%">Week</th><th>Topic</th></tr>${Array.from({ length: 16 }, (_, week) => `<tr><td>${week === 11 ? "12–13" : week + 1}</td><td>Course topic ${week + 1}</td></tr>`).join("")}</table>` : Array.from({ length: 5 }, () => "<p>Full-width course content reaches across the document container, preserving balanced margins and readable typography in every section.</p>").join("")}</div></div>`,
    })),
  }),
  "example123",
);
document.components[0].html +=
  '<p><a href="https://osu.edu/">Official linked resource</a></p>';
const emptyCellTable =
  "<table><tr><th>Optional activity</th><th>Notes</th></tr><tr><td>Independent work</td><td></td></tr></table>";
document.components[2].html += emptyCellTable;
document.components[2].officialHtml += emptyCellTable;
const section = {
  id: "15115",
  classNumber: "15115",
  section: "0010",
  component: "Lecture",
  instructionMode: "In Person",
  enrollmentStatus: "",
  enrollmentTotal: null,
  waitlistTotal: null,
  session: "Full Term",
  sessionCode: "1",
  instructors: [
    { name: "Miranda Holmes", email: "holmes.1@osu.edu" },
    { name: "Alex Teacher", email: "teacher.1@osu.edu" },
  ],
  meetings: [
    {
      days: [0, 2],
      startTime: "10:20",
      endTime: "11:15",
      startDate: null,
      endDate: null,
      location: "Classroom",
    },
  ],
};
const course = {
  id: "1268-ART-2000-COL",
  courseId: "001234",
  subject: "ART",
  subjectName: "Art",
  catalogNumber: "2000",
  title: "Encountering Contemporary Art",
  description: "Course description.",
  creditsMin: 3,
  creditsMax: 3,
  campus: "Columbus",
  campusCode: "COL",
  term: "Autumn 2026",
  termCode: "1268",
  academicCareer: "Undergraduate",
  attributes: [],
  sections: [
    section,
    {
      ...section,
      id: "25478",
      classNumber: "25478",
      section: "0020",
      instructors: [section.instructors[1]],
    },
    {
      ...section,
      id: "99999",
      classNumber: "99999",
      section: "0030",
      instructors: [],
    },
  ],
  sectionsPartial: false,
};
const secondEntry = {
  ...document.entry,
  code: "example124",
  entityId: "bd9e24c8-393c-4c09-a1ef-a72db1b4e2e3",
  classNumber: "25478",
  sectionIdentifier: "25478",
};
const catalog = {
  courses: [course],
  page: 1,
  nextCursor: null,
  hasMore: false,
  totalItems: 1,
  matchedSections: 2,
  totalCourses: 1,
  totalPages: 1,
  capped: false,
  filters: [],
  terms: [{ code: "1268", label: "Autumn 2026" }],
  source: "fixture",
  fetchedAt: new Date().toISOString(),
  evaluationStatus: "unavailable",
};
let activePage;
async function setup(width = 1440, seed = false, locale = "zh") {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
    locale: locale === "zh" ? "zh-CN" : "en-US",
    timezoneId: "Asia/Shanghai",
    hasTouch: width < 700,
    isMobile: width < 700,
    reducedMotion: "reduce",
  });
  const original = {
    data: document,
    source: "official-relay",
    fetchedAt: "2026-11-01T12:00:00Z",
  };
  const saved = createSavedSyllabus(course, section, document.entry, original);
  await context.addInitScript(
    ({ course, seed, saved, locale, debugKey }) => {
      Object.defineProperty(window, "showSaveFilePicker", {
        value: undefined,
        configurable: true,
      });
      if (sessionStorage.getItem("syllabus-fixture")) return;
      sessionStorage.setItem("syllabus-fixture", "1");
      // The mocked authorized session reopens tools in both dev and production builds.
      sessionStorage.setItem(
        debugKey,
        JSON.stringify({ hidden: false, expanded: false }),
      );
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
      localStorage.setItem("course-atlas:saved:v1", JSON.stringify([course]));
      if (seed)
        localStorage.setItem(
          "course-atlas:saved-syllabi:v1",
          JSON.stringify([saved]),
        );
    },
    { course, seed, saved, locale, debugKey: DEBUG_SESSION_KEY },
  );
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    if (process.env.SYLLABUS_REVISIONS_ONLY === "1")
      console.error(error.message);
  });
  let currentDocument = structuredClone(document);
  if (seed) currentDocument.snapshotId = "6edc5037-bd43-4e05-8f95-d08385a3976a";
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin ||
      url.hostname === "assets.bux.osu.edu" ||
      url.pathname.includes("/ui/account-image/")
      ? route.continue()
      : route.abort();
  });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/get-session")
      return route.fulfill({ json: null });
    if (url.pathname.startsWith("/api/debug/"))
      return route.fulfill({
        json: {
          authorized: true,
          configured: true,
          expiresAt: Date.now() + 3600000,
        },
      });
    if (
      url.pathname === "/api/build-info" ||
      url.pathname === "/api/syllabus/assets"
    )
      return route.continue();
    if (url.pathname === "/api/syllabus") {
      const resource = url.searchParams.get("resource");
      return route.fulfill({
        json: {
          data:
            resource === "entries"
              ? [document.entry, secondEntry]
              : resource === "terms" || resource === "references"
                ? []
                : url.searchParams.get("code") === secondEntry.code
                  ? { ...currentDocument, entry: secondEntry }
                  : currentDocument,
          source: "official-relay",
          fetchedAt: new Date().toISOString(),
        },
      });
    }
    if (url.pathname === "/api/catalog")
      return route.fulfill({ json: catalog });
    if (url.pathname === "/api/catalog/course")
      return route.fulfill({
        json: {
          course,
          sourceMode: "official",
          source: "fixture",
          fetchedAt: new Date().toISOString(),
        },
      });
    if (url.pathname === "/api/catalog/facets")
      return route.fulfill({ json: { filters: [] } });
    if (url.pathname === "/api/rmp/summaries") {
      const { courses } = route.request().postDataJSON();
      return route.fulfill({
        json: {
          summaries: Object.fromEntries(
            courses.map((item) => [
              item.id,
              {
                status: "available",
                tags: [
                  {
                    tag:
                      item.usernames?.[0] === "holmes.1"
                        ? "Caring"
                        : "Tough grader",
                    count: 3,
                  },
                ],
                difficulty: 3,
                identityBasis: "verified",
                quality: item.usernames?.[0] === "holmes.1" ? 4.5 : 2.5,
                qualityCount: 3,
                difficultyCount: 3,
                reviewCount: 3,
                matchedInstructorCount: 1,
                requestedInstructorCount: 1,
              },
            ]),
          ),
        },
      });
    }
    if (url.pathname === "/api/evaluations") {
      if (route.request().method() === "POST")
        return route.fulfill({ json: { summaries: {} } });
      return route.fulfill({
        json: {
          status: "available",
          instructors: section.instructors.map((person, index) => ({
            ...person,
            nameDotNumber: index ? "teacher.1" : "holmes.1",
            match: "exact-email",
            metrics: [
              {
                instrument: "SEI",
                score: index ? 2.2 : 4.7,
                responseCount: 20,
              },
              {
                instrument: "SSLE",
                score: index ? 4.6 : 3.2,
                responseCount: 30,
              },
            ],
          })),
        },
      });
    }
    if (url.pathname === "/api/people/lookup") {
      const { term } = route.request().postDataJSON();
      const first = term === "holmes.1";
      return route.fulfill({
        json: {
          status: "available",
          source: "osu-search",
          cache: "source",
          verifiedAt: new Date().toISOString(),
          results: [
            {
              name: first ? "Miranda Holmes" : "Alex Teacher",
              roles: [first ? "lecturer" : "teaching-assistant"],
              appointments: [
                {
                  title: first ? "Lecturer" : "Graduate Teaching Associate",
                  organization: "Art",
                },
              ],
            },
          ],
        },
      });
    }
    return route.fulfill({ json: {} });
  });
  return {
    context,
    page,
    errors,
    setDocument: (value) => {
      currentDocument = value;
    },
  };
}
async function openSyllabusTab(page) {
  await page.getByRole("button", { name: course.title, exact: true }).click();
  await page.getByRole("tab", { name: "教学大纲", exact: true }).click();
}
async function openCourse(page) {
  await page.goto(`${base}/saved`, { waitUntil: "networkidle" });
  await openSyllabusTab(page);
  await page
    .getByRole("radio", { name: "阅读大纲 #15115", exact: true })
    .waitFor();
  await page.locator("[data-syllabus-viewer] iframe").waitFor();
}
// The official preview intentionally disallows scripts. Evaluate each observation
// from Node: frame.waitForFunction cannot rely on sandboxed RAF callbacks.
async function waitForFrameScroll(frame, minimum) {
  const deadline = Date.now() + 15000;
  let top = 0;
  while (Date.now() < deadline) {
    top = await frame.evaluate(() => document.scrollingElement.scrollTop);
    if (top > minimum) return top;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`Expected native iframe scrollTop > ${minimum}; observed ${top}`);
}
async function savedData(page) {
  return page.evaluate(() => {
    const workspace = JSON.parse(
      localStorage.getItem("course-atlas:saved-workspace:v1") ?? "null",
    );
    return JSON.parse(
      workspace?.records?.["course-atlas:saved-syllabi:v1"] ??
        localStorage.getItem("course-atlas:saved-syllabi:v1") ??
        "[]",
    );
  });
}
async function waitForSavedAcknowledgement(page, snapshotId) {
  const deadline = Date.now() + 15000;
  let acknowledgement;
  while (Date.now() < deadline) {
    acknowledgement = (await savedData(page))[0]?.acknowledged;
    if (acknowledgement?.snapshotId === snapshotId) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(
    `Acknowledgement was not persisted: ${JSON.stringify(acknowledgement)}`,
  );
}
try {
  if (process.env.SYLLABUS_REVISIONS_ONLY === "1") {
    for (const width of [1440, 390, 320]) {
      const fixture = await setup(width, true);
      const revisionPage = fixture.page;
      const older = {
        ...document,
        components: [
          {
            ...document.components[0],
            html: "<h2>Grading</h2><p>Exam 40%</p><table><tr><th>Week</th><td>One</td></tr></table>",
          },
        ],
      };
      const newer = {
        ...older,
        modifiedAt: "2026-11-20T10:00:00Z",
        components: [
          {
            ...older.components[0],
            html: "<h2>Grading</h2><p>Exam 50% &amp; project</p><table><tr><th>Week</th><td>One</td></tr></table>",
          },
        ],
      };
      const version = (id, data) => ({
        id: id.repeat(64),
        document: data,
        fetchedAt: data.modifiedAt,
      });
      const metadataOnly = { ...newer, modifiedAt: "2026-11-22T10:00:00Z" };
      const rows = [
        version("a", metadataOnly),
        version("b", newer),
        version("c", older),
        version("d", { ...newer, modifiedAt: "2026-10-20T10:00:00Z" }),
      ];
      const waiting = Promise.withResolvers();
      const trigger = revisionPage.getByRole("button", { name: "内容修改历史", exact: true });
      const comparisons = [];
      const available = new Set();
      const recoveredLists = [];
      const retryList = revisionPage.getByRole("button", { name: "无法检查大纲修改记录，重试" });
      await revisionPage.route("**/api/syllabus/revisions?*", async (route) => {
        const params = new URL(route.request().url()).searchParams;
        if (params.has("before")) {
          const before = rows.find((row) => row.id === params.get("before"));
          const after = rows.find((row) => row.id === params.get("after"));
          comparisons.push([before.id[0], after.id[0]]);
          return route.fulfill({ json: compareSyllabusRevisions(before.document, after.document) });
        }
        assert.equal(params.get("view"), "text");
        await waiting.promise;
        const code = params.get("code");
        if (!available.has(code)) return route.fulfill({ status: 503 });
        recoveredLists.push(code);
        const source = params.get("code") === secondEntry.code ? rows.slice(0, 2) : rows;
        const versions = await listSyllabusTextRevisions((offset, limit) => source.slice(offset, offset + limit));
        return route.fulfill({ json: { versions } });
      });
      await openCourse(revisionPage);
      assert.equal(await trigger.count(), 0, "the unconfirmed history stays hidden");
      waiting.resolve();
      await retryList.waitFor();
      assert.equal(await trigger.count(), 0, "failed history lookup is not evidence of a revision");
      available.add(document.entry.code);
      await retryList.click();
      await revisionPage
        .getByRole("button", { name: "内容修改历史", exact: true })
        .click();
      const dialog = revisionPage.getByRole("dialog", {
        name: "大纲内容修改记录",
      });
      const rendered = dialog.getByRole("region", { name: "文档修改对比" });
      await rendered
        .locator("del")
        .getByText("Exam 40%", { exact: true })
        .waitFor();
      await rendered
        .locator("ins")
        .getByText("Exam 50% & project", { exact: true })
        .waitFor();
      assert.equal(await rendered.locator("table th").innerText(), "Week");
      assert.notEqual(
        await rendered
          .locator("del")
          .first()
          .evaluate((node) => getComputedStyle(node).color),
        await rendered
          .locator("ins")
          .first()
          .evaluate((node) => getComputedStyle(node).color),
        "deletions and insertions have distinct rendered text colors",
      );
      await rendered.focus();
      assert.equal(
        await rendered.evaluate((node) => node === document.activeElement),
        true,
      );
      assert.equal(
        await dialog.evaluate(
          (node) => node.scrollWidth > node.clientWidth + 1,
        ),
        false,
        `history fits ${width}px`,
      );
      await revisionPage.screenshot({
        path: `${output}/revisions-${width}.png`,
        fullPage: true,
      });
      await dialog
        .getByRole("radio", { name: "逐行差异", exact: true })
        .click();
      await dialog.getByRole("region", { name: "逐行修改对比" }).waitFor();
      await dialog.getByRole("combobox", { name: /^旧版本/ }).click();
      await revisionPage.locator(`[data-choice-value="${"d".repeat(64)}"]`).click();
      await dialog.getByRole("region", { name: "逐行修改对比" }).waitFor();
      assert.deepEqual(comparisons, [["c", "a"], ["d", "c"]], "reversions compare different text in chronological order");
      await dialog.getByRole("button", { name: "关闭", exact: true }).last().click();
      const nextHistory = revisionPage.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/syllabus/revisions" && url.searchParams.get("code") === secondEntry.code;
      });
      await revisionPage
        .locator('[data-syllabus-card="example124"]')
        .getByRole("radio")
        .press("Space");
      await nextHistory;
      const recovered = revisionPage.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/syllabus/revisions" && url.searchParams.get("code") === secondEntry.code && response.ok();
      });
      await retryList.waitFor();
      available.add(secondEntry.code);
      await retryList.click();
      await recovered;
      await retryList.waitFor({ state: "detached" });
      await trigger.waitFor({ state: "hidden" });
      assert.deepEqual(recoveredLists, [document.entry.code, secondEntry.code], "both failed list requests recover in the current reader");
      assert.equal(comparisons.length, 2, "metadata-only history never loads a diff");
      assert.equal(fixture.errors.length, 0, fixture.errors.join("\n"));
      await fixture.context.close();
    }
    console.log(
      "Revision history: rendered deletion/insertion, semantic tables, line-mode switch, focus, failed list retry, reversion selection, hidden metadata-only history and responsive widths 1440/390/320 passed",
    );
    await browser.close();
    process.exit(0);
  }
  const desktop = await setup();
  const { page } = desktop;
  await openCourse(page);
  const findSection = page.getByRole("searchbox", { name: "在大纲中查找" });
  await findSection.fill("schdule");
  const headings = page.locator("[data-syllabus-viewer] ol button[title]");
  assert.equal(await headings.count(), 1);
  assert.match(await headings.first().getAttribute("title"), /Schedule/);
  await findSection.fill("Chapter 9");
  assert.equal(await headings.count(), 1);
  await findSection.fill("");
  await page.locator('[data-syllabus-card="example123"] time').waitFor();
  assert.match(
    await page.locator('[data-syllabus-card="example123"] time').innerText(),
    /18:00/,
  ); // fixed OSU time despite Asia/Shanghai
  const first = page.locator('[data-syllabus-card="example123"]');
  const courseBeforeInfo = page.url();
  await page.locator('[data-reference-info="scoring"]').first().click();
  const referenceDrawer = page.locator("[data-reference-drawer]");
  await referenceDrawer.waitFor();
  await referenceDrawer.locator("details > summary").click();
  assert(await referenceDrawer.getByRole("math").isVisible());
  await referenceDrawer
    .getByRole("button", { name: "关闭说明", exact: true })
    .click();
  assert.equal(page.url(), courseBeforeInfo);
  assert(
    await first.isVisible(),
    "Contextual help preserves the open course panel",
  );
  await first
    .getByLabel("Miranda Holmes 的 RMP 评价标签")
    .getByText("Caring", { exact: true })
    .waitFor();
  await first.getByText("讲师", { exact: true }).waitFor();
  await first.getByText("4.70", { exact: true }).waitFor();
  await first.getByText("4.60", { exact: true }).waitFor();
  for (const [person, tone] of [["Miranda Holmes", "positive"], ["Alex Teacher", "caution"]]) {
    const rating = first.getByLabel(person+" 的评分").locator(".dw-score-rmp");
    assert.equal(await rating.getAttribute("data-tone"),tone);
    assert.equal(await rating.evaluate(node=>getComputedStyle(node).color),"rgb(56, 101, 132)");
    assert(await rating.locator(".dw-score-meter i").isVisible());
  }
  const secondCard = page.locator('[data-syllabus-card="example124"]');
  const choices = page.locator("[data-native-syllabus-scroll]");
  const coursePanel = page.locator(".course-detail-panel [data-scroll-panel]");
  await choices.evaluate((node) => {
    node.scrollTop = 0;
  });
  const outerBeforeChoices = await coursePanel.evaluate(
    (node) => node.scrollTop,
  );
  await choices.hover();
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(250);
  assert(
    await choices.evaluate((node) => node.scrollTop > 0),
    "Fast wheel stays in the syllabus choices",
  );
  assert.equal(
    await coursePanel.evaluate((node) => node.scrollTop),
    outerBeforeChoices,
    "Choice scrolling must not also move the outer panel",
  );
  await choices.evaluate((node) => {
    node.scrollTop = 0;
  });
  await secondCard.click({
    position: { x: 20, y: (await secondCard.boundingBox()).height - 12 },
  });
  assert.equal(await secondCard.getAttribute("data-selected"), "true");
  await first.click({
    position: { x: 20, y: (await first.boundingBox()).height - 12 },
  });
  assert.equal(await first.getAttribute("data-selected"), "true");
  const unavailable = page.locator('[data-syllabus-card="unpublished-99999"]');
  assert.equal(await unavailable.getAttribute("data-available"), "false");
  assert.equal(await unavailable.getByRole("radio").isDisabled(), true);
  await page.getByRole("button", { name: "筛选与排序", exact: true }).click();
  await page.getByLabel("最低评分", { exact: true }).click();
  await page.locator('[role="option"][data-choice-value="3.5"]').click();
  assert.equal(await secondCard.getAttribute("data-filter-match"), "false");
  await page.getByLabel("最低评分", { exact: true }).click();
  await page.locator('[role="option"][data-choice-value="4.5"]').click();
  await page.locator("[data-empty-result] img").waitFor();
  await page.getByLabel("最低评分", { exact: true }).click();
  await page.locator('[role="option"][data-choice-value="0"]').click();
  await page.getByLabel("评分来源", { exact: true }).click();
  await page.locator('[role="option"][data-choice-value="SEI"]').click();
  await page.getByLabel("大纲排序", { exact: true }).click();
  await page.locator('[role="option"][data-choice-value="asc"]').click();
  assert.equal(
    await page
      .locator("[data-syllabus-card]")
      .first()
      .getAttribute("data-syllabus-card"),
    "example124",
  );
  await page.getByRole("button", { name: "重置", exact: true }).click();
  await page.getByRole("button", { name: "筛选与排序", exact: true }).click();
  await first
    .getByLabel("Alex Teacher 的 RMP 评价标签")
    .getByText("Tough grader", { exact: true })
    .waitFor();
  await first
    .getByRole("button", { name: "收藏教师 Miranda Holmes", exact: true })
    .click();
  await first
    .locator(
      '[data-syllabus-teacher="Miranda Holmes"] button[aria-pressed="true"]',
    )
    .waitFor({ state: "attached" });
  assert.match(
    await first.locator('[data-syllabus-teacher="Miranda Holmes"]').innerText(),
    /已收藏教师/,
  );
  // Finish the teacher's modal folder choice before interacting with the syllabus.
  await page.getByRole("button", { name: "暂不分类", exact: true }).click();
  await first
    .getByRole("button", { name: "收藏大纲 #15115", exact: true })
    .click();
  await first
    .getByRole("button", { name: "取消收藏大纲 #15115", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "暂不分类", exact: true }).click();
  assert.equal((await savedData(page)).length, 1);
  const tabs = page.getByRole("tablist", { name: "大纲重点", exact: true });
  assert(
    await tabs.evaluate((node) => node.scrollHeight <= node.clientHeight + 1),
  );
  const panel = page.locator(".course-detail-panel [data-scroll-panel]");
  const highlights = page.getByRole("region", {
    name: "大纲速览",
    exact: true,
  });
  await tabs.getByRole("tab", { name: "课程安排", exact: true }).click();
  const long = highlights
    .locator('[data-slot="tabs-content"][data-state="active"] > div')
    .first();
  await long.hover();
  await long.evaluate((node) => {
    node.scrollTop = 50;
  });
  const longBefore = await panel.evaluate((node) => node.scrollTop);
  await page.mouse.wheel(0, 240);
  await page.waitForFunction(
    () =>
      document.querySelector(
        '[aria-label="大纲速览"] [data-state="active"][data-slot="tabs-content"] > div',
      ).scrollTop > 200,
  );
  assert.equal(await panel.evaluate((node) => node.scrollTop), longBefore);
  await page.waitForTimeout(200);
  await long.hover();
  await page.mouse.wheel(0, 40);
  await tabs.getByRole("tab", { name: "考核方式", exact: true }).click();
  const short = highlights
    .locator('[data-slot="tabs-content"][data-state="active"] > div')
    .first();
  await short.hover();
  const before = await panel.evaluate((node) => node.scrollTop);
  await page.mouse.wheel(0, 180);
  await page.waitForFunction(
    (previous) =>
      document.querySelector(".course-detail-panel [data-scroll-panel]")
        .scrollTop >
      previous + 50,
    before,
  );
  const iframe = page.locator("[data-syllabus-viewer] iframe");
  await iframe.scrollIntoViewIfNeeded();
  const frame = await iframe
    .elementHandle()
    .then((handle) => handle.contentFrame());
  await panel.evaluate((node) => {
    node.scrollTop = Math.max(0, node.scrollHeight - node.clientHeight - 120);
  });
  await frame.evaluate(() => {
    document.scrollingElement.scrollTop = 100;
  });
  const previewBox = await iframe.boundingBox();
  await page.mouse.move(
    previewBox.x + previewBox.width / 2,
    Math.min(850, previewBox.y + 160),
  );
  // Finish the preceding outer-panel wheel gesture before starting one in the frame.
  await page.waitForTimeout(200);
  const previewBefore = await panel.evaluate((node) => node.scrollTop);
  await page.mouse.wheel(0, 240);
  const firstFrameScroll = await waitForFrameScroll(frame, 300);
  assert.equal(await panel.evaluate((node) => node.scrollTop), previewBefore);
  await page.waitForTimeout(200);
  await page.mouse.wheel(0, 40);
  const secondFrameScroll = await waitForFrameScroll(frame, 340);
  console.log(
    `Iframe native wheel: 100 -> ${firstFrameScroll} -> ${secondFrameScroll}; outer panel stays at ${previewBefore}`,
  );
  await page.waitForTimeout(200);
  await panel.evaluate((node) => {
    node.scrollTop = Math.max(0, node.scrollHeight - node.clientHeight - 100);
  });
  await frame.evaluate(() => {
    document.scrollingElement.scrollTop =
      document.scrollingElement.scrollHeight;
  });
  const box = await iframe.boundingBox();
  await page.mouse.move(box.x + box.width / 2, Math.min(850, box.y + 160));
  const atBoundary = await panel.evaluate((node) => node.scrollTop);
  await page.mouse.wheel(0, 140);
  await page.waitForFunction(
    (previous) =>
      document.querySelector(".course-detail-panel [data-scroll-panel]")
        .scrollTop >
      previous + 20,
    atBoundary,
  );
  await page.getByRole("radio", { name: "清爽阅读", exact: true }).click();
  const reading = page.getByRole("region", {
    name: "清爽阅读正文",
    exact: true,
  });
  await reading.hover();
  await reading.evaluate((node) => {
    node.scrollTop = 0;
  });
  const readingBefore = await panel.evaluate((node) => node.scrollTop);
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(
    (previous) =>
      document.querySelector(".course-detail-panel [data-scroll-panel]")
        .scrollTop <
      previous - 20,
    readingBefore,
  );
  await page.getByRole("radio", { name: "官方版式", exact: true }).click();
  // Dev tools must stay clickable and keyboard-focusable while the course modal is open.
  await page
    .locator("[data-debug-tools]")
    .getByRole("button", { name: "DEV", exact: true })
    .click();
  await page
    .locator("[data-debug-tools]")
    .getByText("教学大纲与滚动", { exact: true })
    .waitFor();
  const diagnostic = page
    .locator("[data-debug-tools]")
    .getByRole("button", { name: "导出滚动诊断", exact: true });
  await diagnostic.focus();
  assert(await diagnostic.evaluate((node) => document.activeElement === node));
  const diagnosticDownload = page.waitForEvent("download");
  await diagnostic.click();
  await (await diagnosticDownload).saveAs(`${output}/scroll.json`);
  const delay = page.getByRole("combobox", { name: "请求延迟", exact: true });
  await delay.click();
  await page.getByRole("option", { name: "800 ms", exact: true }).click();
  assert((await delay.innerText()).includes("800 ms"));
  await delay.click();
  await page.getByRole("option", { name: "0 ms", exact: true }).click();

  await page
    .locator("[data-debug-tools]")
    .getByRole("button", { name: "DEV", exact: true })
    .click();
  await panel.evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  await page.getByRole("button", { name: "关闭课程详情", exact: true }).click();
  await page.goto(`${base}/saved`, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: /大纲/ }).click();
  await page.locator('[data-open-syllabus="example123"]').click();
  assert.equal(new URL(page.url()).pathname, "/saved");
  await page.locator("[data-syllabus-viewer]").waitFor();
  const download = page.waitForEvent("download", { timeout: 90000 });
  await page.getByRole("button", { name: "下载 PDF", exact: true }).click();
  await (await download).saveAs(`${output}/fixture.pdf`);
  assert.equal(desktop.errors.length, 0, desktop.errors.join("\n"));
  console.log(
    "Desktop: native/iframe scroll chaining, tab geometry, teacher attribution, favorites, direct reading, dev tools and PDF passed",
  );
  await desktop.context.close();

  for (const width of [390, 768, 1440]) {
    const view = await setup(width);
    await openCourse(view.page);
    await view.page.locator('[data-syllabus-card="example123"] time').waitFor();
    await view.page
      .getByRole("button", { name: "筛选与排序", exact: true })
      .click();
    await view.page.screenshot({
      path: `${output}/picker-${width}.png`,
      fullPage: false,
    });
    await view.page.locator('[data-reference-info="scoring"]').first().click();
    await view.page.locator("[data-reference-drawer]").waitFor();
    await view.page.screenshot({
      path: `${output}/info-drawer-${width}.png`,
      fullPage: false,
    });
    await view.page
      .locator("[data-reference-drawer]")
      .getByRole("button", { name: "关闭说明", exact: true })
      .click();
    assert(
      await view.page.locator('[data-syllabus-card="example123"]').isVisible(),
    );
    assert.equal(
      await view.page
        .getByRole("button", { name: "筛选与排序", exact: true })
        .getAttribute("aria-expanded"),
      "true",
      "Help keeps the filter state",
    );
    assert(
      await view.page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    for (const person of ["Miranda Holmes", "Alex Teacher"]) {
      const teacher = view.page.locator(
        `[data-syllabus-card="example123"] [data-syllabus-teacher="${person}"]`,
      );
      assert(
        await teacher
          .getByRole("button", { name: `收藏教师 ${person}`, exact: true })
          .isVisible(),
      );
      assert(
        await teacher
          .getByLabel(`${person} 的评分`, { exact: true })
          .evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
      );
    }
    const quickReference = view.page.getByRole("region", { name: "大纲速览", exact: true });
    const title = quickReference.getByRole("heading", { name: "大纲速览", exact: true });
    const action = quickReference.getByRole("button", { name: "翻译此分区", exact: true });
    for (const tab of ["考核方式", "课程安排"]) {
      await quickReference.getByRole("tab", { name: tab, exact: true }).click();
      await action.waitFor();
      const [titleBox, actionBox] = await Promise.all([title.boundingBox(), action.boundingBox()]);
      assert(titleBox && actionBox);
      assert(actionBox.x >= titleBox.x + titleBox.width - 1, "The section action sits beside the heading");
      assert(Math.abs(titleBox.y + titleBox.height / 2 - actionBox.y - actionBox.height / 2) <= 2, "The heading and translation action share a row");
      assert(await action.evaluate((button) =>
        document.getElementById(button.getAttribute("aria-controls"))?.closest('[role="tabpanel"]')?.dataset.state === "active",
      ), "The action controls the selected section");
    }
    const timeline = quickReference.locator("[data-schedule-timeline]");
    const spacing = await timeline.evaluate((list) => {
      const note = list.parentElement.querySelector("p");
      const badges = [...list.children].map((row) => row.firstElementChild);
      const range = document.createRange();
      range.selectNodeContents(badges.find((badge) => badge.textContent === "第 12–13 周"));
      return {
        noteGap: badges[0].getBoundingClientRect().top - note.getBoundingClientRect().bottom,
        labelLines: new Set([...range.getClientRects()].map((rect) => rect.top)).size,
        badgeGaps: badges.slice(1).map((badge, i) =>
          badge.getBoundingClientRect().top - badges[i].getBoundingClientRect().bottom,
        ),
      };
    });
    assert(spacing.noteGap >= 12 && spacing.labelLines === 1 && spacing.badgeGaps.every((gap) => gap >= 8),
      JSON.stringify(spacing));
    assert.equal(view.errors.length, 0, view.errors.join("\n"));
    await view.context.close();
  }

  for (const width of [390, 1440]) {
    const mobile = await setup(width, true);
    const { page } = mobile;
    await page.goto(`${base}/saved`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: /大纲/ }).click();
    await page
      .locator('[data-saved-syllabus="example123"]')
      .getByText("来源版本更新", { exact: true })
      .waitFor();
    assert(syllabusHasUpdate((await savedData(page))[0]));
    const updateDot = page.locator('[data-nav-group="personal"]').getByRole("status", {
      name: "1 份大纲有更新",
    });
    const dot = await updateDot.boundingBox();
    assert(dot && dot.width === 7 && dot.height === dot.width, "the update dot is visible and square-sized");
    const card = page.locator('[data-saved-syllabus="example123"]');
    assert.match(
      await card
        .getByRole("link", { name: /班次 #15115/ })
        .getAttribute("href"),
      /focusSection=15115/,
    );
    assert.match(
      await card.getByRole("link", { name: "课程详情" }).getAttribute("href"),
      new RegExp(`course=${course.id}`),
    );
    await page.locator('[data-open-syllabus="example123"]').click();
    await page
      .getByRole("button", { name: "暂时保留提醒", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "关闭", exact: true })
      .click();
    assert(syllabusHasUpdate((await savedData(page))[0]));
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("tab", { name: /大纲/ }).click();
    await page.locator('[data-open-syllabus="example123"]').click();
    await page.getByRole("button", { name: "标为已读", exact: true }).click();
    await waitForSavedAcknowledgement(
      page,
      "6edc5037-bd43-4e05-8f95-d08385a3976a",
    );
    assert.equal(syllabusHasUpdate((await savedData(page))[0]), false);
    await updateDot.waitFor({ state: "detached" });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: `${output}/saved-${width}.png`,
      fullPage: true,
    });
    if (width === 390) {
      await page
        .getByRole("dialog")
        .last()
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await page.getByRole("tab", { name: /^课程/ }).click();
      await openSyllabusTab(page);
      const outer = page.locator(".course-detail-drawer [data-scroll-panel]");
      const iframe = page.locator("[data-syllabus-viewer] iframe");
      await iframe.scrollIntoViewIfNeeded();
      const frame = await iframe
        .elementHandle()
        .then((handle) => handle.contentFrame());
      await frame.evaluate(() => {
        document.scrollingElement.scrollTop = 0;
      });
      const box = await iframe.boundingBox();
      const x = box.x + box.width / 2,
        y = Math.max(box.y + 30, Math.min(800, box.y + box.height / 2));
      const before = await outer.evaluate((node) => node.scrollTop);
      const touch = await mobile.context.newCDPSession(page);
      await frame.evaluate(() => {
        document.scrollingElement.scrollTop = 200;
      });
      const innerStart = await frame.evaluate(
        () => document.scrollingElement.scrollTop,
      );
      const outerStart = await outer.evaluate((node) => node.scrollTop);
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let offset = 15; offset <= 120; offset += 15)
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y - offset }],
        });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForTimeout(650);
      assert(
        (await frame.evaluate(() => document.scrollingElement.scrollTop)) >
          innerStart + 30,
        "Fast swipes read the syllabus",
      );
      assert.equal(
        await outer.evaluate((node) => node.scrollTop),
        outerStart,
        "Fast reading must not also move the panel",
      );
      await frame.evaluate(() => {
        document.scrollingElement.scrollTop = 0;
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let offset = 10; offset <= 90; offset += 10)
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y + offset }],
        });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForFunction(
        (previous) =>
          document.querySelector(".course-detail-drawer [data-scroll-panel]")
            .scrollTop <
          previous - 20,
        before,
      );
      await touch.detach();
      await page.goto(base, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^筛选(?:\s*\(\d+\))?$/ }).click();
      await page
        .locator("[data-debug-tools]")
        .getByRole("button", { name: "DEV", exact: true })
        .click();
      const layoutSwitch = page
        .locator("[data-debug-tools]")
        .getByRole("checkbox", { name: "显示布局边界", exact: true });
      await layoutSwitch.focus();
      assert(
        await layoutSwitch.evaluate((node) => document.activeElement === node),
      );
      await page
        .locator("[data-debug-tools]")
        .getByRole("button", { name: "DEV", exact: true })
        .click();
      await page.goto(`${base}/methodology`, { waitUntil: "networkidle" });
      await page
        .locator("[data-debug-tools]")
        .getByRole("button", { name: "DEV", exact: true })
        .click();
      await page
        .locator("[data-debug-tools]")
        .getByText("教学大纲与滚动", { exact: true })
        .waitFor();
      console.log(
        "390px: real touch gestures chain from the iframe into the mobile course drawer",
      );
    }
    assert.equal(mobile.errors.length, 0, mobile.errors.join("\n"));
    console.log(
      `${width}px: update alert survives open/close/reload, explicit acknowledgement and destinations passed`,
    );
    await mobile.context.close();
  }
  const empty = await setup(390);
  await empty.page.goto(`${base}/saved`, { waitUntil: "networkidle" });
  await empty.page.getByRole("tab", { name: /^班次/ }).click();
  const expression = empty.page.locator(
    "[data-empty-result] [data-mascot-expression]",
  );
  await expression.waitFor();
  const previousExpression = await expression.getAttribute(
    "data-mascot-expression",
  );
  await empty.page.getByRole("tab", { name: /^课程/ }).click();
  await empty.page.getByRole("tab", { name: /^班次/ }).click();
  await expression.waitFor();
  assert.notEqual(
    await expression.getAttribute("data-mascot-expression"),
    previousExpression,
  );
  await empty.page.getByRole("tab", { name: /^课程/ }).click();
  await empty.page.route("**/api/syllabus?*", (route) =>
    new URL(route.request().url()).searchParams.get("resource") === "entries"
      ? route.fulfill({
          json: {
            data: [],
            source: "official-relay",
            fetchedAt: new Date().toISOString(),
          },
        })
      : route.fallback(),
  );
  await openSyllabusTab(empty.page);
  await empty.page
    .locator("[data-syllabus-reader] [data-empty-result] img")
    .waitFor();
  assert.equal(
    await empty.page
      .locator('[data-syllabus-card][data-available="false"]')
      .count(),
    3,
  );
  assert.equal(
    await empty.page
      .locator('[data-syllabus-reader] [role="radio"]:enabled')
      .count(),
    0,
  );
  assert.equal(empty.errors.length, 0, empty.errors.join("\n"));
  const feedback = empty.page.locator(
    '[data-empty-result][data-layout="stack"]',
  );
  await feedback.scrollIntoViewIfNeeded();
  const mascot = await feedback.locator("img").boundingBox();
  const message = await feedback.locator("div").last().boundingBox();
  assert(
    mascot.width <= 64 && mascot.y + mascot.height <= message.y,
    "Missing syllabus illustration sits above the message",
  );
  await empty.page.screenshot({ path: `${output}/unpublished-390.png` });
  await empty.context.close();
  console.log(
    "Empty results: expressions rotate on re-entry and unpublished sections remain visible without readable documents",
  );
  const preferences = await setup();
  const translatedTexts = [];
  await preferences.context.addInitScript(() => {
    localStorage.setItem("course-atlas:translation-auto:v1", "true");
    localStorage.setItem("course-atlas:translation-model:v1", "ollama");
  });
  await preferences.page.route("**/api/translate", async (route) => {
    const body = route.request().postDataJSON();
    translatedTexts.push(...body.items.map((item) => item.text));
    return route.fulfill({
      json: {
        version: 1,
        results: body.items.map((item) => ({
          id: item.id,
          target: item.target,
          status: "translated",
          translation: item.text === "Caring" ? "关心学生" : "课程描述译文",
          provider: "ollama",
          cache: "miss",
          durationMs: 5,
        })),
      },
    });
  });
  const prefPage = preferences.page;
  // The catalog card owns the description and word cloud. Saved rows open a drawer.
  await prefPage.route("**/api/catalog/search**", (route) =>
    route.fulfill({ json: catalog }),
  );
  await prefPage.goto(`${base}/?term=1268&campus=col`, { waitUntil: "networkidle" });
  await prefPage.getByText("课程描述译文", { exact: true }).waitFor();
  const cloud = prefPage.locator("[data-rmp-cloud]").first();
  await cloud.locator('[data-cloud-word][data-original="Caring"]').waitFor();
  assert.equal(await cloud.getAttribute("data-translated"), null);
  assert.equal(translatedTexts.includes("Caring"), false);
  await prefPage.locator("[data-translation-settings]").first().click();
  const preference = prefPage.getByRole("menuitemcheckbox", {
    name: "默认翻译词云",
    exact: true,
  });
  assert.equal(await preference.getAttribute("aria-checked"), "false");
  await preference.click();
  await prefPage.waitForFunction(
    () =>
      document
        .querySelector("[data-rmp-cloud]")
        ?.getAttribute("data-translated") === "true",
  );
  assert.equal(
    await prefPage.evaluate(() =>
      localStorage.getItem("course-atlas:translation-word-cloud-auto:v1"),
    ),
    "true",
  );
  await prefPage.reload({ waitUntil: "networkidle" });
  await prefPage.locator("[data-translation-settings]").first().click();
  assert.equal(
    await prefPage
      .getByRole("menuitemcheckbox", { name: "默认翻译词云", exact: true })
      .getAttribute("aria-checked"),
    "true",
  );
  await prefPage
    .getByRole("menuitemcheckbox", { name: "默认翻译词云", exact: true })
    .click();
  assert.equal(await cloud.getAttribute("data-translated"), null);
  await cloud.getByRole("button", { name: "翻译词云", exact: true }).click();
  await prefPage.waitForFunction(
    () =>
      document
        .querySelector("[data-rmp-cloud]")
        ?.getAttribute("data-translated") === "true",
  );
  assert.equal(
    await prefPage.evaluate(() =>
      localStorage.getItem("course-atlas:translation-word-cloud-auto:v1"),
    ),
    "false",
  );
  assert.equal(
    await prefPage.evaluate(() =>
      localStorage.getItem("course-atlas:translation-auto:v1"),
    ),
    "true",
  );
  await prefPage.locator("[data-translation-settings]").first().click();
  await prefPage
    .getByRole("menuitemcheckbox", { name: "默认翻译词云", exact: true })
    .click();
  await prefPage.waitForFunction(
    () =>
      document
        .querySelector("[data-rmp-cloud]")
        ?.getAttribute("data-translated") === "true",
  );
  assert.equal(await cloud.getAttribute("data-translated"), "true");
  await prefPage.locator("[data-translation-settings]").first().click();
  await prefPage
    .getByRole("menuitemcheckbox", { name: "默认翻译词云", exact: true })
    .click();
  await prefPage.waitForFunction(
    () =>
      document
        .querySelector("[data-rmp-cloud]")
        ?.getAttribute("data-translated") === "true",
  );
  assert.equal(await cloud.getAttribute("data-translated"), "true");
  assert.equal(preferences.errors.length, 0, preferences.errors.join("\n"));
  await cloud.getByRole("button", { name: "显示原文", exact: true }).click();
  await cloud.getByRole("button", { name: "翻译词云", exact: true }).waitFor();
  assert.equal(await cloud.getAttribute("data-translated"), null);
  await prefPage.locator("[data-translation-settings]").first().click();
  await prefPage
    .getByRole("menuitemcheckbox", { name: "默认翻译词云", exact: true })
    .click();
  await prefPage.waitForFunction(
    () =>
      document
        .querySelector("[data-rmp-cloud]")
        ?.getAttribute("data-translated") === "true",
  );
  await prefPage.locator("[data-translation-settings]").first().click();
  await prefPage
    .getByRole("menuitemcheckbox", { name: "默认翻译词云", exact: true })
    .click();
  await cloud.getByRole("button", { name: "翻译词云", exact: true }).waitFor();
  assert.equal(
    await cloud.getAttribute("data-translated"),
    null,
    "auto redisplay of hidden cached words still follows the auto preference",
  );
  console.log(
    "Translation: legacy text-auto keeps clouds off; explicit cloud opt-in persists and manual translation remains independent",
  );
  await preferences.context.close();
  if (process.env.SYLLABUS_DOCUMENT_FILE) {
    const live = await setup(1440, true);
    const official = JSON.parse(
      await readFile(process.env.SYLLABUS_DOCUMENT_FILE, "utf8"),
    );
    live.setDocument({
      ...(official.data ?? official),
      entry: document.entry,
    });
    await live.page.goto(`${base}/saved`, { waitUntil: "networkidle" });
    await live.page.getByRole("tab", { name: /大纲/ }).click();
    await live.page.locator('[data-open-syllabus="example123"]').click();
    await live.page.locator("[data-syllabus-viewer]").waitFor();
    const downloaded = live.page.waitForEvent("download", { timeout: 90000 });
    await live.page
      .getByRole("button", { name: "下载 PDF", exact: true })
      .click();
    const file = await Promise.race([
      downloaded,
      live.page
        .getByRole("alert")
        .waitFor({ timeout: 90000 })
        .then(async () => {
          throw new Error(await live.page.getByRole("alert").innerText());
        }),
    ]);
    await file.saveAs(`${output}/official-content.pdf`);
    await live.page.locator("[data-syllabus-viewer]").scrollIntoViewIfNeeded();
    await live.page.screenshot({
      path: `${output}/official-preview.png`,
      fullPage: true,
    });
    assert.equal(live.errors.length, 0, live.errors.join("\n"));
    await live.context.close();
    console.log(
      "Official content: published HTML, fonts, image and tables exported successfully",
    );
  }
  console.log(`Screenshots and PDF: ${output}`);
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    await activePage
      .screenshot({ path: `${output}/failure.png`, fullPage: true })
      .catch(() => {});
    console.error((await activePage.locator("body").innerText()).slice(-4000));
  }
  throw error;
} finally {
  await browser.close();
}
