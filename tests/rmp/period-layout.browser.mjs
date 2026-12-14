import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.RMP_TEST_BASE_URL ?? "http://localhost:3000";
const output = process.env.RMP_TEST_OUTPUT ?? "/tmp/osu-rmp-period-layout";
await mkdir(output, { recursive: true });
const names = {
  current: "Alexandria Charlotte Montgomery-Sutherland",
  pending: "Jordan Ellis",
  historical: "Taylor Morgan",
  past: "Elliot Past",
};
const usernames = {
  current: "montgomery-sutherland.123456",
  historical: "morgan-long-family-name.123456",
  past: "past.45",
};
const review = (id) => ({
  id: `${id}01`,
  date: "2026-11-01",
  quality: 4.5,
  helpfulness: 4,
  clarity: 5,
  difficulty: 2,
  wouldTakeAgain: true,
  comment:
    "Clear explanations and useful feedback. Weekly assignments helped me understand the course.",
  tags: ["Gives good feedback", "Accessible outside class"],
  grade: "A-",
  attendance: "mandatory",
  textbook: "5",
  online: false,
  forCredit: true,
  thumbsUp: 125,
  thumbsDown: 8,
  teacherReply: null,
});
const profile = (id, name, username, association) => ({
  professorId: id,
  name,
  nameDotNumber: username,
  association,
  profileUrl: `https://www.ratemyprofessors.com/professor/${id}`,
  reviewCount: 1,
  recentReviewCount: 1,
  recentQuality: 4.5,
  recentDifficulty: 2,
  recentQualityCount: 1,
  recentDifficultyCount: 1,
  historicalQuality: 4.5,
  historicalQualityCount: 1,
  historicalDifficulty: 2,
  historicalDifficultyCount: 1,
  latestReviewDate: "2026-11-01",
  reviews: [review(id)],
  topTags: [
    { tag: "Accessible outside the classroom and office hours", count: 12 },
    { tag: "Caring", count: 7 },
    { tag: "Lots of homework", count: 6 },
  ],
});
const instructors = [
  profile("1001", names.current, usernames.current, "verified"),
  {
    ...profile("1002", names.pending, null, "unconfirmed"),
    recentQuality: null,
    recentQualityCount: 0,
    recentReviewCount: 0,
    historicalQuality: 4.6,
  },
  profile("1003", names.historical, usernames.historical, "unconfirmed"),
  profile("1004", names.past, usernames.past, "verified"),
];
instructors[0] = {
  ...instructors[0],
  reviewCount: 18,
  recentReviewCount: 18,
  recentQualityCount: 18,
  reviews: Array.from({ length: 3 }, (_, i) => ({
    ...review("1001"),
    id: `1001${i}`,
  })),
};
const course = {
  id: "1272-MATH-1131-MNS",
  courseId: "001234",
  subject: "MATH",
  subjectName: "Mathematics",
  catalogNumber: "1131",
  title: "Calculus for Business",
  description: "Business calculus.",
  creditsMin: 5,
  creditsMax: 5,
  campus: "Mansfield",
  campusCode: "MNS",
  term: "Spring 2027",
  termCode: "1272",
  academicCareer: "Undergraduate",
  attributes: [],
  sectionsPartial: false,
  sections: [
    {
      id: "12345",
      classNumber: "12345",
      section: "0010",
      component: "Lecture",
      instructionMode: "In Person",
      enrollmentStatus: "",
      enrollmentTotal: null,
      waitlistTotal: null,
      session: "Full Term",
      sessionCode: "1",
      meetings: [],
      instructors: [
        { name: names.current, email: `${usernames.current}@osu.edu` },
        { name: names.pending, email: null },
      ],
    },
  ],
};
course.sections[0].instructors.push({
  name: "Professor Only",
  email: "only.2@osu.edu",
});
const wideProfile = {
  id: "1001",
  username: usernames.current,
  name: names.current,
  department: "Mathematics",
  campuses: ["MNS"],
  active: true,
  quality: 3.2,
  difficulty: 3.7,
  wouldTakeAgain: 55,
  sourceReviewCount: 67,
  courses: [{ code: "MATH 2100", count: 24, quality: 4.7, difficulty: 3.3 }],
};
const summary = {
  rosterProfiles: [
    wideProfile,
    {
      ...wideProfile,
      id: "2001",
      username: "only.2",
      name: "Professor Only",
      campuses: ["COL"],
      sourceReviewCount: 42,
    },
    {
      ...wideProfile,
      id: "2002",
      username: "only.2",
      name: "Professor Only",
      campuses: ["MNS"],
      active: false,
      wouldTakeAgain: null,
    },
  ],
  status: "available",
  instructors,
  requestedInstructorCount: 1,
  matchedInstructorCount: 2,
  recentSince: "2024-11-13",
  refreshedAt: "2026-11-13T12:00:00Z",
};
const metric = {
  instrument: "SEI",
  score: 4.3,
  unadjustedScore: 4.2,
  responseCount: 180,
  invitedCount: 220,
  responseRate: 81.8,
  sectionCount: 8,
  termCount: 4,
  firstTerm: "Spring 2023",
  lastTerm: "Spring 2025",
  lastTermSortKey: 202501,
  weightedResponseCount: 90,
  confidence: "high",
  recommendation: "positive",
  trend: Array.from({ length: 4 }, (_, i) => ({
    term: `Spring ${2022 + i}`,
    sortKey: (2022 + i) * 100 + 1,
    score: 3.7 + i * 0.2,
    responses: 45,
    sections: 2,
    responseRate: 80,
  })),
};
const evaluations = {
  status: "available",
  primary: metric,
  metrics: [metric],
  instructors: [
    {
      name: names.current,
      email: `${usernames.current}@osu.edu`,
      nameDotNumber: usernames.current,
      currentlyListed: true,
      match: "exact-email",
      primary: { ...metric, score: 4.81 },
      metrics: [{ ...metric, score: 4.81 }],
    },
  ],
  source: {
    provider: "OSU",
    url: "https://osu.edu/",
    mode: "postgres",
    importedAt: "2026-11-01T00:00:00Z",
    latestTerm: "Spring 2025",
    coverage: "2022–2025",
  },
  methodologyVersion: "response-decay-v1",
};
course.evaluation = evaluations;
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
let active;
async function geometry(card) {
  const result = await card.evaluate((el) => {
    const rect = (node) => node.getBoundingClientRect();
    const overlaps = (nodes) => {
      const boxes = [...nodes].map(rect).filter((r) => r.width && r.height);
      return boxes.some((a, i) =>
        boxes
          .slice(i + 1)
          .some(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
          ),
      );
    };
    const status = el.querySelector("[data-rmp-identity-status]");
    const heading = el.querySelector("[data-rmp-heading]");
    const toggle = el.querySelector("[data-rmp-summary-toggle]");
    const tags = el.querySelector("ul");
    return {
      statusOverlap: overlaps(status.children),
      headingOverlap: overlaps(heading.children),
      summaryOverlap: overlaps(toggle.children),
      overflow: el.scrollWidth > el.clientWidth + 1,
      tagIndent: tags ? Math.abs(rect(tags).left - rect(heading).left) : 0,
    };
  });
  assert.equal(result.statusOverlap, false);
  assert.equal(result.headingOverlap, false);
  assert.equal(result.summaryOverlap, false);
  assert.equal(result.overflow, false);
  assert(result.tagIndent < 1);
}
try {
  for (const locale of process.env.RMP_TEST_LOCALE
    ? [process.env.RMP_TEST_LOCALE]
    : ["zh", "en"]) {
    for (const width of process.env.RMP_TEST_WIDTH
      ? [Number(process.env.RMP_TEST_WIDTH)]
      : [320, 390, 480, 768, 1024, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        isMobile: width <= 800,
        hasTouch: width <= 800,
        reducedMotion: "reduce",
        permissions: ["clipboard-read", "clipboard-write"],
      });
      await context.addInitScript(
        ({ course, locale }) => {
          localStorage.setItem("course-atlas:locale:v1", locale);
          localStorage.setItem("course-atlas:translation-guide:v1", "done");
          localStorage.setItem(
            "course-atlas:saved:v1",
            JSON.stringify([course]),
          );
        },
        { course, locale },
      );
      const page = await context.newPage();
      active = page;
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      let noCourseReviews = false;
      let previewRequests = 0;
      let previewOffline = true;
      await page.route("**/api/**", (route) => {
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
        if (url.pathname === "/api/rmp/professors/1001") {
          assert.equal(url.searchParams.get("preview"), "1");
          previewRequests++;
          if (previewOffline)
            return route.fulfill({
              status: 503,
              json: { error: "Unavailable" },
            });
          return route.fulfill({
            json: {
              total: 24,
              reviews: [
                {
                  ...review("51"),
                  course: url.searchParams.get("course") ?? "MATH 2100",
                  active: true,
                  comment: "Distinct cross-course feedback.",
                },
                {
                  ...review("52"),
                  course: url.searchParams.get("course") ?? "MATH 1151",
                  active: false,
                  comment: "Earlier saved review.",
                },
              ],
            },
          });
        }
        if (url.pathname === "/api/rmp/course")
          return route.fulfill({
            json: noCourseReviews
              ? { ...summary, status: "no-data", instructors: [] }
              : summary,
          });
        if (url.pathname === "/api/catalog/course")
          return route.fulfill({
            json: {
              course,
              sourceMode: "official",
              complete: true,
              fetchedAt: new Date().toISOString(),
              source: "fixture",
            },
          });
        if (url.pathname === "/api/people/evidence")
          return route.fulfill({ json: { entries: [], nextOffset: null } });
        if (url.pathname === "/api/people/lookup") {
          const term = route.request().postDataJSON().term;
          const key = Object.keys(usernames).find(
            (key) => usernames[key] === term,
          );
          return route.fulfill({
            json: {
              status: "available",
              source: "osu-search",
              cache: "source",
              verifiedAt: new Date().toISOString(),
              results: key
                ? [
                    {
                      name: names[key],
                      roles: ["professor"],
                      appointments: [
                        {
                          title: "Professor and Academic Program Coordinator",
                          organization: "Mathematics",
                        },
                      ],
                    },
                  ]
                : [],
            },
          });
        }
        if (url.pathname === "/api/evaluations")
          return route.fulfill({
            json:
              route.request().method() === "POST"
                ? { summaries: { [course.id]: evaluations } }
                : evaluations,
          });
        if (url.pathname === "/api/rmp/summaries")
          return route.fulfill({ json: { summaries: {} } });
        if (url.pathname === "/api/rmp/course/reviews") {
          assert.equal(url.searchParams.get("professor"), "1001");
          assert.equal(url.searchParams.get("period"), "recent");
          const offset = Number(url.searchParams.get("offset") ?? 0);
          return route.fulfill({
            json: {
              reviews: Array.from({ length: 6 }, (_, i) => ({
                ...review("1001"),
                id: `1001${offset + i}`,
                comment: "Clear explanations and useful feedback. ".repeat(5),
              })),
              total: 18,
              nextOffset: offset < 12 ? offset + 6 : null,
            },
          });
        }
        if (url.pathname === "/api/syllabus")
          return route.fulfill({
            json: {
              data: [],
              source: "official-relay",
              fetchedAt: new Date().toISOString(),
            },
          });
        if (url.pathname === "/api/instructors/photo")
          return route.fulfill({ status: 404, body: "" });
        if (url.pathname === "/api/build-info") return route.continue();
        return route.fulfill({
          json: {
            status: "no-data",
            instructors: [],
            metrics: [],
            primary: null,
            results: [],
            source: {},
          },
        });
      });
      await page.goto(base + "/saved", { waitUntil: "networkidle" });
      await page.locator('[data-analytics-action="course_open"]').click();
      await page
        .getByRole("tab", {
          name: locale === "zh" ? "教学评价与趋势" : "Evaluations & trends",
          exact: true,
        })
        .click();
      const outer = page.locator("[role=dialog] .course-details");
      const chart = page.locator("[data-trend-chart]").first();
      await chart.waitFor();
      const courseSummary = page.locator("[data-official-course-summary]");
      assert((await courseSummary.innerText()).includes("4.30"));
      assert.equal(await courseSummary.getAttribute("data-score-tone"), "high");
      assert.equal(await courseSummary.locator("[data-score-tone=high]").count(), 1);
      const source = page.getByText(locale === "zh" ? "来源：OSU SEI & SSLE Scores Data" : "Source: OSU SEI & SSLE Scores Data", { exact: true });
      await source.waitFor();
      assert.equal(await source.locator("a").count(), 0);
      const termValues = courseSummary.getByRole("button", { name: locale === "zh" ? "查看各学期准确数据" : "View exact term values" });
      await termValues.click();
      const termTable = courseSummary.getByRole("table");
      assert.equal(await termTable.locator("tbody tr").count(), metric.trend.length);
      await termValues.click();
      const teacherRow = page.locator("[data-evaluation-instructors]").first();
      const teacherButton = teacherRow.getByRole("button", { name: /official evaluation trends|官方评价趋势/ });
      assert((await teacherRow.innerText()).includes("4.81"));
      assert.equal(await teacherRow.locator("svg[aria-label*=SEI]").count(), 1);
      await teacherButton.click();
      await page.locator("[data-official-instructor]").waitFor();
      assert.equal(await courseSummary.count(), 0);
      assert.equal(await teacherRow.count(), 0);
      assert((await page.locator("[data-official-instructor]").innerText()).includes("4.81"));
      assert.equal(new URL(page.url()).searchParams.get("ratingInstructor"), usernames.current);
      const detailUrl = page.url();
      await page.goBack();
      await teacherRow.waitFor();
      assert.equal(new URL(page.url()).searchParams.get("ratingInstructor"), null);
      await page.goForward();
      await page.locator("[data-official-instructor]").waitFor();
      assert.equal(page.url(), detailUrl);
      if (width === 390) {
        await page.reload();
        await page.locator("[data-official-instructor]").getByText("4.81", { exact: false }).first().waitFor();
        assert.equal(await teacherRow.count(), 0);
      }
      await chart.locator("[data-trend-point]").first().focus();
      await chart.locator("[data-trend-tooltip]").waitFor();
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await chart
          .locator("[data-trend-point]:focus")
          .getAttribute("data-trend-point"),
        "1",
      );
      await page.keyboard.press("Escape");
      await page.getByRole("navigation", { name: /Evaluation navigation|教学评价导航/ }).getByRole("button").click();
      await teacherRow.waitFor();
      assert.equal(new URL(page.url()).searchParams.get("ratingInstructor"), null);
      assert((await courseSummary.innerText()).includes("4.30"));
      await chart.hover();
      const chartPosition = await outer.evaluate((node) => ({
        before: node.scrollTop,
        remaining: node.scrollHeight - node.clientHeight - node.scrollTop,
      }));
      const delta = chartPosition.remaining >= 30 ? 120 : -120;
      if (chartPosition.remaining >= 30 || chartPosition.before >= 30) {
        await page.mouse.wheel(0, delta);
        await page.waitForFunction(
          ({ before, delta }) =>
            (document.querySelector("[role=dialog] .course-details").scrollTop -
              before) *
              Math.sign(delta) >
            15,
          { before: chartPosition.before, delta },
        );
      }
      if (width === 390) {
        await outer.evaluate((node) => (node.scrollTop = 0));
        await chart.scrollIntoViewIfNeeded();
        const box = await chart.boundingBox();
        const area = await outer.boundingBox();
        const x = box.x + box.width / 2;
        const y =
          (Math.max(box.y, area.y + 52) +
            Math.min(box.y + box.height, area.y + area.height)) /
          2;
        const { before, remaining } = await outer.evaluate((node) => ({
          before: node.scrollTop,
          remaining: node.scrollHeight - node.clientHeight - node.scrollTop,
        }));
        const direction = remaining > 90 ? -1 : 1;
        const touch = await context.newCDPSession(page);
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        for (let d = 15; d <= 90; d += 15)
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: y + direction * d }],
          });
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await page.waitForTimeout(350);
        assert(
          -direction *
            ((await outer.evaluate((node) => node.scrollTop)) - before) >
            20,
          JSON.stringify({
            message: "Trend charts must allow vertical page scrolling",
            before,
            remaining,
            direction,
            x,
            y,
            box,
            area,
            after: await outer.evaluate((node) => node.scrollTop),
          }),
        );
        await touch.detach();
      }
      await page
        .getByRole("tab", {
          name: locale === "zh" ? /RMP 学生评论/ : /RMP student reviews/,
        })
        .click();
      const panel = page.locator('[data-analytics-area="rmp_reviews"]');
      const scope = panel.getByRole("tablist", {
        name: locale === "zh" ? "RMP 评价范围" : "RMP review scope",
      });
      const courseScope = scope.getByRole("tab").nth(0),
        profileScope = scope.getByRole("tab").nth(1);
      await profileScope.click();
      const rosterPanel = panel.locator("[data-rmp-roster]");
      const rosterList = rosterPanel.getByRole("list", {
        name: locale === "zh" ? "教师与档案" : "Instructors and profiles",
      });
      const back = panel.locator("[data-rmp-instructor-back]");
      async function openRosterInstructor(key) {
        await rosterList.locator(`[data-rmp-open="${key}"]`).click();
        await page.waitForURL((url) => url.searchParams.get("ratingInstructor") === key);
        await rosterPanel.locator(`[data-rmp-roster-selected="${key}"]`).waitFor();
      }
      assert.equal(await rosterList.locator("[data-rmp-open]").count(), 3);
      assert.equal(await rosterPanel.locator("[data-roster-profile]").count(), 0);
      const tabs = await scope.getByRole("tab").evaluateAll((items) =>
        items.map((item) => {
          const bounds = item.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(item);
          return { y: bounds.y, lines: range.getClientRects().length, overflow: item.scrollWidth > item.clientWidth + 1 };
        }),
      );
      assert.equal(tabs[0].y, tabs[1].y);
      assert(tabs.every((tab) => tab.lines === 1 && !tab.overflow));
      await openRosterInstructor("roster:" + usernames.current);
      assert.equal(await rosterList.count(), 0);
      await page.reload({ waitUntil: "networkidle" });
      const matched = rosterPanel.locator('[data-roster-profile="1001"]');
      assert((await matched.innerText()).includes("67"));
      assert((await matched.innerText()).includes("3.2"));
      assert((await matched.innerText()).includes("55%"));
      assert.equal(
        await rosterPanel.locator("[data-roster-profile]").count(),
        1,
      );
      assert.equal(previewRequests, 0);
      const courseRow = matched.locator("tbody tr").first();
      assert((await courseRow.innerText()).includes("4.7"));
      assert((await courseRow.innerText()).includes("3.3"));
      await courseRow
        .getByRole("button", { name: "MATH 2100", exact: true })
        .click();
      const preview = matched.locator("[data-rmp-profile-preview]");
      const retryPreview = preview.getByRole("button", {
        name: locale === "zh" ? "重试" : "Retry",
        exact: true,
      });
      await retryPreview.waitFor();
      previewOffline = false;
      await retryPreview.click();
      await preview
        .getByText("Distinct cross-course feedback.", { exact: true })
        .waitFor();
      assert.equal(await preview.locator("[data-library-review]").count(), 2);
      assert.equal(
        await preview.locator('a[href="/rmp/1001?course=MATH+2100"]').count(),
        1,
      );
      if (width === 320 || width === 1440) {
        await preview.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `${output}/preview-${locale}-${width}.png`,
        });
      }
      await matched
        .getByRole("button", {
          name:
            locale === "zh"
              ? "各课程最新评论"
              : "Recent reviews across courses",
          exact: true,
        })
        .click();
      await preview.getByText("MATH 1151", { exact: true }).waitFor();
      assert(previewRequests >= 3);
      await matched
        .getByRole("button", {
          name:
            locale === "zh"
              ? "各课程最新评论"
              : "Recent reviews across courses",
          exact: true,
        })
        .click();
      await back.click();
      await openRosterInstructor("roster:name:" + names.pending.toLowerCase());
      assert.equal(
        await rosterPanel.locator('a[href*="Jordan+Ellis"]').count(),
        1,
      );
      assert.equal(
        await rosterPanel.locator('[data-roster-profile="1002"]').count(),
        0,
      );
      await back.click();
      await openRosterInstructor("roster:only.2");
      assert.equal(await rosterPanel.locator("[data-roster-profile]").count(), 2);
      assert(
        (
          await rosterPanel.locator('[data-roster-profile="2001"]').innerText()
        ).includes(locale === "zh" ? "哥伦布" : "Columbus"),
      );
      assert(
        await rosterPanel.evaluate(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      );
      await scope.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${output}/profiles-${locale}-${width}.png`,
      });
      await courseScope.click();
      const group = panel.getByRole("combobox", {
        name: locale === "zh" ? "教师范围" : "Instructor group",
      });
      const dates = panel.getByRole("combobox", {
        name: locale === "zh" ? "评论时间" : "Review dates",
      });
      const choose = async (select, name) => {
        await select.focus();
        await page.keyboard.press("Enter");
        const option = page.getByRole("option", { name });
        await option.focus();
        await page.keyboard.press("Enter");
      };
      await group.waitFor();
      assert.equal(await panel.locator("[data-rmp-card]").count(), 4);
      await choose(group, locale === "zh" ? /本学期/ : /This term/);
      assert.equal(await panel.locator("[data-rmp-card]").count(), 1);
      const verified = panel.locator('[data-professor-id="1001"]');
      await verified.locator("[data-directory-role-trigger]").click();
      await verified
        .locator('[data-directory-role-trigger][data-role="professor"]')
        .waitFor();
      await page.keyboard.press("Escape");
      await geometry(verified);
      const selected = panel.locator("[data-rmp-selected]");
      assert.equal(await selected.count(), 0);
      await verified.locator("[data-rmp-summary-toggle]").click();
      await page.waitForURL((url) => url.searchParams.get("ratingInstructor") === "1001");
      await panel.locator('[data-rmp-selected="1001"]').waitFor();
      assert.equal(await panel.locator("[data-rmp-card]").count(), 0);
      const email = selected.locator('[data-analytics-action="instructor_email_reveal"]');
      const scopeBounds = await selected.locator("[data-rmp-scope]").boundingBox();
      const emailBox = await email.boundingBox();
      assert(scopeBounds.y >= emailBox.y + emailBox.height);
      await email.click();
      assert.equal(await email.getAttribute("aria-pressed"), "true");
      assert((await email.innerText()).includes(usernames.current + "@osu.edu"));
      await selected.locator('[data-analytics-action="instructor_email_copy"]').click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), usernames.current + "@osu.edu");
      await back.click();
      assert(await verified.locator("[data-rmp-summary-toggle]").evaluate((el) => document.activeElement === el));
      await group.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${output}/current-${locale}-${width}.png`,
      });
      await choose(group, locale === "zh" ? /其他档案/ : /Other profiles/);
      assert.equal(await panel.locator("[data-rmp-card]").count(), 3);
      const pending = panel.locator('[data-professor-id="1002"]');
      await geometry(pending);

      await pending.locator("[data-rmp-summary-toggle]").click();
      await selected
        .getByText(
          locale === "zh"
            ? "此时间范围暂无评论。"
            : "No reviews in this date range.",
        )
        .waitFor();
      await choose(dates, locale === "zh" ? /全部时间/ : /All time/);
      assert((await selected.innerText()).includes("4.60"));
      assert.equal(await selected.locator('a[href="/rmp/1002"]').first().getAttribute("target"), "_blank");
      const themes = selected.locator(".we-feedback-row [data-tone]");
      const colors = await themes.evaluateAll((tags) => tags.map((tag) => {
        const style = getComputedStyle(tag);
        return [tag.dataset.tone, style.color, style.borderTopColor, style.borderTopWidth];
      }));
      assert.equal(new Set(colors.map((value) => value[1])).size, 3);
      assert.equal(new Set(colors.map((value) => value[2])).size, 3);
      assert(colors.every((value) => value[3] === "1px"));
      assert.equal(await selected.locator("[data-rmp-review] [data-tone=praise]").count(), 2);
      const details = selected.locator("[data-rmp-review-details]");
      await details.focus();
      await page.keyboard.press("Enter");
      assert(await selected.locator("details[open] dl").isVisible());
      const feedback = selected.getByRole("group", {
        name:
          locale === "zh"
            ? "RMP 原站反馈（只读）"
            : "Feedback recorded on RMP (read only)",
      });
      assert.equal(await feedback.locator("button,a,input").count(), 0);
      assert(
        (await selected.innerText()).includes(
          locale === "zh" ? "愿意再选" : "Would take again",
        ),
      );
      assert(
        (await selected.innerText()).includes(
          locale === "zh" ? "清晰度" : "Clarity",
        ),
      );
      assert(
        (await selected.innerText()).includes(
          locale === "zh" ? "帮助度" : "Helpfulness",
        ),
      );
      assert.equal(
        await selected.locator("time").first().getAttribute("datetime"),
        "2026-11-01",
      );
      const mentions = selected.locator('.we-feedback-row [data-count="12"] b');
      assert.equal(await mentions.innerText(), "12");
      assert.equal(
        await mentions.evaluate((number) => {
          const range = document.createRange();
          range.selectNodeContents(number);
          return range.getClientRects().length;
        }),
        1,
        "A multi-digit mention count must stay on one line beside a long tag",
      );
      await page.screenshot({
        path: `${output}/details-${locale}-${width}.png`,
      });
      await back.click();
      const past = panel.locator('[data-professor-id="1003"]');
      assert(
        (await past.innerText()).includes(
          locale === "zh" ? "任课关联待确认" : "Teaching link unconfirmed",
        ),
      );
      await geometry(past);
      await geometry(panel.locator('[data-professor-id="1004"]'));
      await group.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${output}/history-${locale}-${width}.png`,
      });
      await choose(group, locale === "zh" ? /本学期/ : /This term/);
      await choose(dates, locale === "zh" ? /近两年/ : /Past 2 years/);
      await verified.locator("[data-rmp-summary-toggle]").click();
      const reviewCard = panel.locator('[data-rmp-selected="1001"]');
      await reviewCard
        .getByRole("button", {
          name: locale === "zh" ? "查看全部 18 条评论" : "View all 18 reviews",
          exact: true,
        })
        .click();
      await reviewCard.locator('[data-rmp-review="10010"]').waitFor();
      await reviewCard
        .locator('[data-analytics-action="rmp_review_page_next"]')
        .click();
      await reviewCard.locator('[data-rmp-review="10016"]').waitFor();
      const viewport = reviewCard.locator("[data-rmp-review-viewport]");
      await viewport.waitFor();
      await viewport.hover();
      await viewport.evaluate((node) => (node.scrollTop = 50));
      const beforeReading = await outer.evaluate((node) => node.scrollTop);
      await page.mouse.wheel(0, 240);
      await page.waitForTimeout(100);
      assert((await viewport.evaluate((node) => node.scrollTop)) > 150);
      assert.equal(
        await outer.evaluate((node) => node.scrollTop),
        beforeReading,
      );
      await viewport.evaluate((node) => (node.scrollTop = node.scrollHeight));
      // Chromium latches wheel bursts to the first scroller. Start a new gesture at its edge.
      await page.waitForTimeout(650);
      await outer.evaluate(
        (node) => (node.scrollTop = Math.max(0, node.scrollTop - 180)),
      );
      await viewport.hover();
      const beforeBoundary = await outer.evaluate((node) => node.scrollTop);
      assert(
        (await outer.evaluate(
          (node) => node.scrollHeight - node.clientHeight - node.scrollTop,
        )) > 100,
        "The outer panel needs room to test boundary handoff",
      );
      await page.mouse.wheel(0, 140);
      // A trackpad gesture has multiple wheel events. Chromium may keep its
      // first event latched to the reader after a programmatic boundary jump.
      await page.waitForTimeout(350);
      await page.mouse.wheel(0, 140);
      await page.waitForFunction(
        ({ selector, before }) =>
          document.querySelector(selector).scrollTop > before + 15,
        {
          selector: "[role=dialog] .course-details",
          before: beforeBoundary,
        },
      );
      if (width === 390) {
        await viewport.scrollIntoViewIfNeeded();
        await viewport.evaluate((node) => (node.scrollTop = 100));
        const bounds = await viewport.boundingBox(),
          x = bounds.x + bounds.width / 2,
          y = Math.max(
            bounds.y + 40,
            Math.min(780, bounds.y + bounds.height / 2),
          );
        const before = await outer.evaluate((node) => node.scrollTop),
          touch = await context.newCDPSession(page);
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        for (let d = 15; d <= 120; d += 15)
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: y - d }],
          });
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await page.waitForTimeout(650);
        assert((await viewport.evaluate((node) => node.scrollTop)) > 140);
        assert.equal(await outer.evaluate((node) => node.scrollTop), before);
        await viewport.evaluate((node) => (node.scrollTop = 0));
        const position = await viewport.boundingBox(),
          px = position.x + position.width / 2,
          py = Math.max(
            position.y + 40,
            Math.min(700, position.y + position.height / 2),
          );
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x: px, y: py }],
        });
        for (let d = 15; d <= 60; d += 15)
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: px, y: py + d }],
          });
        for (let d = 45; d >= -45; d -= 15)
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: px, y: py + d }],
          });
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        assert(
          (await viewport.evaluate((node) => node.scrollTop)) > 20,
          "Reversing a handed-off touch must keep the inner list usable",
        );
        await touch.detach();
      }
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (width === 320 || width === 1440) {
        noCourseReviews = true;
        // The detail and selected evaluation source are restored from the saved page URL.
        await page.reload({ waitUntil: "networkidle" });
        await rosterList.waitFor();
        assert.equal(await profileScope.getAttribute("aria-selected"), "true");
        await courseScope.click();
        assert.equal(await panel.locator("[data-rmp-card]").count(), 0);
        await panel
          .getByText(
            locale === "zh"
              ? "暂无匹配本课程及校区的 RMP 评价。"
              : "No RMP reviews match this course at this campus.",
            { exact: true },
          )
          .waitFor();
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  console.log(
    "RMP course and professor scopes passed at the requested widths and locales, including roster identities, cross-course statistics, keyboard controls, review details and scrolling",
  );
} catch (e) {
  await active?.screenshot({ path: `${output}/failure.png` }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
