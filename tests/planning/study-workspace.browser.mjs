import assert from "node:assert/strict";
import { runHistoryScreens } from "../history/session.browser.mjs";

await runHistoryScreens(
  "workspace",
  async ({ page, origin, width, t, capture, choose }) => {
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(
      origin + "/planning?studyTab=save&studyFormat=invalid&ref=workspace#plan",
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
          region: top("[data-study-result]"),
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
      assert.ok(p.settings < p.region, "settings stay ahead of the schedule");
      assert.ok(p.load >= 0, "term load is visible after explicit navigation");
    };
    assert.equal(await page.locator('[data-study-tab="save"]').count(), 0);
    const dock = page.locator("[data-plan-dock]");
    await dock.waitFor();
    const track = page.locator("[data-plan-track]");
    const tabLine = await page
      .locator("[data-study-tab]")
      .evaluateAll((items) =>
        items.map((b) => Math.round(b.getBoundingClientRect().top)),
      );
    assert.equal(tabLine.length, 6);
    assert.equal(new Set(tabLine).size, 1, "all six views occupy one row");
    assert(
      (await track.boundingBox()).height <= 101,
      "the schedule toolbar stays compact",
    );
    await page.waitForFunction(
      () => document.querySelector("[data-plan-track]")?.scrollLeft > 40,
    );
    assert.equal(
      await page.locator("[data-term-jump=previous]:visible").count(),
      1,
    );
    assert.equal(
      await page.locator("[data-term-jump=next]:visible").count(),
      1,
    );
    assert(await page.locator("[data-study-save-footer]").isVisible());
    await capture("first");
    await check();
    const tab = (name) => page.locator('[data-study-tab="' + name + '"]');
    const terms = page.locator("[data-term-index]:visible");
    assert.ok((await terms.count()) <= 2);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const next = page.locator("[data-term-jump=next]:visible");
    await next.press("Enter");
    await page.locator('[data-term-index="2"]:focus').waitFor();
    await page.evaluate(async () => {
      const root = document.documentElement;
      const sheet = document.querySelector("[data-term-index]").parentElement;
      let frames = 0;
      do {
        if (root.scrollWidth !== root.clientWidth || window.scrollX)
          throw Error(
            "Term transition widens page by " +
              (root.scrollWidth - root.clientWidth),
          );
        frames++;
        await new Promise(requestAnimationFrame);
      } while (sheet.getAnimations().length || frames < 4);
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const range = page.locator("[data-term-jump=load]");
    assert.match(
      await range.innerText(),
      /(?:SP|AU|SU)\d\d–(?:SP|AU|SU)\d\d|\d\d[春夏秋]–\d\d[春夏秋]/,
    );
    await page.evaluate(() => scrollBy(0, 160));
    await page.waitForFunction(
      () =>
        document.querySelector("[data-plan-dock]").getBoundingClientRect()
          .top >= 0,
    );
    const top = (await dock.boundingBox()).y;
    await page.evaluate(() => scrollBy(0, 180));
    assert(Math.abs((await dock.boundingBox()).y - top) < 2);
    const swap = page.locator("[data-toolbar-switch]");
    if (width < 500) {
      const picker = dock.locator("button[data-term-picker]");
      const menu = page.locator("[data-term-menu]");
      const entries = menu.getByRole("menuitemradio");
      await picker.waitFor();
      assert.equal(await dock.locator("[data-sticky-terms] select").count(), 0);
      const hit = await picker.boundingBox();
      const midX = hit.x + hit.width / 2,
        midY = hit.y + hit.height / 2;
      await page.mouse.move(midX - 4, midY);
      await page.mouse.down();
      await page.mouse.move(midX + 4, midY, { steps: 4 });
      await page.mouse.up();
      assert(
        !(await menu.isVisible()),
        "A short drag over the date is not a click",
      );
      await dock.locator("[data-sticky-jump=previous]").tap();
      await page.locator('[data-term-index="0"]:focus').waitFor();
      assert(await dock.locator("[data-sticky-jump=previous]").isDisabled());
      await dock.locator("[data-sticky-jump=next]").tap();
      await page.locator('[data-term-index="2"]:focus').waitFor();
      assert(
        (await range.innerText()).includes((await picker.innerText()).trim()),
      );
      await picker.tap();
      await menu.waitFor();
      assert.equal(
        await menu
          .locator("[aria-checked=true]")
          .getAttribute("data-term-entry"),
        "2",
      );
      assert.equal(
        await entries.count(),
        await page
          .locator("[data-floating-obstacle][role=group] > button")
          .count(),
      );
      await capture("term-menu");
      await picker.tap();
      await menu.waitFor({ state: "hidden" });
      assert.equal(await picker.getAttribute("aria-expanded"), "false");
      await picker.click();
      await menu.waitFor();
      await picker.click();
      await menu.waitFor({ state: "hidden" });
      await picker.tap();
      await menu.waitFor();
      await page.touchscreen.tap(width - 12, 460);
      await menu.waitFor({ state: "hidden" });
      await picker.tap();
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      await page.locator("[data-term-picker]:focus").waitFor();
      await picker.press("Enter");
      await menu.waitFor();
      const lastIndex = (await entries.count()) - 1;
      await page.keyboard.press("End");
      await menu
        .locator('[data-term-entry="' + lastIndex + '"]:focus')
        .waitFor();
      await page.keyboard.press("Enter");
      await page
        .locator('[data-term-index="' + lastIndex + '"]:focus')
        .waitFor();
      assert.equal(
        new URL(page.url()).searchParams.get("studyPage"),
        String(lastIndex + 1),
      );
      assert(await dock.locator("[data-sticky-jump=next]").isDisabled());
      if (lastIndex % 2 === 0)
        assert.doesNotMatch(await range.innerText(), /–|\//);
      await picker.tap();
      await entries.nth(2).tap();
      await page.locator('[data-term-index="2"]:focus').waitFor();
      await page.evaluate(() => scrollBy(0, 500));
      assert(Math.abs((await dock.boundingBox()).y - top) < 2);
      await capture("sticky-terms");
    }
    if (width < 500) {
      const cdp = await page.context().newCDPSession(page);
      const box = await track.boundingBox();
      const drag = (type, x) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x
            ? [{ x: box.x + x, y: box.y + box.height * 0.25 }]
            : [],
        });
      await drag("touchStart", 60);
      for (let i = 1; i <= 6; i++) {
        await drag("touchMove", 60 + i * 20);
        await page.waitForTimeout(50);
      }
      assert(
        await track.evaluate(
          (el) => el.scrollLeft > 25 && el.scrollLeft < el.clientWidth - 40,
        ),
        "toolbar follows a slow swipe before release",
      );
      await capture("swipe");
      await drag("touchMove", box.width - 8);
      await drag("touchEnd");
      await page.waitForFunction(
        () => document.querySelector("[data-plan-track]").scrollLeft < 2,
      );
    } else await swap.press("Enter");
    await page
      .locator('[data-plan-slide="profile"]:not([inert]) [data-plan-library]')
      .first()
      .waitFor();
    if (width < 500) {
      const trigger = dock
        .locator('[data-plan-library] [aria-haspopup="menu"]:visible')
        .first();
      const menu = page.getByRole("menu");
      const box = await trigger.boundingBox();
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, dx = 0) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints:
            type === "touchEnd"
              ? []
              : [{ x: box.x + box.width - 9 - dx, y: box.y + box.height / 2 }],
        });
      await touch("touchStart");
      await page.waitForTimeout(100);
      assert(
        !(await menu.isVisible()),
        "Touch-down must leave the swipe track free",
      );
      for (let dx = 5; dx <= Math.min(85, box.width - 12); dx += 5)
        await touch("touchMove", dx);
      assert(
        await track.evaluate((el) => el.scrollLeft > 10),
        "Swipe starts on the workspace name",
      );
      await page.waitForTimeout(175);
      await touch("touchEnd");
      await page.waitForFunction(
        () => document.querySelector("[data-plan-track]").scrollLeft < 2,
      );
      assert(!(await menu.isVisible()));
      await trigger.tap();
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      await trigger.press("Enter");
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
    }
    await swap.press("Enter");
    await page.waitForFunction(
      () => document.querySelector("[data-plan-track]").scrollLeft > 40,
    );
    await page.locator("[data-term-jump=previous]:visible").press("Enter");
    await page.locator('[data-term-index="0"]:focus').waitFor();
    await tab("terms").press("ArrowRight");
    await page
      .locator('[data-study-tab="checks"][aria-selected="true"]:focus')
      .waitFor();
    await page.locator("[data-study-assessment]").waitFor();
    assert.equal(await terms.count(), 0);
    await capture("checks");
    await tab("checks").press("End");
    const last = page.locator('[data-study-tab="sections"]:focus');
    await last.waitFor();
    const inStrip = () =>
      last.evaluate((el) => {
        const list = el.parentElement.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        return r.left >= list.left - 1 && r.right <= list.right + 1;
      });
    assert(
      await inStrip(),
      "keyboard focus brings the last view fully on screen",
    );
    if (width < 500) {
      await last.tap();
      assert.equal(await last.getAttribute("aria-selected"), "true");
    }
    await last.press("Home");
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
    assert.equal(
      await dialog.getByText("PDF", { exact: true }).getAttribute("data-state"),
      "on",
    );
    await dialog.getByText("JSON", { exact: true }).click();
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
    const collapse = page.locator("[data-settings-collapse]");
    const limitBeforeFold = await maxLoad.inputValue();
    await collapse.click();
    assert.equal(
      await page
        .locator("[data-settings-expand]")
        .getAttribute("aria-expanded"),
      "false",
    );
    assert(!(await maxLoad.isVisible()));
    await page.locator("[data-settings-expand]").press("Enter");
    assert.equal(await maxLoad.inputValue(), limitBeforeFold);
    assert.equal(await collapse.getAttribute("aria-expanded"), "true");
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
    await button(t("View results", "查看结果")).press("Enter");
    await page.locator("[data-plan-slide=results] h3:focus").waitFor();
    await tab("terms").click();
    await page.locator("[data-settings-expand]").waitFor();
    assert(
      !(await maxLoad.isVisible()),
      "settings collapse when leaving the active field",
    );
    await page.locator("[data-settings-expand]").click();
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
    console.log("edit refresh", { editing, updated });
    assert.equal(updated.scroll, editing.scroll);
    assert.ok(
      Math.abs(updated.input - editing.input) <= 1,
      "recalculation preserves the active input",
    );
    await button(t("View results", "查看结果")).press("Enter");
    await page.locator("[data-plan-slide=results] h3:focus").waitFor();
    await check();
    await capture("restored");
    const verifyFormat = async () => {
      await page.locator("[data-study-export]").press("Enter");
      await dialog.getByText("PNG", { exact: true }).waitFor();
      assert.equal(
        await dialog
          .getByText("PDF", { exact: true })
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
    const editorPosition = () =>
      settings.evaluate((form) => ({
        editor: form.getBoundingClientRect().top + scrollY,
        scroll: scrollY,
      }));
    const returning = await editorPosition();
    await overview.waitFor({ timeout: 60000 });
    const returned = await editorPosition();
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
    assert.ok(layout.settings < layout.region);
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
