import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fixtureIndex, fixturePlan } from "./discovery-fixtures.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const dir = process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/discovery-browser";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [1440, "zh"],
    [390, "en"],
    [320, "zh"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 920 },
    });
    await context.addInitScript(
      ({ locale, key, plan }) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem(key, JSON.stringify(plan));
      },
      { locale, key: PLAN_STORAGE_KEY, plan: fixturePlan() },
    );
    const requests = [],
      errors = [];
    await context.route("**/*", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      requests.push(
        decodeURIComponent(url.search) + " " + (request.postData() ?? ""),
      );
      if (url.origin !== base || url.pathname.startsWith("/_vercel"))
        return route.abort();
      if (url.pathname === "/api/popular") {
        const index = fixtureIndex();
        const start = Number(url.searchParams.get("offset"));
        return route.fulfill({
          json: {
            ...index,
            candidates: index.candidates.slice(start, start + 5),
            next: start ? null : 5,
          },
        });
      }
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(7500);
    const t = (en, zh) => (locale === "en" ? en : zh);
    await p.goto(base + "/popular");
    const rows = p.locator("main li button");
    const ready = async (n) => {
      await p.waitForFunction(
        (n) => document.querySelectorAll("main li button").length === n,
        n,
      );
    };
    const button = (name) => p.getByRole("button", { name, exact: true });
    const select = async (name, value) => {
      await p.getByRole("combobox", { name, exact: true }).click();
      await p.locator('[data-choice-value="' + value + '"]').click();
    };
    await ready(5);
    const check = async (name) => {
      await p.waitForTimeout(270);
      await p.screenshot({ path: dir + "/" + name + "-" + width + ".png" });
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
    };
    await check("all");
    if (width < 600) await button(t("Filters", "筛选偏好")).click();
    assert(
      !(await rows.filter({ hasText: /MATH (3345|1151|2255|1172)/ }).count()),
    );
    await p
      .getByRole("checkbox", { name: /Hide completed|隐藏已修/ })
      .uncheck();
    await ready(8);
    await select(t("Official score", "正式评教"), "none");
    await ready(3);
    await button(t("Reset filters", "重置筛选")).click();
    await button(
      t(width < 600 ? "My plan" : "My requirements", "规划要求"),
    ).click();
    await ready(0);
    await select(t("Program and version", "专业及版本"), "program-0");
    await ready(1);
    assert.match(await rows.first().innerText(), /MATH 1152/);
    await check("requirement");
    await select(t("Program and version", "专业及版本"), "program-1");
    await ready(1);
    await rows.filter({ hasText: "MATH 2173" }).waitFor();
    await p
      .getByRole("searchbox", { name: t("Interests", "兴趣关键词") })
      .fill("private-interest-word");
    await ready(0);
    assert.equal(
      requests.some((x) =>
        /program-0|program-1|rule-0|private-interest-word|Local.Path|Local.rule|AU2025|AU2026|PRIVATE/.test(
          x,
        ),
      ),
      false,
    );
    await button(t("Reset filters", "重置筛选")).click();
    await p
      .getByRole("tab", { name: t("Instructors", "教师"), exact: true })
      .click();
    await rows
      .filter({ hasText: /Professor/ })
      .first()
      .waitFor();
    await ready(5);
    await p
      .getByRole("tab", { name: t("Sections", "班次"), exact: true })
      .click();
    await ready(10);
    assert.deepEqual(errors, []);
    console.log(
      "Private discovery matched plans and filtered locally at",
      width,
      locale,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
