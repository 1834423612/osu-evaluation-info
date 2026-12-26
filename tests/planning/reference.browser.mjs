// Local browser regression for the release02 sandbox. No writes to a shared database.
// The optional socket is a same-user, read-only, sanitized copy of public course rows.
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { Pool } from "pg";
import { localOrigin } from "../ui-review/routes.mjs";
import {
  PLAN_STORAGE_KEY,
  planSchema,
  emptyPlan,
} from "../../src/lib/planning/model.ts";
import { referenceReader } from "../../src/lib/planning/reference-database.ts";
import { readReference } from "../../src/lib/planning/reference-http.ts";
import { educationReader } from "../../src/lib/planning/education-database.ts";
import { readEducation } from "../../src/lib/planning/education-http.ts";

const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const dir =
  process.env.PLANNING_REFERENCE_OUTPUT ?? ".cache/planning-reference";
await mkdir(dir, { recursive: true });
const socket =
  process.env.REFERENCE_TEST_LIVE_COPY === "1"
    ? process.env.REFERENCE_TEST_SOCKET
    : null;
if (socket) {
  const info = statSync(socket);
  assert.ok(
    socket.startsWith("/") &&
      info.isDirectory() &&
      info.uid === process.getuid() &&
      (info.mode & 0o077) === 0,
  );
}
const pool = socket
  ? new Pool({
      host: socket,
      database: "postgres",
      port: Number(process.env.REFERENCE_TEST_PORT || 53643),
      user: process.env.USER,
      max: 2,
      options: "-c default_transaction_read_only=on",
      statement_timeout: 15000,
    })
  : null;
const reader = pool && referenceReader(pool),
  education = pool && educationReader(pool);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
let page, progress;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  for (const [width, locale] of [
    [1440, "en"],
    [390, "zh"],
    [320, "en"],
  ]) {
    progress = "boot";
    const ctx = await browser.newContext({
      viewport: { width, height: width < 500 ? 880 : 1000 },
      reducedMotion: "reduce",
      locale: locale === "zh" ? "zh-CN" : "en-US",
      serviceWorkers: "block",
    });
    await ctx.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    page = await ctx.newPage();
    await page.clock.setFixedTime(new Date("2026-12-14T18:00:00Z"));
    const errors = [],
      catalog = [],
      reads = [],
      courses = [];
    let behavior = "normal";
    let checkBoard = false;
    page.on("pageerror", (e) => errors.push(e.message));
    await ctx.route("**/*", async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        query = url.searchParams,
        view = query.get("view");
      if (url.origin !== base || url.pathname.startsWith("/_vercel"))
        return route.abort();
      if (url.pathname === "/api/catalog/course") {
        courses.push(url);
        if (
          checkBoard &&
          pool &&
          query.get("campus") === "col" &&
          query.get("term") === "1272"
        ) {
          if (width === 320) return route.fulfill({ status: 503, json: {} });
          const entries = await reader.workload("COL", "1272", "UGRD");
          const item = entries.offerings.find(
            (c) =>
              c.term === query.get("term") &&
              c.code === query.get("subject") + " " + query.get("catalog"),
          );
          if (item)
            return route.fulfill({
              json: {
                course: {
                  subject: query.get("subject"),
                  catalogNumber: query.get("catalog"),
                  title: item.title,
                  academicCareer: item.career,
                  termCode: item.term,
                  term: "Spring 2027",
                  campusCode: item.campus,
                  campus: "Columbus",
                  creditsMin: item.min,
                  creditsMax: item.max,
                  sections: [{ session: "Regular", meetings: [] }],
                },
              },
            });
        }
      }
      if (url.pathname.startsWith("/api/planning/")) {
        reads.push([
          request.method(),
          url.pathname,
          url.search,
          request.postData(),
        ]);
        if (url.pathname === "/api/planning/reference" && view === "catalog")
          catalog.push(url.search);
        if (
          pool &&
          (url.pathname === "/api/planning/education" ||
            view === "catalog" ||
            view === "workload")
        ) {
          const req = new Request(url);
          if (view === "catalog" && behavior === "delay") {
            await sleep(1500);
            return route.fulfill({ status: 503, json: {} }).catch(() => {});
          }
          if (view === "catalog" && behavior === "offline")
            return route.fulfill({ status: 503, json: { error: "offline" } });
          const data = url.pathname.endsWith("/education")
            ? await readEducation(req, () => education)
            : await readReference(req, () => reader);
          const json = await data.json();
          if (view === "catalog" && behavior === "changed")
            json.publication = "newer-release";
          return route.fulfill({ status: data.status, json }).catch(() => {});
        }
      }
      return route.continue();
    });
    page.setDefaultTimeout(18000);
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const button = (area, name) =>
      area.getByRole("button", { name, exact: typeof name === "string" });
    const choose = async (field, value) => {
      await field.click();
      await page.locator('[data-choice-value="' + value + '"]').click();
    };
    const capture = async (name, focus) => {
      progress = name;
      if (focus)
        await focus.evaluate((node) => {
          node.scrollIntoView({ block: "center", behavior: "instant" });
        });
      await page.waitForTimeout(200);
      const dimensions = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
      ]);
      await page.screenshot({ path: dir + "/" + width + "-" + name + ".png" });
      if (name === "loads" || name === "draft") {
        const blocked = await page.evaluate(() => {
          const button = document
            .querySelector("[data-scroll-top]")
            ?.getBoundingClientRect();
          if (!button) return [];
          return Array.from(
            document.querySelectorAll("[data-floating-obstacle]"),
          )
            .filter((node) => {
              // Ordinary course content scrolls under the corner control.
              // Only pinned controls, including those in a pinned toolbar, compete for its spot.
              let parent = node;
              while (
                parent &&
                !["fixed", "sticky"].includes(getComputedStyle(parent).position)
              )
                parent = parent.parentElement;
              if (!parent) return false;
              const style = getComputedStyle(node);
              if (
                style.visibility === "hidden" ||
                style.pointerEvents === "none" ||
                Number(style.opacity) === 0
              )
                return false;
              const rect = node.getBoundingClientRect();
              return (
                rect.width &&
                rect.height &&
                rect.left < button.right &&
                rect.right > button.left &&
                rect.top < button.bottom &&
                rect.bottom > button.top
              );
            })
            .map((node) => node.innerText?.slice(0, 60));
        });
        assert.deepEqual(
          blocked,
          [],
          "Back to top overlaps a pinned control: " + blocked,
        );
      }
      assert.ok(
        dimensions[0] <= dimensions[1],
        name + " overflow " + dimensions,
      );
    };
    const readPlan = async () =>
      page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k) || "null"),
        PLAN_STORAGE_KEY,
      );
    const go = (tool) =>
      page.goto(base + "/planning?tool=" + tool, {
        waitUntil: "domcontentloaded",
        timeout: 80000,
      });
    await go("requirements");
    const programs = page.getByRole("region", {
      name: t("Program requirements", "专业与项目要求"),
    });
    const search = programs.getByPlaceholder(
      "Information Systems, INFOSYS-BS, AU2022",
    );
    await search.waitFor({ timeout: 50000 });
    await programs.getByText(/784\s*\/\s*784/).waitFor();
    await capture("library", search);
    await search.fill("AGSYSMT-AS");
    await programs.locator("#ref-program-71").waitFor();
    const hide = programs.getByRole("checkbox", {
      name: t("Hide programs on hold", "隐藏暂缓项目"),
    });
    await hide.check();
    await programs.locator("#ref-program-71").waitFor({ state: "detached" });
    await hide.uncheck();
    await search.fill("INFOSYS-BS");
    await programs.locator("#ref-program-918").click();
    const versions = programs.getByRole("combobox", {
      name: t("Audit version", "学业审核版本"),
    });
    const balance = button(programs, t("Balance semesters", "多学期排课"));
    await balance.waitFor();
    await choose(versions, "27791");
    await programs.getByText(/published label only|仅有发布信息/).waitFor();
    assert.equal(await balance.count(), 0);
    assert.equal(
      await button(programs, t("Add requirements", "加入本方案")).count(),
      0,
    );
    await capture("version", versions);
    await choose(versions, "30392");
    const rules = programs.getByPlaceholder(
      t("Course number, group or condition", "输入课号、分组或条件"),
    );
    await rules.fill("CSE 3241");
    await programs.getByText("CSE 3241", { exact: true }).first().waitFor();
    await capture("rules", rules);
    await rules.fill("");
    await button(programs, /Examples · 3|示例 · 3/).click();
    const samples = page.locator('[data-analytics-area="planning_examples"]');
    await button(samples, /View 3 read-only sources|查看 3 份只读资料/).click();
    const example = button(samples, /pre-conversion sample/);
    await example.click();
    await samples
      .getByText(
        /Read-only source|仅供查阅|Archive · read only|历史资料 · 只读/i,
      )
      .first()
      .waitFor();
    assert.equal(await button(samples, /Add to plan|添加到规划/).count(), 0);
    await capture(
      "example",
      samples.getByRole("heading", { name: /pre-conversion/ }),
    );
    await button(
      samples,
      t("View program requirements", "查看专业要求"),
    ).click();
    await balance.click();
    await programs
      .locator("summary")
      .filter({ hasText: /Credits and exceptions|学分与特殊情况/ })
      .click();
    await programs.locator('input[max="999"]').fill("36");
    await programs
      .locator("summary")
      .filter({ hasText: /Workload and interests|偏科、学习负担/ })
      .click();
    await programs.getByPlaceholder("MATH 1151, STAT").fill("MATH, STAT");
    await programs.locator('input[max="30"]').fill("15");
    await programs
      .getByRole("radiogroup", {
        name: /Challenging course limit per term|每学期吃力课程上限/,
      })
      .getByRole("radio", { name: "1", exact: true })
      .click();
    const run = button(programs, t("Preview schedule", "生成排课预览"));
    await capture("preferences", run);
    if (pool && width === 1440) {
      behavior = "delay";
      await run.click();
      await button(programs, t("Cancel", "取消")).click();
      assert.ok(await run.isEnabled());
      behavior = "offline";
      await run.click();
      await programs
        .getByText(/No verified catalog publication|当前没有可核验/)
        .waitFor();
      behavior = "normal";
    }
    await run.click();
    if (!pool) {
      const checks = page.locator('[data-study-tab="checks"]');
      await checks
        .or(
          programs.getByText(/No verified catalog publication|当前没有可核验/),
        )
        .first()
        .waitFor({ timeout: 60000 });
      if (await checks.isVisible()) await checks.click();
      await programs
        .getByText(
          /ready to add|门可直接加入|tentative courses|门在新方案中预排|No verified catalog publication|当前没有可核验/,
        )
        .first()
        .waitFor({ timeout: 30000 });
    } else {
      const jumps = programs.getByRole("group", {
        name: t("Jump to a semester", "跳转到学期"),
      });
      await jumps.waitFor({ timeout: 50000 });
      assert.equal(await jumps.getByRole("button").count(), 8);
      await capture("loads", jumps);
      assert.ok(
        await jumps.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (locale === "en")
        assert.doesNotMatch(await programs.innerText(), /\b1 credits\b/);
      await jumps.getByRole("button").last().focus();
      await page.keyboard.press("Enter");
      await programs.locator("[data-term-index]:focus").waitFor();
      assert.equal(
        await page.evaluate(() => document.activeElement.tagName),
        "SECTION",
      );
      await capture("term-details");
      const save = button(programs, /Create plan with|新建方案并加入/);
      const ack = programs.getByRole("checkbox", {
        name: /I reviewed|我已核对将|我已查看限制/,
      });
      const review = programs.locator("[data-study-review]");
      await review.click();
      await save.waitFor();
      assert.ok(await save.isDisabled());
      await ack.check();
      assert.ok(await save.isEnabled());
      if (width === 1440) {
        behavior = "changed";
        const pending = Promise.withResolvers();
        const wait = /\/api\/planning\/reference\?view=catalog&/;
        const hold = async (route) => {
          await pending.promise;
          await route.fallback();
        };
        await page.route(wait, hold);
        try {
          await save.click();
          await page
            .locator("[data-saving-indicator]")
            .waitFor({ timeout: 5000 });
          assert(await save.isDisabled());
          await capture("saving");
        } finally {
          pending.resolve();
          await page.unroute(wait, hold);
        }
        await programs
          .getByText(
            /catalog or available space changed|方案、目录或可用空间已改变/,
          )
          .waitFor();
        assert.equal(await ack.isChecked(), false);
        assert.equal((await readPlan())?.scenarios?.length ?? 0, 0);
        behavior = "normal";
        await page.locator("[data-edit-schedule]").click();
        await run.click();
        await jumps.waitFor({ timeout: 50000 });
        await review.click();
        await ack.check();
      }
      const proposed = Number((await save.innerText()).match(/\d+/)[0]);
      assert.ok(proposed > 0);
      await capture("create", save);
      checkBoard = true;
      await save.click();
      await page.waitForFunction(
        (k) =>
          JSON.parse(localStorage.getItem(k) || "null")?.scenarios?.length ===
          1,
        PLAN_STORAGE_KEY,
        { timeout: 25000 },
      );
      const stored = planSchema.parse(await readPlan());
      assert.equal(stored.semesters.length, 0);
      assert.equal(stored.programs.length, 0);
      const draft = stored.scenarios[0].plan;
      assert.equal(draft.programs[0].reference.versionId, 30392);
      const rows = draft.semesters.flatMap((s) => s.courses);
      assert.equal(rows.length, proposed);
      assert.ok(draft.semesters.every((s) => s.term === "Spring2027"));
      assert.ok(rows.every((c) => c.status === "planned" && c.credits > 0));
      assert.ok(rows.reduce((n, c) => n + c.credits, 0) <= 15);
      assert.ok(
        rows.filter((c) => ["MATH", "STAT"].includes(c.subject)).length <= 1,
      );
      assert.ok(!JSON.stringify(draft).includes("priorCredits"));
      assert.ok(catalog.length >= 2);
      await page.waitForFunction(
        () => document.activeElement?.id === "planning-term-Spring2027",
      );
      const target = page.locator("#planning-term-Spring2027");
      assert.equal(await target.getAttribute("data-selected"), "true");
      const position = await target.boundingBox();
      assert.ok(
        position.y >= 0 && position.y + 80 < page.viewportSize().height,
      );
      const termHeader = target.locator(":scope > header");
      if (width === 320) {
        await termHeader.getByText("Credits pending").waitFor();
        assert.ok((await termHeader.innerText()).includes("—"));
      } else {
        const total = rows.reduce((n, c) => n + c.credits, 0);
        await termHeader
          .getByText(t("credits", "学分"), { exact: true })
          .waitFor();
        assert.ok((await termHeader.innerText()).includes(String(total)));
      }
      await capture("draft");
      checkBoard = false;
    }
    await go("education");
    const ge = page.getByRole("region", {
      name: t("General Education", "通识教育"),
    });
    const filters = ge.getByRole("combobox");
    await filters.first().waitFor();
    await choose(filters.nth(1), "F5");
    if (pool) {
      const filter = ge.getByPlaceholder(
        t("Course code or title", "课程号或名称"),
      );
      await filter.fill("EARTHSC 1121");
      const viewCourse = (code) =>
        button(ge, t("View course ", "查看课程 ") + code);
      await viewCourse("EARTHSC 1121").waitFor();
      await choose(filters.first(), "BS");
      await filter.fill("EARTHSC 1121");
      await ge
        .getByText(/EARTHSC 1200/)
        .first()
        .waitFor();
      await capture("ge-lab", viewCourse("EARTHSC 1121"));
      await choose(filters.first(), "UG");
      await choose(filters.nth(3), "MNS");
      await filter.fill("BIOLOGY 1101");
      await viewCourse("BIOLOGY 1101").click();
      const dialog = page.getByRole("dialog", {
        name: t("Course details", "课程详情"),
      });
      await dialog.waitFor();
      await dialog.getByText(/BIOLOGY 1101.*MNS/).waitFor();
      await capture("ge-inspector", dialog);
      await button(
        dialog,
        t("Add to selected semester", "加入所选学期"),
      ).click();
      await page.waitForFunction(
        (k) =>
          JSON.parse(localStorage.getItem(k) || "null")?.semesters?.some((s) =>
            s.courses.some((c) => c.subject === "BIOLOGY"),
          ),
        PLAN_STORAGE_KEY,
      );
      const user = planSchema.parse(await readPlan());
      assert.equal(user.schedule.campuses.Spring2027, "MNS");
      assert.equal(user.semesters[0].courses[0].credits, null);
      assert.ok(
        courses.some(
          (url) =>
            url.searchParams.get("campus") === "mns" &&
            url.searchParams.get("term") === "1272" &&
            url.searchParams.get("subject") === "BIOLOGY",
        ),
      );
      await choose(filters.nth(3), "COL");
      await filter.fill("EARTHSC 1121");
      await viewCourse("EARTHSC 1121").click();
      await dialog.getByText(/This semester is set|规划已指定/).waitFor();
      assert.ok(
        await button(
          dialog,
          t("Add to selected semester", "加入所选学期"),
        ).isDisabled(),
      );
      await page.keyboard.press("Escape");
      assert.ok(await dialog.isVisible());
      await button(dialog, t("Close", "关闭")).press("Enter");
      await dialog.waitFor({ state: "hidden" });
      assert.deepEqual(planSchema.parse(await readPlan()), user);
    }
    await capture("ge", filters.first());
    if (pool && width !== 320) {
      // A private observation can suggest an allocation. Only explicit matching
      // changes the local plan, and neither status nor credit source changes.
      const incoming = emptyPlan();
      incoming.semesters = [
        {
          term: "Autumn2026",
          campus: "COL",
          reportedCredits: 3,
          courses: [
            {
              id: "example-java",
              subject: "CSE",
              number: "1223",
              kind: "course",
              page: null,
              status: "completed",
              evidenceRole: "observation",
              credits: 3,
            },
          ],
        },
      ];
      const original = planSchema.parse(incoming);
      await ctx.addInitScript(
        ([key, plan]) => localStorage.setItem(key, JSON.stringify(plan)),
        [PLAN_STORAGE_KEY, original],
      );
      await go("requirements");
      await search.waitFor();
      await search.fill("INFOSYS-BS");
      await programs.locator("#ref-program-918").click();
      await balance.click();
      await run.click();
      await programs.locator("[data-study-review]").click();
      const matches = programs.locator("[data-match-options]");
      await matches.locator("summary").click();
      const match = matches.getByRole("checkbox", { name: /CSE 1223/ });
      await match.waitFor({ timeout: 50000 });
      const preset = await match.isChecked();
      const ack = programs.getByRole("checkbox", {
        name: /I reviewed|我已核对将|我已查看限制/,
      });
      await ack.check();
      if (preset) await match.uncheck();
      else await match.check();
      assert.equal(await ack.isChecked(), false);
      await match.check();
      const impact = matches.locator("[data-study-link-impact]");
      assert.match(await impact.innerText(), /new plan|新方案/i);
      assert.match(await impact.innerText(), /1/);
      assert.match(await matches.innerText(), /without moving|不改变学期/);
      assert.match(await matches.innerText(), /Required Foundation Courses/);
      await matches
        .getByRole("button", { name: /Clear selection|清空勾选/ })
        .click();
      assert.equal(await match.isChecked(), false);
      assert.match(
        await impact.innerText(),
        /No categories selected|不记录课程归类/i,
      );
      await match.check();
      await capture("matches", matches);
      await ack.check();
      await button(programs, /Create plan with|新建方案并加入/).click();
      await page.waitForFunction(
        (key) =>
          JSON.parse(
            localStorage.getItem(key),
          )?.scenarios?.[0]?.plan?.allocations?.some(
            (row) => row.courseId === "example-java" && row.confirmed,
          ),
        PLAN_STORAGE_KEY,
      );
      const saved = planSchema.parse(await readPlan());
      assert.deepEqual(saved.allocations, []);
      assert.deepEqual(saved.semesters[0], original.semesters[0]);
      assert.deepEqual(
        saved.scenarios[0].plan.semesters[0],
        original.semesters[0],
      );
    }
    for (const [method, pathname, search, body] of reads) {
      assert.equal(method, "GET");
      assert.equal(body, null);
      assert.doesNotMatch(
        search,
        /priorCredits|sensitive|MATH|STAT|BIOLOGY|EARTHSC|planId/i,
      );
      assert.match(pathname, /^\/api\/planning\//);
    }
    assert.deepEqual(errors, []);
    console.log(
      "OK",
      width,
      locale,
      reads.length,
      "planning reads",
      catalog.length,
      "catalog checks",
      pool ? "verified copy" : "sandbox only",
    );
    await ctx.close();
  }
} catch (e) {
  if (page && !page.isClosed()) {
    console.error(
      "Failure after",
      progress,
      await page.evaluate(() => [
        innerWidth,
        document.documentElement.scrollWidth,
      ]),
    );
    await page.screenshot({ path: dir + "/failure.png" }).catch(() => {});
    console.error(
      (await page.locator("body").innerText())
        .replaceAll(/\s+/g, " ")
        .slice(0, 1100),
    );
  }
  throw e;
} finally {
  await browser.close();
  await pool?.end();
}
