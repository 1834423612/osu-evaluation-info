import assert from "node:assert/strict";
import { runHistoryScreens } from "../history/session.browser.mjs";

await runHistoryScreens(
  "workspace",
  async ({ page, origin, width, t, capture, choose }) => {
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(
      origin + "/planning?studyFormat=invalid&ref=workspace#plan",
      {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      },
    );
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    const preview = button(t("Preview schedule", "生成排课预览"));
    await preview.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("planView"), "map");
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    await preview.click();
    const overview = page.locator("[data-study-overview]");
    await overview.waitFor({ timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    const positions = async () =>
      page.evaluate(() => {
        const top = (s) =>
          document.querySelector(s).getBoundingClientRect().top;
        return {
          credits: top("[data-study-overview]"),
          load: top("[data-floating-obstacle][role=group]"),
          first: top("[data-term-index='0']"),
          check: top("[data-study-assessment]"),
          settings: top("[data-plan-settings]"),
          download: top("[data-study-export]"),
          height: innerHeight,
        };
      });
    const check = async () => {
      const p = await positions();
      console.log(width, p);
      assert.ok(p.load < p.height * 0.68, "load should be near the top");
      assert.ok(p.download >= 0 && p.download < p.load);
      assert.ok(
        p.credits < p.first && p.first < p.height,
        "show the first term immediately",
      );
      assert.ok(p.first < p.check && p.load < p.settings);
    };
    await capture("first");
    await check();
    await page.locator("[data-credit-ledger]").press("Enter");
    await page.getByRole("dialog").waitFor();
    await capture("ledger");
    await page.keyboard.press("Escape");
    await page.locator("[data-credit-ledger]:focus").waitFor();
    await page.locator("[data-study-export]").press("Enter");
    await page.getByRole("dialog").waitFor();
    await capture("export");
    const dialog = page.getByRole("dialog");
    await dialog.locator("pre").waitFor();
    await dialog.getByText("PNG", { exact: true }).click();
    const params = () => new URL(page.url()).searchParams;
    assert.equal(params().get("studyFormat"), "png");
    assert.equal(params().get("ref"), "workspace");
    assert.equal(new URL(page.url()).hash, "#plan");
    await page.keyboard.press("Escape");
    await page.locator("[data-study-export]:focus").waitFor();
    await page.locator("[data-edit-schedule]").press("Enter");
    await page.locator("[data-plan-settings]:focus").waitFor();
    assert.equal(params().get("studyPane"), "settings");
    const info = page.locator("[data-specialization-info]");
    await info.press("Enter");
    await page.getByText(/first term your program|从哪个学期开始/).waitFor();
    await capture("specialization");
    await page.keyboard.press("Escape");
    assert(await info.evaluate((el) => document.activeElement === el));
    await preview.click();
    await overview.waitFor({ timeout: 60000 });
    await page.locator("[data-study-saved]").waitFor();
    assert.equal(params().get("studyPane"), "schedule");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("[data-study-restored]").waitFor({ timeout: 60000 });
    await overview.waitFor({ timeout: 60000 });
    await page
      .locator("[data-edit-schedule]")
      .evaluate((el) =>
        el
          .closest("[data-study-result]")
          .scrollIntoView({ block: "start", behavior: "instant" }),
      );
    await check();
    await capture("restored");
    const verifyFormat = async () => {
      await page.locator("[data-study-export]").press("Enter");
      await dialog.getByText("PNG", { exact: true }).waitFor();
      assert.equal(
        await dialog
          .getByText("PNG", { exact: true })
          .getAttribute("data-state"),
        "on",
      );
      await page.keyboard.press("Escape");
      await page.locator("[data-study-export]:focus").waitFor();
    };
    await verifyFormat();
    await page.evaluate(() => {
      const url = new URL(location.href);
      url.searchParams.delete("studyFormat");
      history.replaceState(history.state, "", url);
    });
    await verifyFormat();
    const views = page.getByRole("navigation", {
      name: t("Planning views", "规划视图"),
    });
    const examples = views.getByRole("button", {
      name: t("Four-year examples", "四年示例"),
    });
    await examples.click();
    assert.equal(params().get("planView"), "official");
    await page.reload({ waitUntil: "domcontentloaded" });
    await views
      .locator('[aria-current="page"][data-analytics-label="official"]')
      .waitFor();
    await page.goto(origin + "/planning?term=Spring2027");
    await views
      .locator('[aria-current="page"][data-analytics-label="board"]:enabled')
      .waitFor();
    assert.equal(new URL(page.url()).searchParams.get("term"), "Spring2027");
  },
);
