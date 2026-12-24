import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { officialEndpointPlan } from "../../src/lib/catalog/official-endpoints.ts";
import { fixture } from "./next-term-fixture.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const dir = process.env.PLANNING_NEXT_TERM_OUTPUT ?? ".cache/next-term";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [locale, width, blocked, campus = "MNS", origin] of [
    ["en", 1440, false, "COL"],
    ["zh", 390, false, "COL", "NWK"],
    ["en", 1440, false, "LMA"],
    ["zh", 390, false, "MRN"],
    ["zh", 320, false, "NWK"],
    ["en", 1440, false, "WST"],
    ["en", 1440],
    ["zh", 390],
    ["en", 320],
    ["zh", 390, true],
    ["en", 1440, true],
    ["zh", 320, "review"],
    ["en", 390, "review"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 970 },
      reducedMotion: "reduce",
    });
    const { plan, catalog, tree, sample, example } = fixture(campus);
    if (campus !== "COL") plan.schedule.campuses.Autumn2027 = "COL";
    if (origin)
      plan.schedule.campuses = { Autumn2026: origin, Spring2027: campus };
    const capture = campus === "MNS" ? width : campus + "-" + width;
    let changeOnVerify = false,
      lateRating = false;
    const ratingStarted = Promise.withResolvers(),
      releaseRating = Promise.withResolvers();
    const now = "2026-11-12T16:00:00.000Z";
    catalog.offerings.forEach((offering, i) =>
      Object.assign(offering, {
        courseId: String(4000 + i),
        offering: "1",
        fetchedAt: now,
      }),
    );
    const live = {
      source: "official-availability",
      fetchedAt: now,
      enrollmentStatus: "Open",
      isOpen: true,
      availableSeats: 8,
      enrollmentCapacity: 30,
      enrollmentTotal: 22,
      waitlistCapacity: 10,
      waitlistTotal: 0,
    };
    const checkedClasses = [];
    const initial = blocked
      ? addPlanningCourse(
          plan,
          { subject: "CSE", number: "2123" },
          "Spring2027",
          () => "locked-course",
        )
      : plan;
    if (blocked)
      catalog.offerings.push({
        ...catalog.offerings[1],
        code: "CSE 2123",
        rules:
          blocked === "review"
            ? [
                {
                  kind: "prerequisite",
                  expression: { op: "permission" },
                  mentions: [],
                  text: "Prereq: Permission of the instructor or department.",
                  parse: "conditional_expression",
                },
              ]
            : [
                {
                  kind: "prerequisite",
                  expression: { op: "course", code: "CSE 1223" },
                  mentions: ["CSE 1223"],
                  text: "Prereq: CSE 1223.",
                  parse: "exact_expression",
                },
              ],
      });
    const t = (en, zh) => (locale === "en" ? en : zh);
    const calls = [],
      errors = [];
    await context.addInitScript(
      ({ key, plan, locale }) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem(key, JSON.stringify(plan));
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      },
      { key: PLAN_STORAGE_KEY, plan: initial, locale },
    );
    await context.route("**/*", (r) => {
      const request = r.request(),
        u = new URL(request.url()),
        q = u.searchParams;
      if (
        u.href.startsWith("https://content.osu.edu/v2/classes/availability?") ||
        (u.origin === base &&
          u.pathname === "/api/catalog/availability" &&
          q.has("courseId"))
      ) {
        checkedClasses.push(q.get("courseId"));
        return r.fulfill({
          json:
            u.origin === base
              ? { availability: live }
              : { status: "success", data: { availability: live } },
        });
      }
      if (u.origin !== base || u.pathname.startsWith("/_vercel"))
        return r.abort();
      if (u.pathname.startsWith("/api/")) calls.push(u.pathname + u.search);
      if (
        u.pathname === "/api/evaluations" &&
        request.method() === "POST" &&
        lateRating
      ) {
        const body = request.postDataJSON();
        assert.deepEqual(Object.keys(body), ["courses"]);
        assert.equal(body.courses.length, 2);
        for (const row of body.courses) {
          assert.deepEqual(Object.keys(row).sort(), [
            "campusCode",
            "catalogNumber",
            "id",
            "instructors",
            "subject",
          ]);
          assert.equal(row.campusCode, campus);
          assert.deepEqual(row.instructors, []);
        }
        ratingStarted.resolve();
        return releaseRating.promise
          .then(() =>
            r.fulfill({
              json: {
                summaries: {
                  "CSE 1223": {
                    primary: {
                      instrument: "SEI",
                      score: 4.99,
                      responseCount: 10,
                    },
                  },
                },
              },
            }),
          )
          .catch(() => {});
      }
      if (request.method() !== "GET")
        return r.fulfill({ status: 503, json: {} });
      if (u.pathname === "/api/planning/knowledge") {
        const scope = {
          program: "TEST-BA",
          version: "75",
          career: "UGRD",
          campus,
          population: "all",
          track: "all",
          requirementTerm: "AU2026",
        };
        assert.deepEqual(Object.fromEntries(q), {
          ...scope,
          term: "SP2027",
          page: "1",
        });
        return r.fulfill({
          json: {
            scope,
            term: "SP2027",
            referenceEdition: tree.edition,
            catalogPublication: catalog.publication,
            knowledgeRelease: "a".repeat(64),
            hasMore: false,
            items: [8, 2].map((weeklyHours, i) => ({
              course: "CSE 1223",
              term: "SP2027",
              claim: String(i + 1).repeat(64),
              source: "https://cse.osu.edu/guide",
              kind: "workload",
              status: "approved",
              classNumber: String(12001 + i),
              weeklyHours,
              from: "AU2026",
              untilExclusive: "AU2027",
            })),
          },
        });
      }
      if (u.pathname === "/api/catalog/availability")
        return r.fulfill({ json: officialEndpointPlan("availability") });
      if (u.pathname === "/api/catalog/course" && q.has("catalog")) {
        const idx = catalog.offerings.findIndex(
          (row) => row.code === q.get("subject") + " " + q.get("catalog"),
        );
        if (idx < 0) return r.fulfill({ status: 404, json: {} });
        const { courseId } = catalog.offerings[idx];
        const identity = {
          courseId,
          termCode: "1272",
          campusCode: q.get("campus")?.toUpperCase(),
        };
        const course = {
          ...identity,
          id: courseId,
          subject: q.get("subject"),
          catalogNumber: q.get("catalog"),
          academicCareer: "Undergraduate",
          creditsMin: 3,
          creditsMax: 3,
          sectionsPartial: false,
          sections: [
            {
              ...identity,
              id: String(idx),
              courseOfferingNumber: "1",
              classNumber: String(12000 + idx),
              section: "0010",
              component: "Lecture",
              instructors: [],
              sessionCode: "1",
              session: "Full",
              instructionMode: "P",
              meetings: [
                {
                  days: [idx],
                  startDate: "2027-01-11",
                  endDate: "2027-04-20",
                  startTime: "10:00",
                  endTime: "11:00",
                  location: "Hall",
                },
              ],
            },
          ],
        };
        if (idx === 1)
          course.sections.push({
            ...course.sections[0],
            id: "2",
            classNumber: "12002",
            section: "0020",
          });
        return r.fulfill({ json: { course } });
      }
      if (u.pathname === "/api/auth/get-session")
        return r.fulfill({ json: null });
      if (u.pathname === "/api/account/access")
        return r.fulfill({
          json: {
            accountId: null,
            admin: false,
            development: false,
            expiresAt: null,
          },
        });
      if (u.pathname === "/api/planning/reference") {
        const view = q.get("view");
        if (view === "tree") return r.fulfill({ json: tree });
        if (view === "catalog" && changeOnVerify) {
          changeOnVerify = false;
          return r.fulfill({
            json: { ...catalog, publication: "replacement-edition" },
          });
        }
        if (view === "catalog")
          return r.fulfill({ json: { ...catalog, campus: q.get("campus") } });
        if (view === "examples")
          return r.fulfill({
            json: {
              edition: tree.edition,
              samples: [
                sample,
                {
                  ...sample,
                  id: "2".repeat(24),
                  title: "Not my version",
                  verifiedVersion: 885,
                },
              ],
            },
          });
        if (view === "sample") return r.fulfill({ json: example });
      }
      if (u.pathname.startsWith("/api/"))
        return r.fulfill({ status: 503, json: {} });
      return r.continue();
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(8500);
    await p.clock.setFixedTime(new Date("2026-11-12T16:00:00Z"));
    try {
      await p.goto(base + "/planning", {
        timeout: 45000,
        waitUntil: "domcontentloaded",
      });
      await p
        .getByText(/BDP.*Synthetic Arts/)
        .first()
        .waitFor();
      await p.waitForTimeout(450);
      if (width < 1000)
        await p
          .getByRole("button", {
            name: t("Add courses", "添加课程"),
            exact: true,
          })
          .first()
          .click();
      await p
        .getByRole("button", { name: t("Suggested", "推荐课程"), exact: true })
        .click();
      const panel = p.locator(
        '[data-analytics-area="planning_recommendations"]',
      );
      const bundle = panel.getByRole("button", {
        name: t("Add combination to board", "将组合加入看板"),
      });
      await bundle.waitFor();
      if (blocked) {
        await panel.locator("[data-existing-conflict]").waitFor();
        assert.match(await panel.innerText(), /CSE 2123/);
        assert.match(
          await panel.locator("[data-existing-conflict]").innerText(),
          blocked === "review" ? /Permission of the instructor/ : /CSE 1223/,
        );
        assert(await bundle.isDisabled());
        assert.equal(await panel.locator("article").count(), 0);
        await p.screenshot({
          path:
            dir +
            (blocked === "review" ? "/review-" : "/blocked-") +
            width +
            ".png",
        });
        assert.deepEqual(errors, []);
        console.log("Verified locked-course warning", locale, width);
        await context.close();
        continue;
      }
      assert(await bundle.isEnabled());
      const campusReview = panel.locator("[data-campus-review]");
      if (origin) {
        assert.match(await campusReview.innerText(), /转到 Columbus 主校/);
        assert.match(await campusReview.innerText(), /专业准入/);
      } else assert.equal(await campusReview.count(), 0);
      assert.equal(await panel.locator("article").count(), 2);
      assert.match(await panel.innerText(), /6 \/ 15/);
      await p.waitForTimeout(200);
      await p.screenshot({ path: dir + "/suggested-" + capture + ".png" });
      await panel
        .getByRole("button", { name: /Semester, workload|调整学期/ })
        .click();
      const select = panel.getByRole("combobox", {
        name: /Official sample|官方样表/,
      });
      await select.click();
      assert.equal(
        await p.getByRole("option", { name: /Not my version/ }).count(),
        0,
      );
      await p.getByRole("option", { name: /Starting with Calculus/ }).click();
      await panel.getByText(/Appears elsewhere|出现在样表其他学期/).waitFor();
      assert(!/HISTORY 1000|98 hours/.test(await panel.innerText()));
      await p.screenshot({ path: dir + "/sequence-" + capture + ".png" });
      assert(
        !(await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )),
      );
      assert(
        !(await panel.evaluate((el) => el.scrollWidth > el.clientWidth + 1)),
      );
      assert(!calls.some((url) => url.includes("curricula?samples=1")));
      assert(
        calls.some((url) =>
          url.includes("view=catalog&program=25&version=75&campus=" + campus),
        ),
      );
      assert(
        calls.some((url) => url.includes("view=sample&program=25&example=")),
      );
      const catalogs = calls.filter((url) =>
        url.includes("view=catalog&program=25&version=75&"),
      );
      assert(
        catalogs.every(
          (url) => new URL(url, base).searchParams.get("campus") === campus,
        ),
      );
      lateRating = true;
      await panel
        .getByRole("button", {
          name: /Load up to 24 ratings|查询最多 24 门的评分/,
        })
        .click();
      await Promise.race([
        ratingStarted.promise,
        new Promise((_, reject) =>
          setTimeout(() => reject(Error("rating not requested")), 5000),
        ),
      ]);
      await panel
        .getByRole("combobox", { name: t("Target semester", "目标学期") })
        .click();
      await p
        .getByRole("option", { name: t("Autumn 2027", "2027 秋季") })
        .click();
      await panel.getByText(/No published catalog|暂无已发布目录/).waitFor();
      assert.equal(await bundle.count(), 0);
      lateRating = false;
      releaseRating.resolve();
      await panel
        .getByRole("combobox", { name: t("Target semester", "目标学期") })
        .click();
      await p
        .getByRole("option", { name: t("Spring 2027", "2027 春季") })
        .click();
      if (width === 390) {
        changeOnVerify = true;
        await bundle.click();
        await panel
          .getByText(/目录或方案有变|catalog or plan changed/)
          .waitFor();
        assert.equal(
          await p.evaluate(
            (key) => JSON.parse(localStorage.getItem(key)).semesters.length,
            PLAN_STORAGE_KEY,
          ),
          0,
        );
        await bundle.waitFor();
      }
      assert.doesNotMatch(await panel.innerText(), /4\.99/);
      const check = panel.getByRole("button", {
        name: t("Check sections and seats", "核对班次与余位"),
      });
      await check.focus();
      await p.keyboard.press("Enter");
      const witness = panel.locator('[data-term-section-result="confirmed"]');
      await witness.waitFor({ timeout: 15000 });
      assert.match(await witness.innerText(), /12000/);
      assert.match(await witness.innerText(), /12001/);
      assert(
        !(await panel.evaluate((el) => el.scrollWidth > el.clientWidth + 1)),
      );
      await p.screenshot({ path: dir + "/checked-" + capture + ".png" });
      assert(!calls.some((url) => url.startsWith("/api/planning/knowledge")));
      const preference = panel.getByRole("switch", {
        name: /fewer documented weekly hours|优先选择已核实周负担/,
      });
      await preference.click();
      assert.equal(await witness.count(), 0);
      await check.click();
      await witness.waitFor({ timeout: 15000 });
      assert.match(await witness.innerText(), /12002/);
      assert.match(await panel.innerText(), /1\/2/);
      assert(
        !(await panel.evaluate((el) => el.scrollWidth > el.clientWidth + 1)),
      );
      await p.screenshot({ path: dir + "/workload-" + capture + ".png" });
      const beforeSave = checkedClasses.length;
      await bundle.click();
      await p.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).semesters.some(
            (s) => s.term === "Spring2027" && s.courses.length === 2,
          ),
        PLAN_STORAGE_KEY,
      );
      assert(checkedClasses.length >= beforeSave + 3);
      const placed = await p.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).semesters[0].courses,
        PLAN_STORAGE_KEY,
      );
      assert.deepEqual(
        placed.map((c) => c.credits),
        [3, 3],
      );
      assert(placed.every((row) => row.catalogPlacement.campus === campus));
      const details = calls.filter(
        (url) =>
          url.startsWith("/api/catalog/course?") && url.includes("catalog="),
      );
      assert(
        details.length >= 2 &&
          details.every(
            (url) =>
              new URL(url, base).searchParams.get("campus") ===
              campus.toLowerCase(),
          ),
      );
      assert.deepEqual(errors, []);
      console.log(
        "Semester recommendation, scope and source checks passed",
        campus,
        locale,
        width,
      );
    } catch (e) {
      console.log(
        errors,
        (await p.locator("body").innerText()).slice(-780),
        calls.slice(-12),
      );
      await p.screenshot({ path: dir + "/error-" + capture + ".png" });
      throw e;
    }
    await context.close();
  }
} finally {
  await browser.close();
}
