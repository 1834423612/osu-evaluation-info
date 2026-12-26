import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";
import {
  studyTab,
  readStudyTerms,
  expandSettings,
} from "../planning/study-pages.mjs";

// The isolated synthetic reference provides DEV-INFO. The ordinary catalog,
// reference calls and solver remain real. Only the history read is faulted.
await runHistoryScreens("fallback", async ({ page, origin, t, capture }) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const requests = [];
  const route = "**/api/catalog/history";
  const unavailable = async (request) => {
    requests.push(request.request().postDataJSON());
    await request.fulfill({ status: 503, json: { error: "unavailable" } });
  };
  await page.route(route, unavailable);
  await page.goto(origin + "/planning", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await button(t("Balance semesters", "多学期排课")).click();
  await page.getByPlaceholder(/Information Systems, INFOSYS/).fill("DEV-INFO");
  await page.locator("#ref-program-990001").click();
  const preview = button(t("Preview schedule", "生成排课预览"));
  const history = page.getByRole("checkbox", {
    name: t("Use same-season history", "参考历年同季记录"),
    exact: true,
  });
  await history.check();
  await preview.click();
  await studyTab(page, "checks");
  const status = page.locator('[data-seasonal-outage][role="status"]');
  await status.waitFor({ timeout: 60000 });
  const codes = async () =>
    readStudyTerms(page, async (semester) => {
      assert.equal(await semester.locator("[data-seasonal-choice]").count(), 0);
      return semester
        .locator("[data-study-course]")
        .evaluateAll((els) => els.map((el) => el.dataset.studyCourse));
    });
  const fallback = await codes();
  assert(fallback.flat().length);
  assert(
    requests.some(
      (q) =>
        q.campus === "COL" && !q.detail && q.codes.includes("ACCTMIS 2200"),
    ),
  );
  await studyTab(page, "checks");
  await status.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await capture("unavailable");
  const count = requests.length;
  await expandSettings(page);
  await history.uncheck();
  await status.waitFor({ state: "detached", timeout: 60000 });
  assert.deepEqual(await codes(), fallback);
  assert.equal(requests.length, count);
  await page.unroute(route, unavailable);
  const available = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/catalog/history" && r.ok(),
    { timeout: 60000 },
  );
  await history.check();
  await available;
  const restored = await readStudyTerms(page, (semester) =>
    semester.locator("[data-study-course]").count(),
  );
  assert(restored.some((count) => count > 0));
  await studyTab(page, "checks");
  assert.equal(await status.count(), 0);
  await capture("retry");
});
