// DEV-INFO and release02 both use their own catalog and solver. Only section
// times and seats are synthetic, keyed from the catalog the UI actually reads.
import assert from "node:assert/strict";
import { reviewSave } from "./study-pages.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { studyReviewScenario as scenario } from "../../scripts/dev-db/scenarios.mjs";
import { officialEndpointPlan } from "../../src/lib/catalog/official-endpoints.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3218",
);
const output = process.env.PLANNING_TEST_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const frozen = process.env.PLANNING_SECTIONS_REFERENCE === "release02";
const program = frozen ? { code: "INFOSYS-BS", program: 918 } : scenario;
const now = "2026-12-15T16:00:00.000Z";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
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
function offering(row, campus, n, mode) {
  const [subject, catalogNumber] = row.code.split(" ");
  const identity = {
    publication: row.publication,
    courseId: row.courseId,
    termCode: row.term,
    campusCode: campus,
    courseOfferingNumber: row.offering,
  };
  const online = n === 3;
  const missing = mode === "unknown" && n === 3;
  const day = n % 3;
  const h = String(8 + Math.floor(n / 3) * 2).padStart(2, "0");
  const section = {
    ...identity,
    id: String(n),
    classNumber: String(12001 + n),
    section: "0010",
    component: "Lecture",
    sessionCode: "1",
    session: "Full",
    instructionMode: online ? "DL" : "P",
    instructors: [],
    meetings: missing
      ? []
      : [
          {
            days: [online ? 3 : day],
            startDate: "2027-01-11",
            endDate: "2027-04-20",
            startTime: h + ":00",
            endTime: String(Number(h) + 1).padStart(2, "0") + ":00",
            location: online ? "Online" : "Hall",
          },
        ],
  };
  return {
    ...identity,
    id: row.courseId,
    subject,
    catalogNumber,
    title: row.title,
    academicCareer: "Undergraduate",
    creditsMin: row.min ?? row.credits,
    creditsMax: row.max ?? row.credits,
    sectionsPartial: false,
    sections: [section],
  };
}
async function exercise(width, locale, mode) {
  const t = (en, zh) => (locale === "zh" ? zh : en);
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 820 : 970 },
    hasTouch: width < 500,
    locale: t("en-US", "zh-CN"),
    colorScheme: width < 500 ? "dark" : "light",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [],
    rows = new Map(),
    publications = new Map(),
    read = new Map();
  let seats = 0,
    failing = mode === "recover",
    loads = 0;
  const canary = "private-section-case";
  let gate = ["cancel", "deadline"].includes(mode)
    ? Promise.withResolvers()
    : null;
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date(now));
    await page.addInitScript((loc) => {
      localStorage.setItem("course-atlas:locale:v1", loc);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    await context.route("**/*", async (route) => {
      const request = route.request(),
        u = new URL(request.url()),
        q = u.searchParams;
      if (
        /private-section-case|travelMinutes|sameDays|heavyLimit|fixedDays|workRequest/i.test(
          decodeURIComponent(request.url()) + " " + (request.postData() ?? ""),
        )
      )
        errors.push("private request");
      if (
        u.href.startsWith("https://content.osu.edu/v2/classes/availability?") ||
        (u.origin === base &&
          u.pathname === "/api/catalog/availability" &&
          q.has("courseId"))
      ) {
        seats++;
        if (failing)
          return route.fulfill({ status: 503, json: { message: canary } });
        return route.fulfill({
          json:
            u.origin === base
              ? { availability: live }
              : { status: "success", data: { availability: live } },
        });
      }
      if (
        u.origin !== base ||
        request.method() !== "GET" ||
        u.pathname.startsWith("/_vercel")
      )
        return route.abort();
      if (u.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (u.pathname === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            accountId: null,
            development: false,
            expiresAt: null,
          },
        });
      if (u.pathname === "/api/catalog/availability")
        return route.fulfill({ json: officialEndpointPlan("availability") });
      if (u.pathname === "/api/planning/reference") {
        if (["workload", "catalog"].includes(q.get("view"))) {
          const response = await route.fetch();
          const json = await response.json();
          if (json.publication)
            publications.set(q.get("campus"), json.publication);
          for (const row of json.offerings ?? [])
            rows.set([q.get("campus"), row.term, row.code].join("|"), {
              ...row,
              publication: publications.get(q.get("campus")),
            });
          return route.fulfill({ response, json });
        }
        return route.continue();
      }
      if (u.pathname === "/api/catalog/course") {
        loads++;
        assert.equal(q.get("term"), "1272");
        const campus = q.get("campus").toUpperCase();
        const key = [
          campus,
          q.get("term"),
          q.get("subject") + " " + q.get("catalog"),
        ].join("|");
        const row = rows.get(key);
        assert.ok(row, "Section query outside public catalog: " + key);
        assert.ok(row.publication, "Missing publication");
        if (!read.has(key)) read.set(key, read.size);
        if (gate) await gate.promise;
        return route.fulfill({
          json: {
            course: offering(row, campus, read.get(key), mode),
            fetchedAt: now,
          },
        });
      }
      if (u.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    console.log("Checking", program.code, width, locale, mode);
    await page.goto(base + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill(program.code);
    await page.locator("#ref-program-" + program.program).click();
    await button(t("Preview schedule", "生成排课预览")).click();
    await page.locator("[data-study-export]").waitFor({ timeout: 60000 });
    const tab = (name) =>
      name === "save"
        ? reviewSave(page)
        : page.locator('[data-study-tab="' + name + '"]').click();
    await tab("sections");
    const pane = page.locator("[data-study-sections]");
    assert.equal(await pane.count(), 1, "No opt-in for published sections");
    const shot = async (label) => {
      if (output)
        await pane.screenshot({
          path: output + "/" + locale + "-" + width + "-" + label + ".png",
          animations: "disabled",
        });
    };
    const open = pane.locator("[data-section-open]");
    await open.press("Enter");
    const term = pane.locator("[data-section-term]");
    assert.equal(await term.inputValue(), "1272");
    assert.deepEqual(
      await term.locator("option").evaluateAll((o) => o.map((el) => el.value)),
      ["1272"],
    );
    assert.equal(
      loads,
      0,
      "Opting into the settings did not authorize a query",
    );
    assert.equal(seats, 0);
    const run = pane.locator("[data-section-run]");
    await pane.locator('[data-work-pattern="same"]').press("Space");
    const travel = pane.getByRole("spinbutton");
    const range = pane.locator("summary").first();
    await range.press("Enter");
    await travel.fill("-1");
    assert.ok(await run.isDisabled());
    await travel.fill("55");
    await pane.locator('[data-work-count="0"]').press("Space");
    await pane.locator('[data-work-pattern="fixed"]').press("Space");
    assert.ok(await pane.locator('[data-work-day="0"]').isDisabled());
    assert.ok(await run.isDisabled());
    await pane.locator('[data-work-count="0"]').press("Space");
    await range.press("Enter");
    for (const n of [3, 4])
      await pane.locator('[data-work-day="' + n + '"]').press("Space");
    await shot("controls");
    const start = Date.now();
    await run.press("Enter");
    const result = pane.locator("[data-section-status]");
    if (gate) {
      await pane.locator("[data-section-cancel]").waitFor();
      if (mode === "deadline") {
        await pane
          .getByRole("alert")
          .filter({ hasText: /timed out|超时/ })
          .waitFor({ timeout: 52000 });
        const elapsed = Date.now() - start;
        assert.ok(elapsed >= 44500 && elapsed < 52000);
        console.log("PASS real deadline", elapsed, "ms");
      } else await pane.locator("[data-section-cancel]").press("Enter");
      gate.resolve();
      gate = null;
      await page.waitForFunction(() =>
        document.activeElement?.hasAttribute("data-section-run"),
      );
      assert.equal(await result.count(), 0);
      await run.press("Enter");
    }
    const settled = async () => {
      await result.waitFor({ timeout: 45000 });
      const status = await result.getAttribute("data-section-status");
      console.log(
        status,
        { loads, seats, rows: read.size },
        (await result.innerText()).slice(0, 180),
      );
      assert.doesNotMatch(
        await result.innerText(),
        /private-section-case|\b1 days\b/,
      );
      const notice = result.getByRole("status");
      assert.ok(
        await notice.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return (
            document.activeElement === el &&
            box.top >= 0 &&
            box.bottom <= window.innerHeight &&
            [box.top + 6, box.bottom - 6].every((y) =>
              el.contains(
                document.elementFromPoint(box.left + box.width / 2, y),
              ),
            )
          );
        }),
        "Focused result hidden by a sticky toolbar",
      );
      if (width < 500) {
        assert.ok(
          await result.locator("[data-work-stats] dd").evaluateAll((cells) =>
            cells.every((cell) => {
              const box = cell.getBoundingClientRect(),
                y = box.top + box.height / 2;
              return (
                y >= innerHeight ||
                cell.contains(
                  document.elementFromPoint(box.left + box.width / 2, y),
                )
              );
            }),
          ),
          "A floating action obscures the weekly summary",
        );
      }
      if (output)
        await page.screenshot({
          path:
            output +
            "/" +
            locale +
            "-" +
            width +
            "-" +
            status +
            "-" +
            loads +
            "-viewport.png",
          animations: "disabled",
        });
      return status;
    };
    if (failing) {
      assert.equal(await settled(), "review");
      assert.ok(seats > 0);
      failing = false;
      await shot("unavailable");
      await run.press("Enter");
    }
    const status = await settled();
    assert.ok(loads > 0);
    await shot("result");
    if (mode === "unknown") {
      assert.equal(status, "review");
      assert.match(await result.innerText(), /unverified|unknown|核对|待核/i);
    } else {
      assert.equal(status, "confirmed");
      assert.ok(seats >= 4);
      assert.match(await result.innerText(), /exam|考试/i);
      assert.match(await result.innerText(), /Thu|周四/);
      assert.match(await result.innerText(), /Fri|周五/);
      await pane.locator("[data-work-weeks] summary").press("Enter");
      assert.ok((await pane.locator("[data-work-week]").count()) > 10);
      assert.ok(
        await pane.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await shot("weeks");
      if (mode === "ok") {
        const initial = await page.evaluate(
          (k) => localStorage.getItem(k),
          PLAN_STORAGE_KEY,
        );
        await page.clock.setFixedTime(new Date(Date.parse(now) + 360000));
        const ack = page.getByRole("checkbox", {
          name: /I reviewed the conditions|我已查看限制/,
        });
        await tab("save");
        await ack.check();
        const save = page.getByRole("button", {
          name: /Create plan with|新建方案并加入/,
        });
        await save.click();
        await page
          .getByRole("alert")
          .filter({ hasText: /expired and has been cleared|旧结果已清除/ })
          .waitFor();
        assert.equal(await result.count(), 0);
        assert.equal(await ack.isChecked(), false);
        assert.equal(
          await page.evaluate((k) => localStorage.getItem(k), PLAN_STORAGE_KEY),
          initial,
        );
        if (output)
          await page.screenshot({
            path: output + "/expired-" + locale + "-" + width + ".png",
            animations: "disabled",
          });
        console.log("PASS stale verification cleared without save");
        await tab("sections");
      }
      await pane.locator('[data-work-kind="sync"]').press("Space");
      assert.equal(await result.count(), 0);
      await run.press("Enter");
      assert.equal(await settled(), "review");
      assert.match(await result.innerText(), /work|conflict|工作|冲突/i);
      await shot("sync");
    }
    await open.press("Enter");
    assert.equal(await result.count(), 0);
    assert.equal(await run.count(), 0);
    assert.ok(await open.evaluate((el) => el === document.activeElement));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
    if (mode === "ok") {
      await tab("save");
      await page
        .getByRole("checkbox", {
          name: /I reviewed the conditions|我已查看限制/,
        })
        .check();
      await page
        .getByRole("button", { name: /Create plan with|新建方案并加入/ })
        .click();
      await page.waitForFunction(
        (k) => JSON.parse(localStorage.getItem(k))?.scenarios?.length === 1,
        PLAN_STORAGE_KEY,
      );
      const saved = await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)).scenarios[0].plan,
        PLAN_STORAGE_KEY,
      );
      assert.ok(saved.semesters.some((s) => s.courses.length));
      assert.equal(saved.schedule.sectionChoices?.Spring2027, undefined);
      console.log("PASS course draft only");
    }
    assert.deepEqual(errors, []);
    console.log("PASS", width, locale, mode);
  } finally {
    gate?.resolve();
    await context.close();
  }
}
try {
  for (const [width, locale, mode] of frozen
    ? [
        [390, "zh", "ok"],
        [1360, "en", "recover"],
      ]
    : [
        [390, "zh", "ok"],
        [1360, "en", "recover"],
        [320, "en", "unknown"],
        [1360, "zh", "cancel"],
        [768, "en", "deadline"],
      ])
    await exercise(width, locale, mode);
} finally {
  await browser.close();
}
