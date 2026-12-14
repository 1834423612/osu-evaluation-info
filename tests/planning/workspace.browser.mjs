import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { checkRequirementTree } from "./requirement-tree.browser-fixture.mjs";
import { syntheticPdf } from "./synthetic-pdf.mjs";
import {
  publicSamples,
  sampleReferenceReader,
} from "../../src/lib/planning/public-samples.ts";
import { queryDirectory } from "../../src/lib/planning/directory.ts";
const evidenceDir =
  process.env.PLANNING_TEST_OUTPUT ?? "/tmp/planning-evidence";
const base =
  process.env.PLANNING_TEST_BASE_URL ??
  process.env.BASE_URL ??
  "http://127.0.0.1:3102";
const [curricula, sourceData, subjectData, directory] = await Promise.all(
  ["curricula", "sources", "subjects", "directory"].map(async (name) =>
    JSON.parse(
      await readFile(
        new URL(`../../data/planning/${name}.json`, import.meta.url),
        "utf8",
      ),
    ),
  ),
);
const references = sampleReferenceReader(subjectData.subjects);
const samples = curricula
  .filter(
    (sample) =>
      sample.documentKind === "sample-plan" &&
      sample.semesters.length >= 8 &&
      sample.semesters.every((semester) => semester.entries.length),
  )
  .map((sample) => ({
    ...sample,
    college:
      sourceData.sources.find((source) => source.url === sample.source.url)
        ?.college ?? "",
    comparison: null,
    downloadUrl: null,
    semesters: sample.semesters.map((semester) => ({
      ...semester,
      entries: semester.entries.map((entry) => ({
        ...entry,
        courses: references(entry.evidence),
      })),
    })),
  }));
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
let activePage;
try {
  await mkdir(evidenceDir, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  await context.addInitScript(() => {
    localStorage.setItem("course-atlas:locale:v1", "en");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
    Object.defineProperty(navigator, "doNotTrack", {
      value: "1",
      configurable: true,
    });
  });
  const page = await context.newPage(),
    requests = [],
    errors = [];
  activePage = page;
  page.on("request", (r) => {
    if (r.method() === "POST")
      requests.push({ url: r.url(), body: r.postData() });
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base).origin) return route.abort();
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
    if (url.pathname === "/api/planning/curricula") {
      if (url.searchParams.get("gallery") === "1")
        return route.fulfill({ json: { samples } });
      if (url.searchParams.get("samples") === "1")
        return route.fulfill({
          json: { samples: publicSamples(curricula, subjectData.subjects) },
        });
      return route.fulfill({
        json: queryDirectory(directory, url.searchParams),
      });
    }
    if (url.pathname === "/api/evaluations")
      return route.fulfill({ json: { summaries: {} } });
    // Every state/analytics endpoint is isolated, including requests introduced later.
    if (
      url.pathname.startsWith("/api/") ||
      /^\/(?:_vercel|ingest)\//.test(url.pathname)
    )
      return route.fulfill({
        status: 503,
        json: { error: "Isolated planning fixture" },
      });
    if (!["GET", "HEAD"].includes(route.request().method()))
      return route.fulfill({
        status: 503,
        body: "Fixture blocks non-read requests",
      });
    return route.continue();
  });
  await page.goto(base + "/planning");
  await page
    .getByRole("heading", { name: "Semester planning", exact: true })
    .waitFor();
  const progressView = page.getByRole("button", {
    name: "Progress",
    exact: true,
  });
  const shadow = () =>
    progressView.evaluate((node) => getComputedStyle(node).boxShadow);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const idle = await shadow();
  await progressView.hover();
  const hover = await shadow();
  assert.notEqual(hover, idle, "planning view highlights on hover");
  await page.mouse.down();
  assert.notEqual(
    await shadow(),
    hover,
    "pressing a planning view has distinct feedback",
  );
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await page.keyboard.press("Tab");
  await progressView.focus();
  const outline = await progressView.evaluate((node) => {
    const style = getComputedStyle(node);
    return { width: parseFloat(style.outlineWidth), style: style.outlineStyle };
  });
  assert.ok(
    outline.width >= 2 && outline.style !== "none",
    "planning view has a visible keyboard focus indicator",
  );
  await page.getByText("Saved on this device", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Backup and import" }).click();
  const choosingFile = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Import BDP PDFs" }).click();
  await (
    await choosingFile
  ).setFiles({
    name: "private-student.pdf",
    mimeType: "application/pdf",
    buffer: syntheticPdf(),
  });
  await page
    .getByText("1 reports imported. Your plan is ready.", { exact: true })
    .waitFor({ timeout: 90000 });
  await page.getByRole("button", { name: "CSE 2111", exact: true }).waitFor();
  const move = page.getByRole("combobox", {
    name: "Move CSE 2111",
    exact: true,
  });
  assert.equal(
    await move.isVisible(),
    true,
    "the move control stays available after importing a planned course: " +
      JSON.stringify(
        await page
          .locator('[aria-label="Move CSE 2111"]')
          .evaluateAll((elements) =>
            elements.map((element) => {
              const footer = element.closest(
                ".ui-components-planning-semester-board-cardFooter",
              );
              return {
                control: element.getAttribute("aria-label"),
                footerDisplay: footer && getComputedStyle(footer).display,
                footerClass: footer?.className,
              };
            }),
          ),
      ),
  );
  await page
    .getByRole("combobox", { name: "Move CSE 2111", exact: true })
    .click();
  await page.getByRole("option", { name: "Autumn 2027", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute("data-planned-id") &&
      document.activeElement.closest('[id="planning-term-Autumn2027"]'),
  );
  const course = page
    .locator('[id="planning-term-Autumn2027"] article')
    .filter({ has: move });
  const removeCourse = course.getByRole("button", { name: /^Remove / });
  await removeCourse.focus();
  await removeCourse.press("Enter");
  const removeDialog = page.getByRole("dialog", {
    name: "Remove course from plan?",
  });
  await removeDialog.getByRole("button", { name: "Cancel" }).click();
  await removeDialog.waitFor({ state: "hidden" });
  assert.equal(await move.innerText(), "Autumn 2027");

  await page.getByText("Saved on this device", { exact: true }).waitFor();
  await page.reload();
  await page
    .getByRole("combobox", { name: "Move CSE 2111", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("combobox", { name: "Move CSE 2111", exact: true })
      .innerText(),
    "Autumn 2027",
  );
  const saved = await page.evaluate(() =>
    localStorage.getItem("course-atlas:private-planning:v1"),
  );
  assert.doesNotMatch(
    saved,
    /Synthetic Private|private-student|rawText|filename/,
  );
  assert.equal(
    await page
      .getByRole("checkbox", { name: /I checked these fields/ })
      .count(),
    0,
  );
  await page
    .getByRole("button", { name: "New independent plan", exact: true })
    .click();
  const naming = page.getByRole("dialog", {
    name: "New independent plan",
    exact: true,
  });
  await naming
    .getByLabel("Plan name", { exact: true })
    .fill("Unfinished scenario");
  const keepDraft = page.waitForEvent("dialog").then(async (dialog) => {
    assert.equal(dialog.type(), "confirm");
    assert.match(dialog.message(), /unsaved changes/);
    await dialog.dismiss();
  });
  await page.keyboard.press("Escape");
  await keepDraft;
  assert.equal(
    await naming.isVisible(),
    true,
    "declining discard keeps the editor open",
  );
  assert.equal(
    await naming.getByLabel("Plan name", { exact: true }).inputValue(),
    "Unfinished scenario",
  );
  const discardDraft = page.waitForEvent("dialog").then(async (dialog) => {
    assert.match(dialog.message(), /unsaved changes/);
    await dialog.accept();
  });
  await page.keyboard.press("Escape");
  await discardDraft;
  await naming.waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("course-atlas:private-planning:v1"),
    ),
    saved,
    "discarding a scenario draft does not mutate the saved plan",
  );
  await page.getByText("Backup and import", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("menuitem", { name: "Export backup", exact: true })
    .click();
  const backup = await download;
  assert.equal(backup.suggestedFilename(), "course-atlas-plan.json");
  assert.doesNotMatch(
    await readFile(await backup.path(), "utf8"),
    /Synthetic Private|private-student|rawText|filename/,
  );

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const name of ["Plans", "Progress", "Four-year examples", "Reports"]) {
      await page.getByRole("button", { name, exact: true }).click();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        `${width} ${name} overflow`,
      );
    }
    await page.screenshot({
      path: `${evidenceDir}/${width}.png`,
      fullPage: true,
    });
  }
  await page
    .getByRole("button", { name: "Four-year examples", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Four-year sample schedules", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: /Computer and Information Science.*BA/ })
    .waitFor();
  await page
    .getByRole("button", { name: "Switch to Chinese", exact: true })
    .click();
  await page.getByRole("heading", { name: "学期规划", exact: true }).waitFor();
  await checkRequirementTree(page, evidenceDir);
  assert.equal(
    requests.some((r) => /telemetry|diagnostics/.test(r.url)),
    false,
  );
  assert.equal(
    requests.some((r) =>
      /Synthetic Private|private-student|AU2017|documentId|programId/.test(
        r.body ?? "",
      ),
    ),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: automatic PDF import/save, movement persistence, draft discard/keep guards, private backup, responsive views, degree report switching, keyboard tree navigation, status/course filtering, requirement assignments and no private POST payloads; all APIs and external traffic isolated",
  );
  await context.close();
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    console.error((await activePage.locator("body").innerText()).slice(-4500));
    await activePage.screenshot({
      path: `${evidenceDir}/planning-workspace-failure.png`,
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser.close();
}
