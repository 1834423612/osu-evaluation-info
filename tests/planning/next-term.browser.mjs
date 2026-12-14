import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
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
  for (const [locale, width, blocked] of [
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
    const { plan, catalog, tree, sample, example } = fixture();
    let changeOnVerify = false;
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
      if (u.origin !== base || u.pathname.startsWith("/_vercel"))
        return r.abort();
      if (u.pathname.startsWith("/api/")) calls.push(u.pathname + u.search);
      if (request.method() !== "GET")
        return r.fulfill({ status: 503, json: {} });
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
      await p.goto(base + "/planning");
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
      assert.equal(await panel.locator("article").count(), 2);
      assert.match(await panel.innerText(), /6 \/ 15/);
      await p.waitForTimeout(200);
      await p.screenshot({ path: dir + "/suggested-" + width + ".png" });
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
      await p.screenshot({ path: dir + "/sequence-" + width + ".png" });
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
          url.includes("view=catalog&program=25&version=75&campus=MNS"),
        ),
      );
      assert(
        calls.some((url) => url.includes("view=sample&program=25&example=")),
      );
      await panel
        .getByRole("combobox", { name: t("Target semester", "目标学期") })
        .click();
      await p
        .getByRole("option", { name: t("Autumn 2027", "2027 秋季") })
        .click();
      await panel.getByText(/No published catalog|暂无已发布目录/).waitFor();
      assert.equal(await bundle.count(), 0);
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
      await bundle.click();
      await p.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).semesters.some(
            (s) => s.term === "Spring2027" && s.courses.length === 2,
          ),
        PLAN_STORAGE_KEY,
      );
      const placed = await p.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).semesters[0].courses,
        PLAN_STORAGE_KEY,
      );
      assert.deepEqual(
        placed.map((c) => c.credits),
        [3, 3],
      );
      assert.deepEqual(errors, []);
      console.log(
        "Semester recommendation, scope and source checks passed",
        locale,
        width,
      );
    } catch (e) {
      console.log(
        errors,
        (await p.locator("body").innerText()).slice(-780),
        calls.slice(-12),
      );
      await p.screenshot({ path: dir + "/error-" + width + ".png" });
      throw e;
    }
    await context.close();
  }
} finally {
  await browser.close();
}
