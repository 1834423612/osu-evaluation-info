import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";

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
  const status = page.locator('[data-seasonal-outage][role="status"]');
  await status.waitFor({ timeout: 60000 });
  const choices = page.locator("[data-study-course]");
  await choices.first().waitFor();
  const codes = () =>
    choices.evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-study-course")),
    );
  const fallback = await codes();
  assert(
    requests.some(
      (q) =>
        q.campus === "COL" && !q.detail && q.codes.includes("ACCTMIS 2200"),
    ),
  );
  assert.equal(await page.locator("[data-seasonal-choice]").count(), 0);
  await status.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await capture("unavailable");
  const count = requests.length;
  await history.uncheck();
  await status.waitFor({ state: "detached", timeout: 60000 });
  await choices.first().waitFor();
  assert.equal(requests.length, count);
  assert.deepEqual(await codes(), fallback);
  await page.unroute(route, unavailable);
  const available = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/catalog/history" && r.ok(),
    { timeout: 60000 },
  );
  await history.check();
  await available;
  await choices.first().waitFor();
  assert.equal(await status.count(), 0);
  await capture("retry");
});
