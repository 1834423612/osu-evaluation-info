// Same report, multiple majors and common graduation requirements.
import assert from "node:assert/strict";
import { syntheticPdf } from "./synthetic-pdf.mjs";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import {
  PLAN_STORAGE_KEY,
  emptyPlan,
  serializePlan,
} from "../../src/lib/planning/model.ts";

const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const output = process.env.PLANNING_TEST_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const plan = emptyPlan();
for (const mode of ["planned", "official"]) {
  plan.documents.push({
    id: mode,
    source: "expanded-audit",
    auditMode: mode,
    pdfOrigin: "export",
    catalogTerm: "Autumn2026",
  });
  const add = (suffix, code, title, declaration, name, subject) => {
    const id = mode + "-" + suffix;
    plan.programs.push({
      id,
      documentId: mode,
      title,
      code,
      declaration,
      appliedVersion: "AU2026",
      catalogTerm: "Autumn2026",
      remainingCredits: null,
    });
    plan.requirements.push({
      id: id + "-rule",
      programId: id,
      parentId: null,
      documentId: mode,
      title: name,
      kind: "courses",
      reportedStatus: "remaining",
      alternatives: subject ? [{ subject, number: "2999" }] : [],
      minimumCourses: 1,
      minimumCredits: null,
      page: 1,
    });
  };
  if (mode === "planned")
    add(
      "target",
      "STAT-BS",
      "Statistics - STAT-BS",
      "undeclared",
      "Statistics core",
      "STAT",
    );
  add(
    "major",
    "MATH-BS",
    "Mathematics - MATH-BS",
    "declared",
    "Mathematics core",
    "MATH",
  );
  add(
    "ge",
    "GE",
    "New General Education Requirements",
    "unknown",
    "Natural Science",
    mode === "planned" ? "CHEM" : "BIOLOGY",
  );
  add(
    "language",
    null,
    "General World Language Requirement",
    "unknown",
    "World Language",
    "FRENCH",
  );
  add(
    "civic",
    null,
    "Civic Literacy - State of Ohio Requirement for Students Graduating Spring 2030 or Later",
    "unknown",
    "Civic Literacy",
  );
}
// Official prints the intended major as a notice. It must never become
// an empty choice or borrow Official graduation requirements.
plan.programs.push({
  ...plan.programs.find((p) => p.id === "planned-target"),
  id: "intended-notice",
  documentId: "official",
  title: "Statistics - STAT-BS (Only available in Planned View)",
  appliedVersion: null,
  catalogTerm: null,
});
// The student plan can repeat the declared major without its catalog details.
plan.documents.push({
  id: "semester",
  source: "student-plan",
  pdfOrigin: "export",
  auditMode: "unknown",
  catalogTerm: null,
});
plan.programs.push({
  ...plan.programs.find((p) => p.id === "planned-major"),
  id: "current-header",
  documentId: "semester",
  declaration: "unknown",
  appliedVersion: null,
  catalogTerm: null,
});
plan.hiddenPrograms = ["GE"];
plan.semesters.push({
  term: "Autumn2026",
  reportedCredits: 3,
  courses: [
    {
      id: "sample",
      subject: "HISTORY",
      number: "2999",
      title: "Sample course",
      status: "planned",
      evidenceRole: "observation",
      kind: "course",
      credits: 3,
      page: 1,
    },
  ],
});
try {
  for (const locale of ["en", "zh"]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 980 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    await context.addInitScript(
      ({ key, saved, locale }) => {
        localStorage.setItem(key, saved);
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      },
      { key: PLAN_STORAGE_KEY, saved: serializePlan(plan), locale },
    );
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== base ||
        !["GET", "HEAD"].includes(route.request().method())
      )
        return route.abort();
      if (url.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/_vercel/")
      )
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date("2026-09-15T16:00:00Z"));
    await page.goto(base + "/planning", { timeout: 90000 });
    const view = (name) => page.getByRole("button", { name, exact: true });
    const declared = t("Declared at OSU", "学校已认定");
    const intended = t("Intended in BDP", "BDP 自选");
    await view(t("Progress", "学业进度")).click();
    const panel = page.getByRole("region", {
      name: t("Degree requirements", "学业要求"),
      exact: true,
    });
    await panel.getByRole("heading", { level: 2 }).waitFor();
    const capture = async (name) => {
      if (!output) return;
      await page.evaluate(() => {
        window.scrollTo({ left: 0, top: 0, behavior: "instant" });
        return new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      });
      await page.screenshot({
        path: output + "/audit-" + locale + "-" + name + ".png",
        fullPage: true,
        clip: await panel.boundingBox(),
        style:
          "nextjs-portal, [data-debug-tools], [data-language-notice] {visibility:hidden !important}",
      });
    };
    await capture("initial");
    assert.equal(
      await panel.getByRole("heading", { level: 2 }).innerText(),
      "Mathematics",
    );
    await panel
      .getByText(declared, { exact: true })
      .filter({ visible: true })
      .waitFor();
    const selector = panel.getByRole("combobox", {
      name: t("Program", "专业或项目"),
      exact: true,
    });
    await selector.focus();
    await page.keyboard.press("Enter");
    const options = page.getByRole("option");
    await options.first().waitFor();
    assert.equal(await options.count(), 2);
    assert.match(await options.nth(0).innerText(), new RegExp(declared));
    assert.match(await options.nth(1).innerText(), new RegExp(intended));
    await options.nth(1).focus();
    await page.keyboard.press("Enter");
    await panel
      .getByRole("heading", { name: "Statistics", exact: true })
      .waitFor();
    assert.ok(await selector.evaluate((el) => document.activeElement === el));
    const outline = panel.getByRole("list", {
      name: t("Degree requirement outline", "学位要求目录"),
    });
    const headings = [
      "New General Education Requirements",
      "General World Language Requirement",
      "Civic Literacy - State of Ohio",
    ];
    for (const title of headings) {
      const group = outline.getByRole("button", {
        name: new RegExp("^" + title),
      });
      await group.waitFor();
      assert.equal(await group.locator("[data-status]").count(), 0);
    }
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 950 });
      await capture(width);
      assert.ok(
        await panel.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    const search = panel.getByRole("searchbox");
    await search.fill("CHEM2999");
    await outline
      .getByRole("button", { name: "CHEM 2999", exact: true })
      .waitFor();
    await panel
      .getByRole("button", { name: t("Official", "正式报告"), exact: true })
      .click();
    await panel
      .getByRole("heading", { name: "Mathematics", exact: true })
      .waitFor();
    assert.equal(await selector.count(), 0);
    await search.fill("BIOLOGY2999");
    await outline
      .getByRole("button", { name: "BIOLOGY 2999", exact: true })
      .waitFor();
    await panel
      .getByRole("button", { name: t("Planned", "规划报告"), exact: true })
      .click();
    await selector.click();
    await page.getByRole("option").filter({ hasText: "Statistics" }).click();
    await panel
      .getByRole("heading", { name: "Statistics", exact: true })
      .waitFor();
    await page.setViewportSize({ width: 1440, height: 980 });
    await view(t("Plans", "学期规划")).click();
    assert.equal(
      await page
        .getByText(intended, { exact: true })
        .filter({ visible: true })
        .first()
        .count(),
      1,
      "selected role is visible before opening the overview",
    );
    if (output)
      await page.screenshot({ path: output + "/board-" + locale + ".png" });
    await page
      .locator("details > summary")
      .filter({ hasText: t("Plan overview", "规划概览") })
      .click();
    const overview = page
      .locator("details")
      .filter({ hasText: t("Plan overview", "规划概览") })
      .first();
    assert.equal(
      await overview.getByText(declared, { exact: true }).count(),
      1,
      "a header-only duplicate is folded into the matching degree",
    );
    assert.equal(
      await overview.getByText(intended, { exact: true }).count(),
      1,
    );
    assert.doesNotMatch(
      await overview.innerText(),
      /Only available in Planned View/,
    );
    assert.equal(
      await overview.getByRole("combobox").count(),
      0,
      "no restore control for a hidden GE",
    );
    const arrange = page.getByRole("button", {
      name: /Requirements to arrange|待安排的学业要求/,
    });
    await arrange.click();
    const dialog = page.getByRole("dialog", {
      name: /Requirements to arrange|待安排的学业要求/,
    });
    await dialog
      .getByRole("button", { name: /World Language/ })
      .first()
      .waitFor();
    assert.equal(
      await dialog.getByRole("button", { name: /Civic Literacy/ }).count(),
      1,
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    // Imported audits request category options when the student opens a
    // requirement. Suggested only prefetches categories for manual plans.
    await arrange.click();
    await Promise.all([
      page.waitForRequest((request) => {
        const u = new URL(request.url());
        return (
          u.origin === base &&
          u.pathname.startsWith("/api/catalog") &&
          u.searchParams.get("class-attribute-value") === "Civic Literacy"
        );
      }),
      dialog.getByRole("button", { name: /Civic Literacy/ }).click(),
    ]);
    await dialog.waitFor({ state: "hidden" });
    await view(t("Suggested", "推荐课程")).click();
    const pick = page.getByRole("combobox", {
      name: t("Planning program", "规划专业"),
    });
    assert.match(
      await pick.innerText(),
      /Statistics/,
      "recommendations use the degree chosen in Progress",
    );
    await pick.click();
    await options.first().waitFor();
    assert.equal(await options.count(), 4);
    await options
      .filter({ hasText: "Mathematics" })
      .filter({ hasText: t("Official", "正式报告") })
      .click();
    await view(t("Progress", "学业进度")).click();
    await panel
      .getByRole("button", {
        name: t("Official", "正式报告"),
        exact: true,
        pressed: true,
      })
      .waitFor();
    await panel
      .getByRole("heading", { name: "Mathematics", exact: true })
      .waitFor();
    // A repeat and an older report both have records. Neither is a blank PDF.
    const upload = async (...states) =>
      page.locator('input[type=file][accept=".pdf"]').setInputFiles(
        states.map((status, index) => ({
          name: "student-" + index + ".pdf",
          mimeType: "application/pdf",
          buffer: syntheticPdf([
            "Student Plan",
            "Autumn 2026",
            "Columbus",
            "CSE 1223 3h " + status,
          ]),
        })),
      );
    await upload("Registered");
    await page
      .getByText(/1 reports? imported|已导入 1 份报告/)
      .first()
      .waitFor({ timeout: 60000 });
    await upload("Registered");
    await page
      .getByText(/1 duplicate report|1 份重复报告/)
      .first()
      .waitFor();
    await upload("Completed A");
    await page
      .getByText(/Updated 1 course|已更新 1 门课程/)
      .first()
      .waitFor();
    await upload("Registered");
    await page
      .getByText(/1 older report|1 份旧报告/)
      .first()
      .waitFor();
    const rows = await page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key))
          .semesters.flatMap((s) => s.courses)
          .filter((c) => c.subject === "CSE" && c.number === "1223"),
      PLAN_STORAGE_KEY,
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "completed");
    assert.equal(rows[0].bdpGrade, "A");
    assert.deepEqual(errors, []);
    await context.close();
    console.log(locale, "audit groups passed");
  }
} finally {
  await browser.close();
}
