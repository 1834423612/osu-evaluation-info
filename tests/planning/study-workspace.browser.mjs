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
    const settings = page.locator("[data-plan-settings]");
    const maxLoad = settings.getByRole("spinbutton", {
      name: /Credits per term, max|每学期学分上限/,
    });
    const position = () =>
      maxLoad.evaluate((input) => ({
        editor: input.form.getBoundingClientRect().top + scrollY,
        input: input.getBoundingClientRect().top,
        scroll: scrollY,
        focused: document.activeElement === input,
      }));
    await page.evaluate(() => document.fonts.ready);
    const initial = await position();
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    await page.locator("[data-study-saved]").waitFor();
    const saved = await position();
    assert.ok(
      Math.abs(initial.input + initial.scroll - saved.input - saved.scroll) <=
        1,
      "the save status does not displace the first setting",
    );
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
          check:
            document.querySelector("[data-study-assessment]")?.getClientRects()
              .length ?? 0,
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
      assert.equal(p.check, 0, "inactive panels take no space");
      assert.ok(p.settings < p.download, "settings stay ahead of the schedule");
      assert.ok(p.load >= 0, "term load is visible after explicit navigation");
    };
    await capture("first");
    await check();
    const tab = (name) => page.locator('[data-study-tab="' + name + '"]');
    const terms = page.locator("[data-term-index]:visible");
    assert.ok((await terms.count()) <= 2);
    await tab("terms").press("ArrowRight");
    await page
      .locator('[data-study-tab="checks"][aria-selected="true"]:focus')
      .waitFor();
    await page.locator("[data-study-assessment]").waitFor();
    assert.equal(await terms.count(), 0);
    await capture("checks");
    await tab("checks").press("Home");
    await page.locator('[data-study-tab="terms"]:focus').waitFor();
    const bars = page.locator("[data-floating-obstacle][role=group] > button");
    await bars.nth(2).press("Enter");
    await page.locator('[data-term-index="2"]:focus').waitFor();
    assert.equal(new URL(page.url()).searchParams.get("studyPage"), "3");
    await bars.first().click();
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
    // Stop the catalog response so the editor can receive focus while the
    // automatic preview is pending. Don't scroll to the result to mask jumps.
    await tab("checks").click();
    assert.equal(params().get("studyTab"), "checks");
    const catalog = /\/api\/planning\/reference\?view=catalog&/;
    const gate = Promise.withResolvers();
    const hold = async (route) => {
      await gate.promise;
      await route.fallback();
    };
    await page.route(catalog, hold);
    let loading;
    try {
      await Promise.all([
        page.waitForRequest(catalog),
        page.reload({ waitUntil: "domcontentloaded" }),
      ]);
      await page
        .locator('[data-study-result][aria-busy="true"]')
        .waitFor({ state: "attached" });
      await page.locator("[data-study-saved]").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await maxLoad.focus();
      loading = await position();
      assert.ok(loading.focused);
      await capture("restoring");
    } finally {
      gate.resolve();
    }
    await page
      .locator("[data-study-restored][data-study-reused]")
      .waitFor({ timeout: 60000 });
    assert.equal(await tab("checks").getAttribute("aria-selected"), "true");
    assert.ok(!(await overview.isVisible()));
    await page.unroute(catalog, hold);
    const restored = await position();
    console.log("auto restore", { loading, restored });
    await capture("after-auto");
    assert.ok(
      Math.abs(loading.editor - restored.editor) <= 1,
      "automatic results must not displace settings",
    );
    assert.ok(
      Math.abs(loading.input - restored.input) <= 1,
      "the field being edited stays in place",
    );
    assert.equal(restored.scroll, loading.scroll);
    assert.ok(restored.focused);
    await tab("terms").click();
    await maxLoad.focus();
    const previousLimit = await maxLoad.inputValue();
    await maxLoad.fill(previousLimit === "14" ? "15" : "14");
    await overview.waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(
        () =>
          Object.keys(sessionStorage).filter((k) =>
            k.startsWith("course-atlas:study-result:"),
          ).length,
      ),
      0,
    );
    const editing = await position();
    await overview.waitFor({ timeout: 60000 });
    assert.equal(await page.locator("[data-study-reused]").count(), 0);
    const updated = await position();
    assert.ok(updated.focused);
    assert.equal(updated.scroll, editing.scroll);
    assert.ok(
      Math.abs(updated.input - editing.input) <= 1,
      "recalculation preserves the active input",
    );
    await button(t("View results", "查看结果")).press("Enter");
    await page.locator("[data-study-result] h3:focus").waitFor();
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
    await button(t("Requirements", "专业要求")).click();
    await settings.waitFor({ state: "hidden" });
    await button(t("Balance semesters", "多学期排课")).click();
    await settings.waitFor();
    const returning = await position();
    await overview.waitFor({ timeout: 60000 });
    const returned = await position();
    assert.equal(
      returned.scroll,
      returning.scroll,
      "tab reentry keeps the viewport in place",
    );
    assert.ok(
      Math.abs(returned.editor - returning.editor) <= 1,
      "returning to the planner keeps the settings above the preview",
    );
    const layout = await positions();
    assert.ok(layout.settings < layout.download);
    await capture("returned");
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
