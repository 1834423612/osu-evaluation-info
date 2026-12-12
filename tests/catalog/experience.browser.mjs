import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const KEY = "course-atlas:translation-guide:v1";
let activePage;
const course = {
  id: "guide-course",
  subject: "CSE",
  subjectName: "Computer Science",
  catalogNumber: "2221",
  title: "Software I: Software Components",
  description:
    "Intellectual foundations of software engineering; design, implementation and testing of reusable software components. Learn the principles of modern software development through practical projects.",
  creditsMin: 4,
  creditsMax: 4,
  campus: "Columbus",
  campusCode: "col",
  term: "Spring 2027",
  termCode: "1272",
  academicCareer: "Undergraduate",
  attributes: [],
  fees: [
    {
      kind: "textbook",
      description: "Digital textbook access",
      amount: 90,
      campusCodes: ["COL"],
    },
  ],
  sections: [],
  sectionsPartial: false,
};
const catalog = {
  courses: [
    course,
    {
      ...course,
      id: "guide-course-2",
      title: "Software II: Development and Design",
      catalogNumber: "2231",
      description:
        "Software development using design patterns, algorithms and data structures. Practice collaborative programming and learn how to build reliable software systems.",
    },
  ],
  page: 1,
  nextCursor: null,
  hasMore: false,
  totalItems: 2,
  matchedSections: 2,
  totalCourses: 2,
  totalPages: 1,
  capped: false,
  filters: [],
  terms: [{ code: "1272", label: "Spring 2027" }],
  source: "fixture",
  fetchedAt: new Date().toISOString(),
  evaluationStatus: "unavailable",
};

const evaluation = {
  status: "no-data",
  primary: null,
  metrics: [],
  instructors: [],
  source: { importedAt: null },
  methodologyVersion: "response-decay-v1",
};
const tags = [
  { tag: "Lots of homework", count: 18 },
  { tag: "Caring", count: 12 },
  { tag: "Tough grader", count: 9 },
  { tag: "Inspirational", count: 8 },
  { tag: "Clear grading criteria", count: 7 },
  { tag: "Accessible outside class", count: 6 },
  { tag: "Amazing lectures", count: 5 },
  { tag: "Respected", count: 4 },
  { tag: "Get ready to read", count: 2 },
  { tag: "Participation matters", count: 2 },
  { tag: "Test heavy", count: 1 },
  {
    tag: "A very long descriptive review tag that must stay completely readable without overflowing",
    count: 3,
  },
].sort((a, b) => b.count - a.count);
const insight = {
  identityBasis: "verified",
  quality: 4.2,
  qualityCount: 67,
  profileCount: 2,
  status: "available",
  tags,
  difficulty: 3.4,
  difficultyCount: 120,
  difficultyPeriod: "recent",
  reviewCount: 245,
  matchedInstructorCount: 2,
  requestedInstructorCount: 2,
  recentSince: "2024-11-09",
};
const rmpSummary = {
  status: "available",
  recentSince: "2024-11-09",
  refreshedAt: "2026-11-09",
  matchedInstructorCount: 1,
  requestedInstructorCount: 2,
  instructors: [
    {
      professorId: "1",
      nameDotNumber: "teacher.1",
      name: "Alexandra Elizabeth Teacher",
      profileUrl: "https://www.ratemyprofessors.com/professor/1",
      reviewCount: 120,
      recentReviewCount: 80,
      recentQuality: 4.1,
      recentDifficulty: 3.4,
      recentDifficultyCount: 80,
      recentQualityCount: 80,
      latestReviewDate: "2026-11-09",
      topTags: tags,
      reviews: [],
    },
  ],
};
course.courseId = "012345";
course.courseIds = ["012345", "987654"];
course.evaluation = evaluation;
course.sections = [
  {
    id: "s1",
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
    courseOfferingNumber: "1",
    termCode: "1272",
    campusCode: "COL",
    instructors: [
      { name: "Alexandra Elizabeth Teacher", email: "teacher.1@osu.edu" },
      {
        name: "Christopher Montgomery Instructor",
        email: "instructor.2@osu.edu",
      },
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
  {
    id: "s2",
    classNumber: "12346",
    section: "0020",
    component: "Laboratory",
    instructionMode: "Hybrid Delivery",
    enrollmentStatus: "",
    enrollmentTotal: null,
    waitlistTotal: null,
    session: "Regular",
    sessionCode: "1",
    courseId: "012345",
    courseOfferingNumber: "1",
    termCode: "1272",
    campusCode: "COL",
    instructors: [
      { name: "Alexandra Elizabeth Teacher", email: "teacher.1@osu.edu" },
    ],
    meetings: [
      {
        days: [1, 3],
        startTime: "13:50",
        endTime: "15:05",
        location: "Caldwell Laboratory 0120",
        startDate: "2027-01-10",
        endDate: "2027-05-01",
      },
    ],
  },
];
catalog.courses[1].courseId = "056789";
catalog.courses[1].evaluation = evaluation;
catalog.courses[1].sections = course.sections;

async function setup({
  width = 1440,
  height = 1000,
  locale = "zh",
  fail = false,
  touch = false,
  reduced = false,
  loading = false,
  paging = false,
  timeZone = "America/New_York",
  deviceScaleFactor = 1,
  clock = false,
} = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    timezoneId: timeZone,
    deviceScaleFactor,
    locale: locale === "zh" ? "zh-CN" : "en-US",
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  await context.addInitScript(
    ({ locale, KEY, fixtureCourse }) => {
      if (sessionStorage.getItem("fixture:seeded")) return;
      sessionStorage.setItem("fixture:seeded", "1");
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-model:v1", "ollama");
      localStorage.setItem("course-atlas:translation-mode:v1", "bilingual");
      localStorage.setItem(KEY, "done");
      localStorage.setItem(
        "course-atlas:saved:v1",
        JSON.stringify([{ ...fixtureCourse, id: "real-saved-course" }]),
      );
    },
    { locale, KEY, fixtureCourse: course },
  );
  const page = await context.newPage();
  if (clock) await page.clock.install();
  activePage = page;
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let shouldFail = fail;
  let debugAuthorized = false;
  const requests = [];
  let bypassRequests = 0;
  const summaryBatches = [];
  // Fixture tests never send traffic to analytics or other third-party services.
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin ===
    new URL(process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3101").origin
      ? route.continue()
      : route.abort(),
  );
  await page.route("**/api/**", async (route) => {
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
    if (url.pathname === "/api/debug/session") {
      const method = route.request().method();
      if (method === "POST") {
        const { key } = route.request().postDataJSON();
        if (
          key !==
          (process.env.GUIDE_TEST_DEBUG_KEY ?? "local-regression-debug-key")
        )
          return route.fulfill({
            status: 403,
            json: { error: "Incorrect key" },
          });
        debugAuthorized = true;
      } else if (method === "DELETE") debugAuthorized = false;
      return route.fulfill({
        json: {
          authorized: debugAuthorized,
          configured: true,
          expiresAt: Date.now() + 8 * 3600000,
        },
      });
    }
    if (url.pathname.startsWith("/api/debug/"))
      return route.fulfill({ json: {} });
    if (url.pathname === "/api/build-info") return route.continue();
    if (route.request().headers()["x-course-atlas-debug"] === "bypass")
      bypassRequests++;
    if (url.pathname === "/api/rmp/summaries") {
      const { courses } = route.request().postDataJSON();
      summaryBatches.push(courses);
      return route.fulfill({
        json: {
          summaries: Object.fromEntries(
            courses.map((item) => [
              item.id,
              item.catalogNumber === "2231"
                ? {
                    ...insight,
                    difficultyPeriod: "historical",
                    difficulty: 2.8,
                    difficultyCount: 45,
                  }
                : insight,
            ]),
          ),
        },
      });
    }
    if (url.pathname === "/api/rmp/course")
      return route.fulfill({ json: rmpSummary });
    if (url.pathname === "/api/evaluations")
      return route.fulfill({
        json: {
          summaries: Object.fromEntries(
            catalog.courses.map((course) => [course.id, evaluation]),
          ),
        },
      });
    if (url.pathname === "/api/catalog/course")
      return route.fulfill({
        json: {
          course,
          sourceMode: "official",
          source: "https://classes.osu.edu",
          fetchedAt: new Date().toISOString(),
        },
      });
    if (url.pathname === "/api/catalog") {
      if (loading) await new Promise((resolve) => setTimeout(resolve, 900));
      return route.fulfill({
        json: paging
          ? {
              ...catalog,
              page: url.searchParams.has("cursor") ? 2 : 1,
              hasMore: !url.searchParams.has("cursor"),
              nextCursor: url.searchParams.has("cursor")
                ? null
                : "fixture-next",
              totalPages: 2,
            }
          : catalog,
      });
    }
    if (url.pathname === "/api/catalog/facets")
      return route.fulfill({ json: { filters: [] } });
    if (url.pathname === "/api/translate") {
      const request = route.request().postDataJSON();
      requests.push(request);
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (shouldFail)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      return route.fulfill({
        json: {
          version: 1,
          results: request.items.map((item) => ({
            id: item.id,
            target: item.target,
            status: "translated",
            provider: "ollama",
            cache: "miss",
            durationMs: 8,
            translation:
              {
                "Lots of homework": "作业很多",
                Caring: "关心学生",
                "Tough grader": "评分严格",
                Inspirational: "富有启发",
                "Clear grading criteria": "评分标准明确",
                "Accessible outside class": "课外答疑",
                "Amazing lectures": "讲课精彩",
                Respected: "受人尊敬",
                "Get ready to read": "阅读量大",
                "Participation matters": "重视参与",
                "Test heavy": "考试较多",
              }[item.text] ??
              "一条很长的学生评价标签，完整保留译文内容，检查词云在窄屏上重新排列后没有溢出。",
          })),
        },
      });
    }
    if (url.pathname.includes("/sections"))
      return route.fulfill({ json: { course, sections: [], totalItems: 0 } });
    return route.fulfill({ json: {} });
  });
  await page.goto(process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3101", {
    waitUntil: loading ? "domcontentloaded" : "networkidle",
  });
  if (!loading) {
    await page.locator("[data-translation-action]").first().waitFor();
    await page
      .locator("[data-translation-action]")
      .first()
      .scrollIntoViewIfNeeded();
  }
  return {
    context,
    page,
    errors,
    requests,
    getBypassRequests: () => bypassRequests,
    summaryBatches,
    succeed: () => {
      shouldFail = false;
    },
  };
}

async function noOverflow(page, selector) {
  const results = await page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => ({
      width: element.scrollWidth,
      client: element.clientWidth,
      page: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
      overflowNodes:
        element.scrollWidth > element.clientWidth + 1
          ? [...element.querySelectorAll("*")]
              .filter((node) => {
                const box = node.getBoundingClientRect(),
                  bounds = element.getBoundingClientRect();
                return (
                  box.width > 0 &&
                  (box.right > bounds.right + 1 || box.left < bounds.left - 1)
                );
              })
              .slice(0, 6)
              .map((node) => ({
                tag: node.tagName,
                className: node.getAttribute("class")?.slice(0, 160),
                width: node.getBoundingClientRect().width,
              }))
          : [],
    })),
  );
  assert(results.length > 0);
  for (const result of results)
    assert(
      result.page <= result.viewport + 1 && result.width <= result.client + 1,
      `${selector}: ${JSON.stringify(result)}`,
    );
}

function createBuildInfoClock(page) {
  const isBuildInfo = (response) =>
    new URL(response.url()).pathname === "/api/build-info";
  let responses = 0;
  // Observe before advancing: a periodic response can arrive during the jump.
  page.on("response", (response) => {
    if (isBuildInfo(response)) responses++;
  });
  const settle = async (response) => {
    if (response) assert.equal(await response.finished(), null);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => Promise.resolve());
  };
  const advance = async (milliseconds) => {
    await settle();
    const before = responses;
    // Let each interval's fetch settle before another jump can expire it.
    for (let remaining = milliseconds; remaining > 0; remaining -= 30_000) {
      await page.clock.fastForward(Math.min(remaining, 30_000));
      await settle();
    }
    return responses - before;
  };
  const advancePastThrottle = async () => {
    // If a periodic check fires, finish a fresh quiet throttle window before
    // asserting that an explicit focus or button action issues its own request.
    for (let attempt = 0; attempt < 3; attempt++) {
      if ((await advance(6000)) === 0) return;
    }
    assert.fail("build checks must leave a quiet six-second throttle window");
  };
  const waitForCheck = async (trigger) => {
    const pending = page.waitForResponse(isBuildInfo);
    await trigger();
    await settle(await pending);
  };
  return { advance, advancePastThrottle, waitForCheck };
}

async function verifyPinchNavigation(width, deviceScaleFactor) {
  const { context, page, errors } = await setup({
    width,
    height: 900,
    touch: true,
    reduced: true,
    deviceScaleFactor,
  });
  const cdp = await context.newCDPSession(page);
  const originalWidth = await page.evaluate(
    () => document.documentElement.clientWidth,
  );
  const zoom = async (scale) => {
    // Native visual viewport scaling, not CSS zoom or a responsive viewport resize.
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: scale });
    await page.waitForFunction(
      (expected) => Math.abs(visualViewport.scale - expected) < 0.01,
      scale,
    );
  };
  const atCorner = () => {
    const v = visualViewport,
      b = document.querySelector("[data-scroll-top]")?.getBoundingClientRect();
    return (
      b &&
      Math.abs(b.width * v.scale - 42) < 0.5 &&
      Math.abs(b.height * v.scale - 42) < 0.5 &&
      Math.abs((v.offsetLeft + v.width - b.right) * v.scale - 16) < 0.5 &&
      Math.abs((v.offsetTop + v.height - b.bottom) * v.scale - 16) < 0.5
    );
  };
  await page.evaluate(() => scrollTo({ top: 250, behavior: "instant" }));
  await page.waitForFunction(
    () => !document.querySelector("[data-scroll-top]"),
  );
  await zoom(4);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.equal(
    await page.locator("[data-scroll-top]").count(),
    0,
    "pinching alone must not change the scroll visibility threshold",
  );
  await zoom(1);
  await page.evaluate(() => {
    const surface = document.createElement("div");
    surface.style.cssText = "height:4000px;flex:none";
    document.body.append(surface);
    scrollTo({ top: surface.offsetTop + 600, behavior: "instant" });
  });
  for (const scale of [1, 1.5, 2, 3, 4, 1, 3, 2]) {
    await zoom(scale);
    await page.waitForFunction(atCorner);
    assert.equal(
      await page.evaluate(() => document.documentElement.clientWidth),
      originalWidth,
      "pinch zoom must not be mistaken for a layout resize",
    );
    assert.equal(
      await page.evaluate(() => devicePixelRatio),
      deviceScaleFactor,
    );
  }
  await page.evaluate(() => {
    const marker = document.createElement("span");
    marker.style.cssText = `position:fixed;left:${innerWidth - 30}px;top:${innerHeight - 30}px;width:10px;height:10px`;
    document.body.append(marker);
    // This pans the browser's actual visual viewport; no viewport properties are mocked.
    marker.scrollIntoView({
      block: "center",
      inline: "center",
      behavior: "instant",
    });
    marker.remove();
  });
  await page.waitForFunction(
    () => visualViewport.offsetLeft > 0 && visualViewport.offsetTop > 0,
  );
  await page.waitForFunction(atCorner);
  assert(
    await page.evaluate(() => {
      const b = document
        .querySelector("[data-scroll-top]")
        .getBoundingClientRect();
      return !!document
        .elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
        ?.closest("[data-scroll-top]");
    }),
    "zoomed button remains hit-testable after panning",
  );

  await page.evaluate(() => {
    const v = visualViewport,
      widget = document.createElement("div");
    widget.id = "pinch-widget";
    widget.style.cssText = `position:fixed;left:${v.offsetLeft + v.width - 98 / v.scale}px;top:${v.offsetTop + v.height - 88 / v.scale}px;width:${90 / v.scale}px;height:${80 / v.scale}px;z-index:220;background:#ddd`;
    document.body.append(widget);
  });
  const clearsWidget = () => {
    const b = document
        .querySelector("[data-scroll-top]")
        ?.getBoundingClientRect(),
      w = document.querySelector("#pinch-widget")?.getBoundingClientRect(),
      gap = 12 / visualViewport.scale;
    return (
      b &&
      w &&
      (b.right <= w.left - gap + 0.1 ||
        b.left >= w.right + gap - 0.1 ||
        b.bottom <= w.top - gap + 0.1 ||
        b.top >= w.bottom + gap - 0.1)
    );
  };
  await page.waitForFunction(clearsWidget);
  await page.evaluate(() => {
    const widget = document.querySelector("#pinch-widget"),
      v = visualViewport;
    widget.style.top = `${v.offsetTop + v.height - 128 / v.scale}px`;
    widget.style.height = `${120 / v.scale}px`;
  });
  await page.waitForFunction(clearsWidget);
  await page.evaluate(() => document.querySelector("#pinch-widget").remove());
  await page.waitForFunction(atCorner);

  await page.evaluate(() => {
    const mask = document.createElement("div");
    mask.id = "pinch-mask";
    mask.style.cssText =
      "position:fixed;inset:0;z-index:220;background:rgba(0,0,0,.1)";
    document.body.append(mask);
  });
  await page.waitForFunction(
    () => !document.querySelector("[data-scroll-top]"),
  );
  await page.evaluate(() => document.querySelector("#pinch-mask").remove());
  await page.waitForFunction(atCorner);

  const tap = await page.evaluate(() => {
    const b = document
        .querySelector("[data-scroll-top]")
        .getBoundingClientRect(),
      v = visualViewport;
    return {
      x: b.x + b.width / 2 - v.offsetLeft,
      y: b.y + b.height / 2 - v.offsetTop,
    };
  });
  await page.touchscreen.tap(tap.x, tap.y);
  await page.waitForFunction(
    () =>
      scrollY < 2 && visualViewport.pageTop < 2 && visualViewport.pageLeft < 2,
  );
  await page.waitForFunction(
    () => !document.querySelector("[data-scroll-top]"),
  );
  assert.equal(await page.locator("[data-scroll-top]").count(), 0);
  assert.equal(
    await page.evaluate(() => visualViewport.scale),
    2,
    "return to top preserves the user's zoom",
  );
  assert.deepEqual(errors, []);
  console.log(
    `PASS pinch navigation ${width}px @${deviceScaleFactor}x DPR: constant screen size and inset, repeated native viewport zoom, real panning, unknown widget and mask avoidance, touch return to actual top`,
  );
  await context.close();
}
async function verifyLogoClicks() {
  const { context, page, errors } = await setup({
    width: 390,
    height: 950,
    touch: true,
    clock: true,
  });
  const base = process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3101";
  const saved = async () => {
    await page.goto(`${base}/saved`, { waitUntil: "networkidle" });
    await page.locator("header a[data-debug-logo]").waitFor();
  };
  const home = () =>
    page.waitForURL(
      (url) => url.origin === new URL(base).origin && url.pathname === "/",
    );
  const stay = () => assert.equal(new URL(page.url()).pathname, "/saved");
  await saved();
  const header = page.locator("header a[data-debug-logo]");
  await header.click();
  await page.clock.fastForward(650);
  stay();
  await page.clock.fastForward(50);
  await home();

  await saved();
  await header.locator("img").click();
  await page.clock.fastForward(500);
  await header.click();
  for (let count = 3; count <= 7; count++) {
    await page.clock.fastForward(900);
    stay();
    await header.click();
    if (count === 3)
      await page.getByText("再点 4 下打开调试工具", { exact: true }).waitFor();
  }
  await page.locator("[data-debug-tools]").waitFor();
  stay();
  await page.clock.fastForward(1500);
  await page.getByRole("button", { name: "隐藏调试工具", exact: true }).click();

  // Stopping a partial gesture never navigates; the next single click works normally.
  await header.click();
  await page.clock.fastForward(500);
  await header.click();
  await page.clock.fastForward(900);
  await header.click();
  await page.clock.fastForward(1101);
  stay();
  assert.equal(
    await page.getByText("再点 4 下打开调试工具", { exact: true }).count(),
    0,
  );
  await header.click();
  await page.keyboard.press("Escape");
  await page.clock.fastForward(800);
  stay();

  // A second pointerdown protects a slower release across the navigation deadline.
  await header.hover();
  await header.click();
  await page.clock.fastForward(300);
  await page.mouse.down();
  await page.clock.fastForward(500);
  stay();
  await page.mouse.up();
  await page.clock.fastForward(1200);
  stay();

  const footer = page.locator("footer a[data-debug-logo]");
  for (let count = 1; count <= 7; count++) {
    if (count > 1) await page.clock.fastForward(count === 2 ? 500 : 900);
    await footer.click();
    stay();
  }
  await page.locator("[data-debug-tools]").waitFor();
  await page.clock.fastForward(1500);
  await page.getByRole("button", { name: "隐藏调试工具", exact: true }).click();
  await footer.click();
  await page.clock.fastForward(650);
  stay();
  await page.clock.fastForward(50);
  await home();
  await saved();
  await header.focus();
  await page.keyboard.press("Enter");
  await home();
  assert.deepEqual(errors, []);
  console.log(
    "PASS logo gestures: delayed home, second-press cancellation, relaxed header/footer seven taps, progress expiry, Escape, held press and keyboard navigation",
  );
  await context.close();
}

async function verifyUpdateNotice(width, locale) {
  const { context, page, errors } = await setup({
    width,
    height: 950,
    locale,
    touch: width < 640,
    clock: true,
  });
  const base = process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3101";
  const baseline = await (
    await page.request.get(`${base}/api/build-info`)
  ).json();
  let published = {
    ...baseline.build,
    sha: "f".repeat(40),
    environment: "production",
    message:
      "fix: improve course lists and update notifications with a deliberately long summary for narrow screens",
  };
  let requests = 0;
  await page.route("**/api/build-info", (route) => {
    requests++;
    return route.fulfill({ json: { version: 1, build: published } });
  });
  const buildClock = createBuildInfoClock(page);
  const check = async () => {
    await buildClock.advancePastThrottle();
    await buildClock.waitForCheck(() =>
      page.evaluate(() => window.dispatchEvent(new Event("focus"))),
    );
  };
  const notice = page.locator("[data-update-notice]");
  const close = () =>
    notice.getByRole("button", {
      name: locale === "zh" ? "关闭更新提示" : "Dismiss update notice",
      exact: true,
    });
  const refresh = () =>
    notice.getByRole("button", {
      name: locale === "zh" ? "刷新" : "Refresh",
      exact: true,
    });
  await check();
  await notice.waitFor();
  await notice.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  const rect = await notice.boundingBox();
  assert(
    rect.y >= 10 &&
      rect.y < 20 &&
      rect.x >= 11 &&
      rect.x + rect.width <= width - 11,
  );
  const closeBox = await close().boundingBox(),
    refreshBox = await refresh().boundingBox();
  assert(
    closeBox.width >= 36 && closeBox.height >= 36 && refreshBox.height >= 36,
  );
  await noOverflow(page, "[data-update-notice]");
  await buildClock.advance(90_000);
  assert(
    await notice.isVisible(),
    "the update notice has no automatic timeout",
  );
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  assert(
    Math.abs((await notice.boundingBox()).y - rect.y) < 1,
    "notice stays at the top while scrolling",
  );
  await page.screenshot({ path: `/tmp/update-notice-${width}.png` });
  await close().click();
  await check();
  assert.equal(
    await notice.count(),
    0,
    "the dismissed release is not shown again by polling",
  );
  await page.goto(`${base}/saved`, { waitUntil: "networkidle" });
  assert.equal(
    await notice.count(),
    0,
    "dismissal survives route navigation and reload",
  );

  published = {
    ...published,
    sha: "e".repeat(40),
    message: "fix: another deployment",
  };
  await check();
  await notice.waitFor();
  await Promise.all([
    page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame()),
    refresh().click(),
  ]);
  await page.waitForLoadState("networkidle");
  // A fixture cannot replace the loaded bundle: dismiss the same simulated deployment after reload.
  await notice.waitFor();
  await close().click();

  if (width === 390) {
    await page.keyboard.press("Control+Alt+KeyD");
    assert.equal(
      await page
        .getByRole("button", { name: "模拟新版本提示", exact: true })
        .count(),
      0,
      "update test controls require maintenance access",
    );
    await page
      .locator('[data-debug-tools] input[type="password"]')
      .fill(process.env.GUIDE_TEST_DEBUG_KEY ?? "local-regression-debug-key");
    await page.getByRole("button", { name: "解锁", exact: true }).click();
    const preview = page.getByRole("button", {
      name: "模拟新版本提示",
      exact: true,
    });
    await preview.click();
    await page.locator("[data-update-preview]").waitFor();
    assert((await notice.innerText()).includes("测试预览"));
    await buildClock.advance(65_000);
    assert(await notice.isVisible());
    await close().click();
    await preview.click();
    await page.locator("[data-update-preview]").waitFor();
    await close().click();
    assert.equal(
      await page.locator("footer [data-build-stamp] code").innerText(),
      "eeeeeeee",
      "previews leave real version data intact",
    );
    await page
      .getByRole("button", { name: "重置更新提示关闭记录", exact: true })
      .click();
    await notice.waitFor();
    assert.equal(await notice.getAttribute("data-update-preview"), null);
    await close().click();
    await buildClock.advancePastThrottle();
    const before = requests;
    await buildClock.waitForCheck(() =>
      page.getByRole("button", { name: "立即检查更新", exact: true }).click(),
    );
    assert.equal(requests, before + 1);
  }
  assert.deepEqual(errors, []);
  console.log(
    `PASS update notice ${width}px ${locale}: persistent top placement, readable controls, dismissal per release across navigation/reload, later deployments, manual refresh${width === 390 ? ", authorized repeatable developer preview, dismissal reset and manual check" : ""}`,
  );
  await context.close();
}

async function verifyLiveBuildInfo() {
  const { context, page, errors } = await setup({
    width: 390,
    height: 950,
    touch: true,
    clock: true,
  });
  const response = await page.request.get(
    new URL(
      "/api/build-info",
      process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3101",
    ).href,
  );
  assert.equal(response.status(), 200);
  assert.match(response.headers()["cache-control"], /no-store/);
  const baseline = await response.json();
  assert.equal(baseline.version, 1);
  assert.match(baseline.build.sha, /^[0-9a-f]{40,64}$/);
  const stamp = page.locator("footer [data-build-stamp]");
  await page.waitForFunction(
    (sha) =>
      document.querySelector("footer [data-build-stamp] code")?.textContent ===
      sha.slice(0, 8),
    baseline.build.sha,
  );
  let requests = 0,
    status = 200,
    navigations = 0;
  let published = {
    ...baseline.build,
    sha: "f".repeat(40),
    message: "feat: published update\nextra body must stay hidden",
    updatedAt: "2026-11-10T06:15:00.000Z",
    timeKind: "commit",
    environment: "production",
  };
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  await page.route("**/api/build-info", (route) => {
    requests++;
    return route.fulfill({
      status,
      json:
        status === 200
          ? { version: 1, build: published }
          : { error: "unavailable" },
    });
  });
  const buildClock = createBuildInfoClock(page);
  await page.keyboard.press("Control+Alt+KeyD");
  await page.locator("[data-debug-tools] [data-build-stamp]").waitFor();
  assert.equal(
    requests,
    0,
    "a second version component shares the existing subscription",
  );
  const focusCheck = async () => {
    await buildClock.advancePastThrottle();
    await buildClock.waitForCheck(() =>
      page.evaluate(() => window.dispatchEvent(new Event("focus"))),
    );
  };
  await focusCheck();
  await page.waitForFunction(
    () =>
      document.querySelector("footer [data-build-stamp] code")?.textContent ===
      "ffffffff",
  );
  assert.equal(requests, 1);
  assert.equal(
    await page
      .locator("[data-debug-tools] [data-build-stamp] code")
      .innerText(),
    "ffffffff",
  );
  assert.equal(
    await stamp.locator("time").getAttribute("datetime"),
    published.updatedAt,
  );
  await page.getByRole("button", { name: "DEV", exact: true }).click();
  await page
    .locator("[data-update-notice]")
    .getByRole("button", { name: "关闭更新提示", exact: true })
    .click();
  await stamp.click();
  const details = page.locator("[data-update-details]");
  await details.getByText("feat: published update", { exact: true }).waitFor();
  assert(!(await details.innerText()).includes("extra body"));
  assert.equal(
    await details.getByRole("link").first().getAttribute("href"),
    `https://github.com/1834423612/osu-evaluation-info/commit/${published.sha}`,
  );
  assert(
    await details
      .getByRole("button", { name: "刷新页面", exact: true })
      .isVisible(),
  );
  assert.equal(
    requests,
    1,
    "opening details is throttled instead of issuing a duplicate request",
  );

  status = 503;
  await focusCheck();
  assert.equal(
    await stamp.locator("code").innerText(),
    "ffffffff",
    "temporary failures preserve the last good version",
  );
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const beforeHidden = requests;
  await buildClock.advance(60_000);
  assert.equal(requests, beforeHidden, "background tabs do not poll");
  status = 200;
  published = {
    ...published,
    sha: "e".repeat(40),
    message: "fix: next deployment",
  };
  await buildClock.waitForCheck(() =>
    page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    }),
  );
  await page.waitForFunction(
    () =>
      document.querySelector("footer [data-build-stamp] code")?.textContent ===
      "eeeeeeee",
  );

  published = {
    ...published,
    sha: "d".repeat(40),
    message: "local commit without restart",
    environment: "development",
  };
  await buildClock.waitForCheck(() => buildClock.advance(31_000));
  await page.waitForFunction(
    () =>
      document.querySelector("footer [data-build-stamp] code")?.textContent ===
      "dddddddd",
  );
  assert.equal(
    await details
      .getByRole("button", { name: "刷新页面", exact: true })
      .count(),
    0,
    "development commits update without requiring a reload",
  );
  assert.equal(
    navigations,
    0,
    "new versions never interrupt the user's work with an automatic reload",
  );

  published = {
    ...published,
    sha: "c".repeat(40),
    message: "another production deployment",
    environment: "production",
  };
  await focusCheck();
  await details
    .getByRole("button", { name: "刷新页面", exact: true })
    .waitFor();
  // Delayed course layout can move the footer while metadata checks advance.
  // Bring the popover's real anchor back into view before the pointer action.
  await stamp.scrollIntoViewIfNeeded();
  await Promise.all([
    page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame()),
    details.getByRole("button", { name: "刷新页面", exact: true }).click(),
  ]);
  assert.equal(navigations, 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS live version: uncached endpoint, shared components, focus and interval sync, hidden-tab pause, failure recovery, local commits and explicit production refresh",
  );
  await context.close();
}

try {
  for (const [width, locale] of [
    [1440, "zh"],
    [768, "en"],
    [390, "zh"],
    [320, "en"],
  ]) {
    const { context, page, errors, summaryBatches, requests } = await setup({
      width,
      height: 950,
      locale,
      touch: width < 600,
      timeZone: width === 768 ? "Asia/Tokyo" : "America/New_York",
    });
    await page.locator("[data-rmp-preview]").first().scrollIntoViewIfNeeded();
    await page.locator("[data-rmp-preview] li").first().waitFor();
    assert(summaryBatches.length > 0);
    assert.equal(
      await page.locator("[data-debug-tools]").count(),
      0,
      "production toolbar starts hidden",
    );
    await noOverflow(page, ".course-card");
    const code = await page.locator(".course-code").first().boundingBox();
    assert(code.height < 26, "course number must fit on one line");
    const rating = await page.locator(".rating-trigger").first().boundingBox();
    const caption = await page.locator(".rating-caption").first().boundingBox();
    assert(
      Math.abs(rating.x - caption.x) <= 16,
      "official source label aligns within the score panel padding",
    );
    for (const fee of await page
      .locator(".course-card .course-fee-preview")
      .all()) {
      const rects = await fee.evaluate((element) => {
        const content = element.closest(".course-content");
        const meta = content
          .querySelector(".course-meta")
          .getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        const rmp = element
          .closest(".course-card")
          .querySelector("[data-rmp-preview]")
          .getBoundingClientRect();
        return {
          left: bounds.left,
          right: bounds.right,
          top: bounds.top,
          bottom: bounds.bottom,
          metaLeft: meta.left,
          metaBottom: meta.bottom,
          contentRight: content.getBoundingClientRect().right,
          rmpTop: rmp.top,
          rmpLeft: rmp.left,
        };
      });
      assert(
        Math.abs(rects.left - rects.metaLeft) < 1 &&
          rects.top >= rects.metaBottom + 8,
        "fees align below course level and campus",
      );
      assert(
        rects.right <= rects.contentRight + 1 &&
          (rects.bottom < rects.rmpTop || rects.right <= rects.rmpLeft),
        "fees stay within course identity and never overlap student feedback",
      );
    }
    assert(await page.locator(".offerings-label small").isVisible());
    assert.equal(await page.locator(".results-footer").count(), 0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: `/tmp/hero-experience-${width}-${locale}.png`,
    });
    assert(await page.locator("[data-build-stamp]").isVisible());
    const release = page.locator("footer [data-build-stamp]");
    const updateIcon = release.locator("[data-build-update-icon]");
    assert(
      await updateIcon.isVisible(),
      "update icon stays visible on every screen width",
    );
    const {
      iconBox,
      timestampBox,
      versionTextBox,
      firstTextBox,
      hashBox,
      arrowBox,
    } = await release.evaluate((element) => {
      const bounds = (node) => node.getBoundingClientRect().toJSON();
      const version = element.querySelector(":scope > span");
      return {
        iconBox: bounds(element.querySelector("[data-build-update-icon]")),
        timestampBox: bounds(element.querySelector("time")),
        versionTextBox: bounds(version),
        firstTextBox: bounds(
          [...version.children].find(
            (node) => getComputedStyle(node).display !== "none",
          ),
        ),
        hashBox: bounds(element.querySelector("code")),
        arrowBox: bounds(element.querySelector(":scope > svg:last-child")),
      };
    });
    assert(
      iconBox.x + iconBox.width <= timestampBox.x + 1,
      "update icon sits to the left of the version time",
    );
    assert(
      Math.abs(firstTextBox.x - versionTextBox.x) < 1,
      "version text aligns to the left of its column",
    );
    if (
      Math.abs(
        hashBox.y + hashBox.height / 2 - arrowBox.y - arrowBox.height / 2,
      ) < 2
    )
      assert(
        arrowBox.x - hashBox.right <= 8,
        "update disclosure sits next to the visible build badge",
      );
    if (width <= 640) {
      assert(
        Math.abs(
          hashBox.y +
            hashBox.height / 2 -
            timestampBox.y -
            timestampBox.height / 2,
        ) < 1,
        "mobile update time and full hash stay on one line",
      );
      assert(
        timestampBox.x + timestampBox.width + 3 <= hashBox.x &&
          hashBox.x + hashBox.width + 2 <= arrowBox.x,
        "single-line metadata has clear gaps and stays before the disclosure icon",
      );
      assert.match(
        await release.locator("time").innerText(),
        /^\d{2}\/\d{2} \d{2}:\d{2}$/,
      );
      assert.equal((await release.locator("code").innerText()).length, 8);
    } else if (hashBox.y > timestampBox.y + timestampBox.height - 1)
      assert(
        Math.abs(hashBox.x - versionTextBox.x) < 1,
        "a wrapped hash stays left aligned",
      );
    assert.equal(await release.getAttribute("aria-expanded"), "false");
    await release.click();
    const details = page.locator("[data-update-details]");
    await details.waitFor();
    assert((await details.locator("p").innerText()).length > 0);
    assert.equal(
      await details.getByRole("link").last().getAttribute("href"),
      "https://github.com/1834423612/osu-evaluation-info/tree/master",
    );
    await noOverflow(page, "[data-update-details]");
    await page.keyboard.press("Escape");
    await details.waitFor({ state: "hidden" });
    assert(await release.locator("time").getAttribute("datetime"));
    assert(
      await release.locator("time").evaluate((element) => {
        const date = new Date(element.dateTime);
        return element.textContent.includes(
          `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
        );
      }),
      "release timestamp uses browser timezone",
    );
    const { identityBox, releaseBox, footerLinks } = await page
      .locator("footer")
      .evaluate((footer) => ({
        identityBox: footer
          .querySelector(".footer-identity")
          .getBoundingClientRect()
          .toJSON(),
        releaseBox: footer
          .querySelector("[data-open-source]")
          .getBoundingClientRect()
          .toJSON(),
        footerLinks: footer
          .querySelector(".footer-links")
          .getBoundingClientRect()
          .toJSON(),
      }));
    if (width > 350)
      assert(
        releaseBox.x >= identityBox.x + identityBox.width - 1 &&
          Math.abs(
            releaseBox.y +
              releaseBox.height / 2 -
              identityBox.y -
              identityBox.height / 2,
          ) < 3,
        `footer identity and repository share one row at ${width}px: ${JSON.stringify({ identityBox, releaseBox })}`,
      );
    assert(
      footerLinks.y >=
        Math.max(
          identityBox.y + identityBox.height,
          releaseBox.y + releaseBox.height,
        ),
    );
    const disclaimerWidth = await page
      .locator("footer .footer-disclaimer")
      .evaluate((element) => ({
        width: element.clientWidth,
        text: element.querySelector("p").clientWidth,
      }));
    assert.ok(
      disclaimerWidth.text > 0 && disclaimerWidth.text <= disclaimerWidth.width,
      "footer legal text stays readable within its content column",
    );
    assert.equal(
      await page
        .locator("footer")
        .getByRole("link", { name: "kjch", exact: true })
        .locator("svg")
        .count(),
      1,
    );
    assert.equal(await page.locator("[data-open-source]").count(), 1);
    assert.equal(await page.locator("main [data-open-source]").count(), 0);
    const heading = page.getByRole("heading", {
      level: 1,
      name:
        locale === "zh" ? "搜索课程与教师" : "Search courses and instructors",
      exact: true,
    });
    await heading.waitFor();
    assert.equal(await page.locator("main h1").count(), 1);
    const titleSize = await heading.evaluate((element) =>
      parseFloat(getComputedStyle(element).fontSize),
    );
    assert.equal(titleSize, width < 640 ? 24 : 28);
    const termBox = await page.locator(".term-control").boundingBox();
    const titleBox = await heading.boundingBox();
    assert.ok(termBox.x >= 0 && termBox.x + termBox.width <= width + 1);
    assert(
      termBox.y >= titleBox.y + titleBox.height - 1 ||
        (titleBox.y + titleBox.height <= termBox.y + termBox.height + 1 &&
          termBox.x >= titleBox.x + titleBox.width - 1),
      "The term control fits beside or below the page title",
    );
    const stampBox = await release.boundingBox();
    assert(
      stampBox.x >= 0 && stampBox.x + stampBox.width <= width,
      "the intrinsic-width build stamp fits the viewport",
    );
    assert(
      stampBox.width - (arrowBox.right - iconBox.x) <= 26,
      "the stamp wraps its contents without a trailing empty track",
    );
    assert.equal(
      await page.locator("footer [data-open-source]").getAttribute("href"),
      "https://github.com/1834423612/osu-evaluation-info",
    );
    assert.equal(
      await page
        .locator("footer")
        .getByRole("link", { name: "kjch", exact: true })
        .getAttribute("href"),
      "https://github.com/1834423612",
    );
    assert.equal(
      await page.locator('footer a[href="https://www.kjch.net"]').count(),
      1,
    );
    const expected =
      locale === "zh" ? "蛙O！ | OSU 课程信息汇总" : "WahO! | OSU Course Atlas";
    assert.equal(await page.title(), expected);
    assert.equal(
      await page.locator('meta[property="og:title"]').getAttribute("content"),
      "WahO! | OSU Course Atlas",
      "social metadata remains English even with a Chinese tab title",
    );
    if (width === 1440) {
      const html = await (
        await page.request.get(new URL("/", page.url()).href)
      ).text();
      assert(html.includes("<title>WahO! | OSU Course Atlas</title>"));
    }
    const cloud = page.locator("[data-rmp-cloud]").first();
    await cloud.locator("[data-cloud-word]").first().waitFor();
    await cloud.locator("button[aria-expanded]").click();
    assert.equal(await cloud.locator("[data-rmp-cloud-translate]").count(), 1);
    assert.equal(await cloud.locator("li button").count(), 0);
    const styles = await cloud
      .locator("[data-cloud-word]")
      .evaluateAll((words) =>
        words.map((word) => ({
          count: Number(word.dataset.count),
          size: parseFloat(getComputedStyle(word).fontSize),
          color: getComputedStyle(word).color,
        })),
      );
    assert.equal(new Set(styles.map((word) => word.color)).size, styles.length);
    assert(styles[0].size > styles.at(-1).size + (width <= 640 ? 11 : 15));
    await cloud.locator("[data-rmp-cloud-translate]").evaluate((button) => {
      button.click();
      button.click();
    });
    await cloud.locator('[data-cloud-word][lang="zh-CN"]').first().waitFor();
    assert.equal(
      requests
        .flatMap((request) => request.items)
        .filter((item) => tags.some((tag) => tag.tag === item.text)).length,
      tags.length,
      "rapid taps share one request per tag",
    );
    assert.equal(
      await cloud.locator("[data-cloud-word]").first().innerText(),
      "作业很多",
    );
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("course-atlas:translation-mode:v1"),
      ),
      "bilingual",
    );
    await page.waitForTimeout(350);
    const rectangles = await cloud
      .locator("[data-cloud-word]")
      .evaluateAll((words) =>
        words.map((word) => word.getBoundingClientRect().toJSON()),
      );
    for (let i = 0; i < rectangles.length; i++)
      for (let j = i + 1; j < rectangles.length; j++) {
        const a = rectangles[i],
          b = rectangles[j];
        assert(
          a.right <= b.left ||
            b.right <= a.left ||
            a.bottom <= b.top ||
            b.bottom <= a.top,
          "translated words cannot overlap",
        );
      }
    await noOverflow(page, "[data-rmp-preview] ul");
    await page.locator("[data-rmp-preview]").first().scrollIntoViewIfNeeded();
    await page.locator(".course-card").nth(1).scrollIntoViewIfNeeded();
    await page.locator('[data-period="historical"]').waitFor();
    assert(
      await page
        .locator('[data-period="historical"]')
        .getByText(/May be outdated|可能过时/)
        .isVisible(),
    );
    await page.locator("[data-rmp-preview]").first().scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `/tmp/course-experience-${width}-${locale}.png`,
      fullPage: false,
    });
    await page.getByRole("button", { name: course.title, exact: true }).click();
    await page.getByRole("dialog").waitFor();
    const dialog = page.getByRole("dialog");
    await dialog.locator('[data-class-number="12345"]').waitFor();
    // Vaul finishes opening after its contents become visible.
    await page.waitForTimeout(400);
    const bounds = await dialog.boundingBox();
    assert(bounds.x >= -1 && bounds.x + bounds.width <= width + 1);
    const teacher = dialog
      .locator('[data-analytics-action="instructor_course_favorite"]')
      .first();
    const section = dialog
      .locator('[data-analytics-action="section_favorite"]')
      .first();
    assert.match(
      await teacher.getAttribute("aria-label"),
      locale === "zh" ? /教师与课程/ : /with this course/i,
    );
    assert.match(
      await section.getAttribute("aria-label"),
      locale === "zh" ? /班次/ : /section/i,
    );
    if (width < 640) {
      const a = await teacher.boundingBox(),
        b = await section.boundingBox();
      assert(
        a.y + a.height <= b.y || b.y + b.height <= a.y,
        "teacher and section favorites have separate rows",
      );
    }
    await noOverflow(page, '[role="dialog"]');
    await noOverflow(page, ".course-details");
    await dialog
      .locator('[data-class-number="12345"]')
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `/tmp/section-experience-${width}-${locale}.png`,
    });
    await page
      .getByRole("tab", {
        name: locale === "zh" ? "教学评价与趋势" : "Evaluations & trends",
        exact: true,
      })
      .click();
    const picker = dialog.getByRole("tablist", {
      name: locale === "zh" ? "评价来源" : "Evaluation source",
    });
    const official = picker.getByRole("tab", { name: /OSU/ });
    const unofficial = picker.getByRole("tab", { name: /RMP/ });
    assert.equal(await official.getAttribute("aria-selected"), "true");
    const a = await official.boundingBox(),
      b = await unofficial.boundingBox();
    assert(
      a.x + a.width <= b.x + 1 && Math.abs(a.y - b.y) < 2,
      "Both sources are visible side by side",
    );
    await unofficial.click();
    await unofficial.locator(":scope[aria-selected=true]").waitFor();
    await dialog
      .locator('[data-analytics-area="rmp_reviews"] .we-context-line')
      .waitFor();
    await noOverflow(page, '[role="dialog"]');
    await noOverflow(page, '[data-analytics-area="rmp_reviews"]');
    await noOverflow(page, ".course-details");
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `/tmp/rmp-experience-${width}-${locale}.png`,
    });
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", {
        name: locale === "zh" ? "切换到英文" : "Switch to Chinese",
        exact: true,
      })
      .click();
    await page.waitForTimeout(100);
    assert.equal(
      await page.title(),
      locale === "zh" ? "WahO! | OSU Course Atlas" : "蛙O！ | OSU 课程信息汇总",
    );
    if (width === 1440) {
      await page.locator('header [data-nav-group="saved"]').click();
      await page.getByRole("menu").locator('a[href="/saved"]').click();
      await page.waitForURL("**/saved");
      await page.waitForFunction(() =>
        document.title.startsWith("Saved courses · WahO!"),
      );
      await page.locator("header .brand").click();
      await page.waitForURL((url) => url.pathname === "/");
      await page.waitForFunction(
        () => document.title === "WahO! | OSU Course Atlas",
      );
    }
    assert.deepEqual(errors, []);
    await page.locator(".site-footer").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.locator(".site-footer").scrollIntoViewIfNeeded();
    await noOverflow(page, ".site-footer");
    await page.waitForFunction(() => {
      const control = document
        .querySelector("[data-scroll-top]")
        ?.getBoundingClientRect();
      if (!control) return true;
      return [
        ...document.querySelectorAll("footer a, .footer-disclaimer"),
      ].every((element) => {
        const link = element.getBoundingClientRect();
        return (
          control.right <= link.left ||
          link.right <= control.left ||
          control.bottom <= link.top ||
          link.bottom <= control.top
        );
      });
    });
    await page.screenshot({
      path: `/tmp/footer-experience-${width}-${locale}.png`,
    });
    console.log(
      `PASS ${width}px ${locale}: compact facts, alignment, RMP cloud translation, section actions, source badges, live title and footer`,
    );
    await context.close();
  }
  {
    const { context, page, errors } = await setup({
      width: 390,
      height: 900,
      touch: true,
      paging: true,
      reduced: true,
    });
    await page.locator(".site-footer").scrollIntoViewIfNeeded();
    await page.locator("[data-scroll-top]").waitFor();
    await page.evaluate(() => {
      const widget = document.createElement("div");
      widget.id = "foreign-widget";
      widget.style.cssText =
        "position:fixed;right:16px;bottom:16px;width:220px;height:110px;z-index:220;background:#eee";
      document.body.append(widget);
    });
    const avoids = () => {
      const control = document
        .querySelector("[data-scroll-top]")
        ?.getBoundingClientRect();
      const widget = document
        .querySelector("#foreign-widget")
        ?.getBoundingClientRect();
      return (
        control &&
        widget &&
        (control.right <= widget.left ||
          widget.right <= control.left ||
          control.bottom <= widget.top ||
          widget.bottom <= control.top)
      );
    };
    await page.waitForFunction(avoids);
    await page.evaluate(
      () => (document.querySelector("#foreign-widget").style.height = "240px"),
    );
    await page.waitForFunction(avoids);
    await page.evaluate(() =>
      document.querySelector("#foreign-widget").remove(),
    );
    await page.evaluate(() => {
      const mask = document.createElement("div");
      mask.id = "foreign-mask";
      mask.style.cssText =
        "position:fixed;inset:0;z-index:220;background:rgba(0,0,0,.1)";
      document.body.append(mask);
    });
    await page.waitForFunction(
      () => !document.querySelector("[data-scroll-top]"),
    );
    await page.evaluate(() => document.querySelector("#foreign-mask").remove());
    await page.locator("[data-scroll-top]").waitFor();
    await page.locator("[data-scroll-top]").click();
    await page.waitForFunction(() => scrollY < 3);
    await page.waitForFunction(
      () => !document.querySelector("[data-scroll-top]"),
    );
    for (const [direction, label] of [
      ["next", "第 2 页"],
      ["previous", "第 1 页"],
    ]) {
      await page.locator(".course-pagination").scrollIntoViewIfNeeded();
      await page
        .locator(".course-pagination")
        .getByRole("button", {
          name: direction === "next" ? "下一页" : "上一页",
          exact: true,
        })
        .click();
      await page
        .locator(".course-pagination")
        .getByText(label, { exact: true })
        .waitFor();
      await page.waitForFunction(() => scrollY < 3);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS floating navigation: detect unknown widget, resize avoidance, backdrop hiding/restoration, return to top and both pagination directions",
    );
    await context.close();
  }
  await verifyPinchNavigation(390, 1);
  await verifyPinchNavigation(320, 3);
  await verifyLogoClicks();
  for (const [width, locale] of [
    [1440, "en"],
    [390, "zh"],
    [320, "en"],
  ])
    await verifyUpdateNotice(width, locale);
  await verifyLiveBuildInfo();
  {
    const { context, page, succeed, errors } = await setup({
      width: 390,
      height: 900,
      touch: true,
      fail: true,
    });
    const cloud = page.locator("[data-rmp-cloud]").first();
    await cloud.locator("[data-cloud-word]").first().waitFor();
    await cloud.locator("[data-rmp-cloud-translate]").click();
    await cloud.getByRole("status").waitFor();
    assert.equal(
      await cloud.locator("[data-cloud-word]").first().innerText(),
      "Lots of homework",
    );
    assert.equal(await cloud.getAttribute("data-translated"), null);
    succeed();
    await cloud.locator("[data-rmp-cloud-translate]").click();
    await cloud.locator('[data-cloud-word][lang="zh-CN"]').first().waitFor();
    await cloud.locator("[data-rmp-cloud-translate]").click();
    assert.equal(
      await cloud.locator("[data-cloud-word]").first().innerText(),
      "Lots of homework",
    );
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("course-atlas:translation-mode:v1"),
      ),
      "bilingual",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS cloud recovery: failure preserves original words, retry replaces in place, original toggle preserves global preferences",
    );
    await context.close();
  }
  {
    const { context, page, errors, getBypassRequests } = await setup({
      width: 390,
      height: 900,
      touch: true,
    });
    const logo = page.locator("header [data-debug-logo]");
    for (let index = 0; index < 7; index++) {
      await logo.click();
      await page.waitForTimeout(80);
    }
    await page.getByRole("button", { name: "解锁", exact: true }).waitFor();
    assert.equal(
      await page.locator('[data-debug-tools] input[type="checkbox"]').count(),
      0,
    );
    await page
      .locator('[data-debug-tools] input[type="password"]')
      .fill("wrong");
    await page.getByRole("button", { name: "解锁", exact: true }).click();
    await page
      .locator("[data-debug-tools]")
      .getByRole("alert")
      .filter({ hasText: "密钥不匹配" })
      .waitFor();
    await page
      .locator('[data-debug-tools] input[type="password"]')
      .fill(process.env.GUIDE_TEST_DEBUG_KEY ?? "local-regression-debug-key");
    await page.getByRole("button", { name: "解锁", exact: true }).click();
    await page.getByLabel("出厂预览 · 临时数据层").waitFor();
    await page.getByRole("button", { name: "DEV", exact: true }).click();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "DEV", exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "DEV", exact: true })
        .getAttribute("aria-expanded"),
      "false",
    );
    assert.equal(await page.getByLabel("出厂预览 · 临时数据层").count(), 0);
    await page.getByRole("button", { name: "DEV", exact: true }).click();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByLabel("出厂预览 · 临时数据层").waitFor();
    const original = await page.evaluate(() =>
      localStorage.getItem("course-atlas:saved:v1"),
    );
    await page.getByLabel("出厂预览 · 临时数据层").check();
    await page.waitForLoadState("networkidle");
    await page.getByLabel("出厂预览 · 临时数据层").waitFor();
    assert(await page.getByLabel("出厂预览 · 临时数据层").isChecked());
    assert.equal(
      await page.evaluate(() => localStorage.getItem("course-atlas:saved:v1")),
      original,
    );
    await page.getByRole("button", { name: "DEV", exact: true }).click();
    await page
      .locator('.course-card [data-analytics-action="course_favorite"]')
      .first()
      .click();
    assert.equal(
      await page.evaluate(() => localStorage.getItem("course-atlas:saved:v1")),
      original,
    );
    await page.getByRole("button", { name: "DEV", exact: true }).click();
    await page.getByLabel("出厂预览 · 临时数据层").uncheck();
    await page.waitForLoadState("networkidle");
    const replay = page.getByLabel("重复翻译引导");
    const dev = page.getByRole("button", { name: "DEV", exact: true });
    await replay.check();
    await page.waitForLoadState("networkidle");
    await replay.waitFor();
    assert(await replay.isChecked());
    // DEV covers the first translation action on this phone. Do not ask a
    // new reader to return to an action they have never been able to use.
    const firstAction = page.locator("[data-translation-action]").first();
    await firstAction.evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await page.waitForTimeout(850);
    assert.equal(
      await firstAction.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return !!document
          .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          ?.closest("[data-debug-tools]");
      }),
      true,
    );
    assert.equal(await page.locator("[data-translation-guide]").count(), 0);
    await dev.click();
    await page.getByRole("heading", { name: "试试一键翻译" }).waitFor();
    // The guide ignores taps carried across its first 350ms.
    await page.waitForTimeout(450);
    await page.getByRole("button", { name: "跳过翻译引导" }).tap();
    await page.locator("[data-translation-guide]").waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("course-atlas:translation-guide:v1"),
      ),
      "done",
    );
    await dev.click();
    await replay.uncheck();
    await page.waitForLoadState("networkidle");
    assert.equal(await page.locator("[data-translation-guide]").count(), 0);
    await page.getByLabel("绕过应用 / HTTP 缓存").check();
    await page.waitForLoadState("networkidle");
    await page.locator("[data-rmp-preview]").first().scrollIntoViewIfNeeded();
    await page.locator("[data-rmp-preview] li").first().waitFor();
    assert(getBypassRequests() > 0, "cache bypass reaches requests");
    await page.getByLabel("本会话不上传 Umami").check();
    await page.waitForLoadState("networkidle");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("umami.disabled")),
      "1",
    );
    assert.equal(
      await page.evaluate(() => window.umamiBeforeSend("event", {})),
      false,
    );
    await page.getByLabel("本会话不上传 Umami").uncheck();
    await page.waitForLoadState("networkidle");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("umami.disabled")),
      null,
    );
    await page.getByRole("button", { name: "隐藏调试工具" }).click();
    assert.equal(await page.locator("[data-debug-tools]").count(), 0);
    for (let index = 0; index < 7; index++) {
      await logo.click();
      await page.waitForTimeout(80);
    }
    await page.getByLabel("出厂预览 · 临时数据层").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS production debug: seven taps, locked tools, wrong and correct keys, isolated factory state, guide replay, cache bypass, Umami opt-out and hide/reopen",
    );
    await context.close();
  }
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    console.error(
      await activePage.evaluate(() => ({
        text: document.body.innerText.slice(-1600),
        title: document.title,
      })),
    );
    await activePage.screenshot({ path: "/tmp/course-experience-failure.png" });
  }
  throw error;
} finally {
  await browser.close();
}
