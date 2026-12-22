// Local, anonymous regression. Only the Information Systems details are opened.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const output = process.env.PLANNING_SAMPLE_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const root = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const program = {
  id: 918,
  code: "INFOSYS-BS",
  college: "Business",
  title: "Information Systems",
  degree: "Bachelor of Science",
  versions: [],
  hold: false,
};
const edition = "20261212-r02";
try {
  for (const [width, locale] of [
    [1280, "en"],
    [1280, "zh"],
    [320, "zh"],
    [320, "en"],
  ]) {
    const t = (en, zh) => (locale === "en" ? en : zh);
    const context = await browser.newContext({
      viewport: { width, height: 920 },
      reducedMotion: "reduce",
    });
    await context.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    let reads = 0;
    let offline = true;
    const problems = [];
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (
        url.origin !== root ||
        request.method() !== "GET" ||
        url.pathname.startsWith("/_vercel")
      )
        return route.abort();
      if (url.pathname === "/data/planning/ai-examples-au26.json") {
        ++reads;
        if (offline) return route.fulfill({ status: 503, json: {} });
      }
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
      if (url.pathname === "/api/planning/reference") {
        if (url.searchParams.get("view") === "index")
          return route.fulfill({ json: { edition, programs: [program] } });
        if (url.searchParams.get("view") === "examples")
          return route.fulfill({
            json: {
              edition,
              samples: [
                {
                  id: "a".repeat(24),
                  title: program.title,
                  type: "four_year_quarters",
                  publication: "archived_quarter_example",
                  usage: ["exclude_quarter"],
                  programIds: [program.id],
                  candidate: false,
                  semesters: 0,
                  periods: 1,
                },
              ],
            },
          });
      }
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => problems.push(error.message));
    page.setDefaultTimeout(16000);
    await page.goto(root + "/planning");
    await page
      .getByRole("button", {
        name: t("Four-year examples", "四年示例"),
        exact: true,
      })
      .click();
    const gallery = page.locator('[data-analytics-area="planning_examples"]');
    const savedCount = () =>
      page.evaluate((key) => {
        const plan = JSON.parse(localStorage.getItem(key) ?? "null");
        return plan?.semesters?.flatMap((s) => s.courses).length ?? 0;
      }, PLAN_STORAGE_KEY);
    const tab = (name) => gallery.getByRole("tab", { name, exact: true });
    const button = (name) => gallery.getByRole("button", { name, exact: true });
    const osu = tab(t("OSU sources", "OSU 资料"));
    await gallery
      .getByRole("combobox", { name: t("Program", "专业"), exact: true })
      .click();
    await page.locator('[data-choice-value="918"]').click();
    await button(t("View program requirements", "查看专业要求")).waitFor();
    assert.equal(reads, 0);
    assert.equal(await savedCount(), 0);
    await osu.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("data-tab-value") === "simulation",
    );
    await page.keyboard.press("Enter");
    await button(t("Retry", "重试")).waitFor();
    assert.ok(reads > 0);
    const failed = reads;
    offline = false;
    await button(t("Retry", "重试")).click();
    const detail = gallery.locator('[data-simulation="918"]');
    await detail.waitFor();
    assert.ok(reads > failed);
    assert.equal(await detail.locator("[data-simulation-term]").count(), 8);
    assert.equal(await detail.locator('[data-seasonal="true"]').count(), 6);
    assert.equal(
      await detail.getByText("MATH 2366", { exact: true }).count(),
      1,
    );
    assert.equal(
      await detail.getByText("ENGLISH 1110.01", { exact: true }).count(),
      1,
    );
    assert.equal(
      await detail
        .getByRole("button", { name: /Add to plan|添加到规划/ })
        .count(),
      0,
    );
    const label = t("Assumptions and OSU sources", "路径假设与 OSU 来源");
    const source = detail.getByRole("button", { name: label });
    assert.equal(await detail.locator("details").count(), 0);
    await source.press("Space");
    const panel = page.getByRole("dialog", { name: label });
    await panel.waitFor();
    assert.ok(
      (await panel.locator('a[href^="https://fisher.osu.edu/"]').count()) > 0,
    );
    assert.match(await panel.innerText(), /AU2022/);
    assert.match(await panel.innerText(), /MATH 1151/);
    if (output)
      await page.screenshot({
        path: output + "/simulation-evidence-" + width + "-" + locale + ".png",
      });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    assert.ok(await source.evaluate((el) => document.activeElement === el));
    assert.match(await detail.innerText(), /AU2022/);
    assert.match(await detail.innerText(), /2026-12-14/);
    if (output) {
      await detail
        .locator("[data-simulation-term]")
        .first()
        .evaluate((term) => term.scrollIntoView({ block: "center" }));
      await page.screenshot({
        path: output + "/simulation-terms-" + width + "-" + locale + ".png",
      });
    }
    assert.match(await detail.innerText(), /Columbus|哥伦布/);
    assert.match(await detail.innerText(), /read.only|只读/i);
    assert.equal(await savedCount(), 0);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await button(t("All simulations", "全部模拟示例")).click();
    const search = gallery.getByRole("searchbox");
    await search.fill("no-such-simulation");
    await button(t("Clear filters", "清除筛选")).click();
    await search.fill("INFOSYS");
    const row = gallery.locator('[data-simulated-program="918"]');
    await row.focus();
    await page.keyboard.press("Enter");
    await detail.waitFor();
    await page.waitForFunction(() =>
      document.activeElement?.matches("[data-simulation] h3"),
    );
    await button(t("All simulations", "全部模拟示例")).click();
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("data-simulated-program") ===
        "918",
    );
    assert.equal(await search.inputValue(), "INFOSYS");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await osu.click();
    await button(t("View program requirements", "查看专业要求")).waitFor();
    await tab(t("AI simulations", "AI 模拟示例")).click();
    await detail.waitFor();
    await button(t("Plan from requirements", "按专业要求规划")).click();
    await gallery.waitFor({ state: "hidden" });
    assert.equal(await savedCount(), 0);
    assert.deepEqual(problems, []);
    console.log(
      "Lazy gallery, keyboard, filters and recovery passed",
      width,
      locale,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
