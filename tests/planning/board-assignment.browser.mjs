import assert from "node:assert/strict";
import { localOrigin } from "../ui-review/routes.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { course } from "../user-data/fixtures.mjs";
import { fixture } from "./next-term-fixture.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3000",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const mode of [
    "default",
    "browse",
    "reuse",
    "wrong career",
    "wrong campus",
    "wrong term",
    "ambiguous",
  ]) {
    const { plan: seed } = fixture();
    const code = { subject: "MATH", number: "1151" };
    let n = 0;
    const plan =
      mode === "reuse"
        ? addPlanningCourse(seed, code, "Autumn2026", () => "reused-" + ++n)
        : seed;
    plan.schedule.campuses.Autumn2026 = "COL";
    if (mode === "default") plan.schedule.terms.unshift("Autumn2026");
    const term = mode === "reuse" ? "1268" : "1272";
    const campus = mode === "reuse" ? "COL" : "MNS";
    const hours = mode === "reuse" ? 5 : 3;
    const queries = [],
      errors = [];
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    });
    try {
      await ctx.addInitScript(
        ({ plan, key }) => {
          localStorage.setItem(key, JSON.stringify(plan));
          localStorage.setItem("course-atlas:locale:v1", "en");
          localStorage.setItem("course-atlas:translation-guide:v1", "done");
        },
        { plan, key: PLAN_STORAGE_KEY },
      );
      await ctx.route("**/*", (r) => {
        const req = r.request(),
          u = new URL(req.url());
        if (u.origin !== base || req.method() !== "GET") return r.abort();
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
        if (
          u.pathname === "/api/catalog/facets" ||
          u.pathname === "/api/catalog/search"
        )
          return r.fulfill({
            json: {
              courses: [],
              filters: [],
              terms: [{ code: "1268", label: "Autumn 2026" }],
            },
          });
        if (u.pathname === "/api/catalog/course") {
          const q = Object.fromEntries(u.searchParams);
          if (q.subject !== "MATH" || q.catalog !== "1151")
            return r.fulfill({ status: 404, json: {} });
          queries.push(q);
          const credits = q.term === "1268" ? 5 : 3;
          return r.fulfill({
            json: {
              course: {
                ...course,
                term: q.term === "1268" ? "Autumn 2026" : "Spring 2027",
                campus: q.campus === "col" ? "Columbus" : "Mansfield",
                termCode: mode === "wrong term" ? "1268" : q.term,
                campusCode:
                  mode === "wrong campus" ? "COL" : q.campus.toUpperCase(),
                academicCareer:
                  mode === "wrong career" ? "Graduate" : "Undergraduate",
                academicCareers:
                  mode === "ambiguous"
                    ? ["Graduate", "Undergraduate"]
                    : undefined,
                creditsMin: credits,
                creditsMax: credits,
              },
            },
          });
        }
        if (u.pathname.startsWith("/api/"))
          return r.fulfill({ status: 503, json: {} });
        return r.continue();
      });
      const p = await ctx.newPage();
      p.setDefaultTimeout(9500);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (msg) => {
        if (
          msg.type() === "error" &&
          !msg.text().includes("Failed to load resource")
        )
          console.log("board", msg.text().slice(0, 1800));
      });
      await p.clock.setFixedTime(new Date("2026-11-12T16:00:00Z"));
      await p.goto(base + "/planning");
      await p
        .getByText(/BDP.*Synthetic Arts/)
        .first()
        .waitFor();
      const panel = p.getByRole("region", {
        name: "Semester course assistant",
      });
      if (mode === "browse") {
        await panel
          .getByRole("button", { name: "Search", exact: true })
          .click();
        await panel.getByRole("combobox", { name: "Catalog term" }).click();
        await p
          .getByRole("option", { name: "Autumn 2026", exact: true })
          .click();
        await panel
          .getByRole("button", { name: "Requirements", exact: true })
          .click();
      }
      await panel.getByRole("searchbox").fill("MATH1151");
      const add = panel.getByRole("button", {
        name: /^(Assign to requirement|Add) MATH 1151/,
      });
      await add.waitFor().catch(async (e) => {
        console.error(await panel.innerText());
        throw e;
      });
      if (mode === "browse" || mode === "reuse") {
        await panel
          .getByRole("button", { name: "MATH 1151", exact: true })
          .click();
        const dialog = p.getByRole("dialog");
        await dialog
          .getByText(mode === "reuse" ? "Autumn 2026" : "Spring 2027", {
            exact: true,
          })
          .first()
          .waitFor();
        await dialog.getByText("Calculus I", { exact: true }).first().waitFor();
        await dialog
          .getByRole("button", { name: "Close", exact: true })
          .last()
          .click();
      }
      await add.click();
      await p.waitForFunction(
        (key) => JSON.parse(localStorage.getItem(key)).allocations.length > 0,
        PLAN_STORAGE_KEY,
      );
      const saved = await p.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      );
      const assignment = saved.allocations[0];
      const group = saved.schedule.groups.find(
        (g) => g.requirementId === assignment.requirementId,
      );
      const matches = saved.semesters.flatMap((s) =>
        s.courses.filter((c) => c.subject === "MATH").map(() => s.term),
      );
      assert.deepEqual(matches, [
        mode === "reuse" ? "Autumn2026" : "Spring2027",
      ]);
      assert(queries.length > 0);
      for (const q of queries) {
        const params = new URLSearchParams(q);
        params.delete("mode");
        params.delete("archive");
        assert.deepEqual(Object.fromEntries(params), {
          subject: "MATH",
          catalog: "1151",
          campus: campus.toLowerCase(),
          term,
        });
      }
      const valid = ["default", "browse", "reuse"].includes(mode);
      assert.equal(
        group.credits?.[assignment.courseId],
        valid ? hours : undefined,
        mode,
      );
      const card = p.locator(
        '[data-planned-id="' + assignment.courseId + '"] .course-credits',
      );
      await card.filter({ hasText: valid ? hours + " cr" : "—" }).waitFor();
      const assignedCard = p.locator(
        '[data-planned-id="' + assignment.courseId + '"]',
      );
      const links = assignedCard.locator("[data-requirement-links]");
      assert.equal(
        await links.getAttribute("data-needs-review"),
        String(!valid),
      );
      if (mode === "default") {
        await assignedCard
          .getByRole("combobox", { name: "Move MATH 1151" })
          .click();
        await p.locator('[data-choice-value="Autumn2026"]').click();
        const review = p.getByRole("dialog", { name: /MATH 1151/ });
        await links.press("Enter");
        await review.getByRole("button", { name: /Use 5 credits/ }).click();
        await p.waitForFunction((key) => {
          const plan = JSON.parse(localStorage.getItem(key));
          return plan.semesters
            .flatMap((s) => s.courses)
            .some(
              (c) =>
                c.catalogPlacement?.term === "Autumn2026" &&
                c.catalogPlacement.campus === "COL" &&
                c.catalogPlacement.hours === 5,
            );
        }, PLAN_STORAGE_KEY);
        await review.waitFor({ state: "hidden" });
        await links.filter({ hasText: "Linked requirements" }).waitFor();
        assert.ok(await links.evaluate((el) => el === document.activeElement));
        await links.press("Enter");
        await review.getByRole("button", { name: /Unlink/ }).click();
        await p
          .getByRole("dialog")
          .getByRole("button", { name: "Unlink", exact: true })
          .click();
        await p.waitForFunction((key) => {
          const plan = JSON.parse(localStorage.getItem(key));
          return !plan.allocations.length && !plan.schedule.groups.length;
        }, PLAN_STORAGE_KEY);
        await assignedCard.waitFor({ timeout: 3000 }).catch(async (exc) => {
          console.log(errors);
          console.log(
            await p.evaluate((key) => {
              const m = JSON.parse(localStorage.getItem(key));
              return [
                m.semesters.map((s) =>
                  s.courses.map((c) => [c.id, c.subject, c.number]),
                ),
                m.schedule.placements,
              ];
            }, PLAN_STORAGE_KEY),
          );
          console.log((await p.locator("body").innerText()).slice(-1450));
          throw exc;
        });
        assert.equal(await assignedCard.count(), 1);
        assert.equal(await links.count(), 0);
        await p.waitForFunction(
          (id) =>
            document.activeElement?.closest("[data-planned-id]")?.dataset
              .plannedId === id,
          assignment.courseId,
        );
      }
      assert.deepEqual(errors, []);
      console.log("Board assignment passed", mode);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
