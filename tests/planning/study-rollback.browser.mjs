import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { studyReviewScenario } from "../../scripts/dev-db/scenarios.mjs";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";
const base = localOrigin(process.env.PLANNING_TEST_BASE_URL);
const { chromium, firefox, webkit } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const engine = process.env.STUDY_TEST_BROWSER ?? "chromium";
assert(["chromium", "firefox", "webkit"].includes(engine));
const executablePath =
  process.env["PLAYWRIGHT_" + engine.toUpperCase() + "_EXECUTABLE"];
const browser = await { chromium, firefox, webkit }[engine].launch({
  executablePath,
});
console.log(engine, browser.version());
try {
  for (const [width, language] of [
    [1440, "en"],
    [390, "zh"],
  ]) {
    const t = (a, b) => (language === "zh" ? b : a);
    const page = await browser.newPage({
      viewport: { width, height: 880 },
      serviceWorkers: "block",
      locale: t("en-US", "zh-CN"),
    });
    const errors = [],
      reads = [];
    page.on("pageerror", (err) => errors.push(err.name));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== base ||
        url.pathname.startsWith("/_vercel") ||
        route.request().method() !== "GET"
      )
        return route.abort();
      if (url.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (url.pathname === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            accountId: null,
            development: false,
            expiresAt: null,
          },
        });
      if (url.searchParams.get("view") === "history") reads.push("history");
      return route.continue();
    });
    await page.addInitScript((lang) => {
      localStorage.setItem("course-atlas:locale:v1", lang);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, language);
    await page.goto(base + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill(studyReviewScenario.code);
    await page.locator("#ref-program-" + studyReviewScenario.program).click();
    await button(t("Preview schedule", "生成排课预览")).click();
    await page.locator("[data-study-overview]").waitFor({ timeout: 60000 });
    assert.equal(
      await page
        .locator(
          "[data-study-assessment],[data-study-comparison],[data-study-sections],[data-study-explanation]",
        )
        .count(),
      0,
    );
    assert.deepEqual(reads, []);
    await page.locator("[data-study-review]").click();
    const blocked = page.locator("[data-study-save-paused]");
    await blocked.waitFor();
    assert(await blocked.getByRole("button").isDisabled());
    await blocked.scrollIntoViewIfNeeded();
    const output = process.env.PLANNING_TEST_OUTPUT;
    if (output)
      await page.screenshot({ path: output + "/" + language + "-paused.png" });
    const trigger = page.locator("[data-study-export]");
    await trigger.press("Enter");
    const dialog = page.getByRole("dialog").last();
    await dialog.locator("pre").waitFor();
    const downloadButton = dialog.getByRole("button", {
      name: /Download JSON|下载 JSON/,
    });
    // Wait for the mobile drawer to stop moving before recording its bounds.
    await downloadButton.click({ trial: true });
    const dimensions = await dialog.evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return {
        left,
        right,
        viewport: innerWidth,
        content: el.scrollWidth,
        client: el.clientWidth,
      };
    });
    assert.ok(
      dimensions.left >= -1 &&
        dimensions.right <= dimensions.viewport + 1 &&
        dimensions.content <= dimensions.client + 1,
      JSON.stringify(dimensions),
    );
    if (output)
      await page.screenshot({ path: output + "/" + language + "-export.png" });
    assert.equal(await dialog.getByText("PDF", { exact: true }).count(), 0);
    assert.equal(await dialog.getByText("PNG", { exact: true }).count(), 1);
    for (const version of ["v2", "v1"]) {
      if (version === "v1")
        await dialog.getByText(/Compatible v1|兼容版 v1/).click();
      const visible = await dialog.locator("pre").textContent();
      const event = page.waitForEvent("download");
      await downloadButton.click();
      const download = await event;
      assert.equal(await download.failure(), null);
      assert.match(
        download.suggestedFilename(),
        new RegExp("-" + version + "_[0-9]{14}\\.json$"),
      );
      const text = await readFile(await download.path(), "utf8");
      assert.equal(text, visible);
      const doc = JSON.parse(text);
      assert.equal(doc.schema, "waho.study-plan." + version);
      assert(parseStudyExport(doc));
      console.log(
        "verified",
        language,
        version,
        Buffer.byteLength(text),
        "bytes",
      );
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.activeElement?.hasAttribute("data-study-export"),
    );
    assert(await trigger.evaluate((el) => el === document.activeElement));
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "ok",
      width,
      language,
      "single plan, writes blocked, no history, no PDF, two exact JSON downloads",
    );
  }
} finally {
  await browser.close();
}
