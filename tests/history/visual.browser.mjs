import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";

await runHistoryScreens(
  "calendar",
  async ({ page, origin, t, width, capture, choose }) => {
    await page.clock.setFixedTime(new Date("2026-12-25T17:00:00Z"));
    await page.goto(
      origin + "/?term=1272&campus=col&filters=1&q=ACCTMIS+2200",
      { waitUntil: "domcontentloaded" },
    );
    const card = page
      .locator('.course-card[data-analytics-value="ACCTMIS 2200"]')
      .first();
    await card.locator("[data-history-latest]").waitFor();
    assert.equal(await card.locator("[data-history-sources]").count(), 0);
    await card.locator('[data-analytics-action="course_open"]').click();
    const header = page.locator(".course-detail-header");
    await header.waitFor();
    const original = await page.evaluateHandle(() => [
      document.querySelector(".course-card"),
      document.querySelector(".course-detail-header"),
    ]);
    // While the lazy bundle is in flight, the route-level fallback must not
    // replace the search list, dialog or active tab. Also covers a warm bundle.
    const scripts = origin + "/_next/static/chunks/**";
    const gate = Promise.withResolvers();
    const delay = async (route) => {
      if (route.request().resourceType() === "script") await gate.promise;
      await route.continue();
    };
    await page.route(scripts, delay);
    const tab = page.locator('[data-tab-value="history"]');
    try {
      await tab.click();
      await page.waitForFunction(
        () =>
          document.querySelector(
            "[data-history-module-loading], [data-offering-history]",
          ) ||
          !document.querySelector(".course-detail-header")?.getClientRects()
            .length,
      );
      assert.equal(await tab.getAttribute("aria-selected"), "true");
      assert.ok(await header.isVisible());
      assert.ok(await card.isVisible());
      await capture("opening");
    } finally {
      gate.resolve();
    }
    const pane = page.locator("[data-offering-history]");
    await pane.locator("[data-observed-term]").waitFor();
    await page.unroute(scripts, delay);
    assert.ok(
      await original.evaluate((nodes) => nodes.every((n) => n.isConnected)),
    );
    await original.dispose();
    const height = async (button) => (await button.boundingBox()).height;
    assert.equal(
      await height(card.locator("[data-history-open]")),
      await height(
        card.getByRole("button", {
          name: t("Syllabus", "教学大纲"),
          exact: true,
          includeHidden: true,
        }),
      ),
    );
    const map = pane.locator("[data-history-map]");
    assert.equal(
      await map.count(),
      1,
      "An accessible season and year view is required",
    );
    const term = (key) => pane.locator('[data-history-cell="' + key + '"]');
    const summer = term("1264");
    const query = () => new URL(page.url()).searchParams;
    const reads = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path === "/api/catalog/search" || path === "/api/catalog/history")
        reads.push(path);
    });
    assert.equal(await summer.getAttribute("data-calendar-kind"), "grades");
    assert.equal(await term("1272").getAttribute("data-calendar-kind"), "next");
    assert.notEqual(
      await term("1268").getAttribute("data-calendar-kind"),
      "current",
    );
    assert.match(await summer.getAttribute("aria-label"), /SU2026/);
    await summer.focus();
    await summer.press("ArrowLeft");
    assert.equal(
      await term("1254").evaluate((el) => el === document.activeElement),
      true,
    );
    await page.keyboard.press("Enter");
    await pane.locator('[data-observed-term="1254"]').waitFor();
    assert.equal(await term("1254").getAttribute("aria-pressed"), "true");
    await summer.click();
    await pane.locator('[data-observed-term="1264"]').waitFor();
    assert.equal(query().get("historyTerm"), "1264");
    assert.equal(query().get("term"), "1272");
    assert.equal(query().get("campus"), "col");
    assert.deepEqual(reads, [], "A selection must not reload the course list");
    const count = (key) => pane.locator('[data-history-count="' + key + '"]');
    const reported = await count("reported").boundingBox();
    const eari = await count("eari").boundingBox();
    assert(
      Math.abs(reported.y - eari.y) <= 3 && Math.abs(reported.x - eari.x) > 90,
      "Grade and enrollment need distinct columns",
    );
    const center = async (el) =>
      el.evaluate((n) => n.scrollIntoView({ block: "center" }));
    const backgrounds = new Set();
    const selectedFills = new Set();
    const cueFills = new Set();
    for (const mode of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: mode });
      await page.waitForFunction(
        (scheme) =>
          matchMedia("(prefers-color-scheme: " + scheme + ")").matches,
        mode,
      );
      assert.equal(await summer.getAttribute("aria-pressed"), "true");
      await center(map);
      await capture("calendar-" + mode);
      const background = await map.evaluate(
        (n) => getComputedStyle(n).backgroundColor,
      );
      const fill = await summer.evaluate(
        (n) => getComputedStyle(n).backgroundColor,
      );
      backgrounds.add(background);
      selectedFills.add(fill);
      console.log(t("en", "zh"), width, mode, { background, fill });
      await center(count("letters"));
      const credits = pane.locator("[data-history-sources]");
      await credits.waitFor();
      assert(
        await credits.evaluate((el) =>
          [...el.querySelectorAll("a")].every(
            (link) =>
              getComputedStyle(link).color === getComputedStyle(el).color,
          ),
        ),
        "Source links should use the same neutral tone as attribution",
      );
      await capture("comparison-" + mode);
      await center(pane.locator('[data-history-mark="B-"]'));
      await capture("distribution-" + mode);
      const list = pane.locator('[data-tab-value="list"]');
      const bars = pane.locator('[data-tab-value="bars"]');
      await list.focus();
      await list.press("ArrowRight");
      await pane.locator('[data-grade-view="bars"]').waitFor();
      assert.equal(await bars.getAttribute("aria-selected"), "true");
      assert.equal(await summer.getAttribute("aria-pressed"), "true");
      const mark = (label) =>
        pane.locator('[data-history-mark="' + label + '"]');
      const color = (label) =>
        mark(label)
          .locator("[data-grade-bar]")
          .evaluate((n) => getComputedStyle(n).backgroundColor);
      assert.notEqual(await color("A"), await color("E"));
      const palette = await Promise.all(["A", "B", "C", "D", "E"].map(color));
      assert.equal(new Set(palette).size, 5);
      for (const fill of palette) {
        const rgb = fill.match(/\d+/g).map(Number);
        assert.ok(
          Math.max(...rgb) - Math.min(...rgb) >= 120,
          "distinct chroma: " + fill,
        );
      }
      const cue = pane.locator(
        '[data-history-distribution] [data-grade-signal="low"]',
      );
      assert.ok(await cue.isVisible());
      const contrast = await cue.evaluate((node) => {
        const tone = (value) =>
          value
            .match(/\d+/g)
            .map(Number)
            .reduce((total, component, i) => {
              const c = component / 255;
              return (
                total +
                [0.2126, 0.7152, 0.0722][i] *
                  (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
              );
            }, 0.05);
        const { color, backgroundColor } = getComputedStyle(node);
        return [
          backgroundColor,
          Math.max(
            tone(color) / tone(backgroundColor),
            tone(backgroundColor) / tone(color),
          ),
        ];
      });
      cueFills.add(contrast[0]);
      assert.ok(contrast[1] >= 4.5, "legible grade badge");
      console.log("grade badge", mode, contrast, palette);
      assert.equal(
        await cue.innerText(),
        await header
          .locator('[data-grade-summary] [data-grade-signal="low"]')
          .innerText(),
      );
      assert.match(await cue.innerText(), /D\/E/);
      assert.match(await mark("A").innerText(), /12\s+23\.1%/);
      assert.doesNotMatch(await mark("W").innerText(), /%/);
      const definitions = pane.locator("[data-mark-definitions]");
      await definitions.focus();
      await definitions.press("Enter");
      assert.equal(await definitions.getAttribute("aria-expanded"), "true");
      assert.equal(query().get("historyGlossary"), "open");
      assert.match(await mark("W").innerText(), /withdraw|退课/i);
      assert.match(await mark("EN").innerText(), /attendance|出勤/i);
      assert.match(await mark("P").innerText(), /in progress|进行/i);
      assert.match(await mark("PA").innerText(), /passed|通过/i);
      await center(mark("P"));
      await capture("definitions-" + mode);
      await definitions.click();
      await center(mark("B-"));
      await capture("bars-" + mode);
      await list.click();
      await pane.locator('[data-grade-view="list"]').waitFor();
      await center(credits);
      assert.ok(
        await credits.evaluate((el) =>
          [...el.querySelectorAll("a")].every((a) => a.querySelector("svg")),
        ),
      );
      await capture("sources-" + mode);
    }
    assert.equal(
      backgrounds.size,
      2,
      "The chart must respond to system color scheme",
    );
    assert.equal(
      selectedFills.size,
      2,
      "The selected semester must adapt to both palettes",
    );
    assert.equal(cueFills.size, 2, "grade badge must adapt to both palettes");
    await page.emulateMedia({ colorScheme: "light" });
    const view = (key) => pane.locator('[data-grade-view="' + key + '"]');
    const selectView = async (key) => {
      await pane.locator('[data-tab-value="' + key + '"]').click();
      await view(key).waitFor();
      assert.equal(query().get("historyView"), key);
    };
    const expectTerm = async (key) => {
      await pane.locator('[data-observed-term="' + key + '"]').waitFor();
      assert.equal(await term(key).getAttribute("aria-pressed"), "true");
    };
    const closeHistory = async () => {
      await page.keyboard.press("Escape");
      await pane.waitFor({ state: "hidden" });
      await page.waitForURL((url) => !url.searchParams.has("course"));
      assert.equal(query().get("q"), "ACCTMIS 2200");
      assert.equal(query().get("term"), "1272");
      assert.equal(query().get("campus"), "col");
      assert(![...query().keys()].some((key) => key.startsWith("history")));
    };
    const openHistory = async () => {
      await card.locator("[data-history-open]").click();
      await pane.waitFor();
    };
    const depth = () => page.evaluate(() => history.state.courseDetailDepth);
    const before = await depth();
    const glossary = pane.locator("[data-mark-definitions]");
    await glossary.click();
    await selectView("bars");
    assert.equal(await depth(), before);
    await page.goBack();
    await page
      .locator('[data-tab-value="sections"][aria-selected="true"]')
      .waitFor();
    assert(!query().has("historyView"));
    await page.goForward();
    await expectTerm("1264");
    await view("bars").waitFor();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expectTerm("1264");
    await view("bars").waitFor();
    assert.equal(await glossary.getAttribute("aria-expanded"), "true");
    await term("1268").click();
    await expectTerm("1268");
    await closeHistory();
    await openHistory();
    await expectTerm("1268");
    assert.equal(query().get("historyTerm"), "1268");
    await summer.click();
    await expectTerm("1264");
    await view("bars").waitFor();

    assert.equal(await glossary.getAttribute("aria-expanded"), "true");
    await glossary.click();
    // Opening a link may override both controls, but it is not a new preference.
    const linked = new URL(page.url());
    linked.searchParams.set("historyTerm", "1254");
    linked.searchParams.set("historyView", "list");
    linked.hash = "course";
    await page.goto(linked.toString(), { waitUntil: "domcontentloaded" });
    await expectTerm("1254");
    await view("list").waitFor();
    linked.searchParams.set("historyTerm", "1998");
    linked.searchParams.set("historyView", "bad");
    linked.searchParams.set("historyCampus", "unknown");
    await page.goto(linked.toString(), { waitUntil: "domcontentloaded" });
    await expectTerm("1264");
    await view("bars").waitFor();
    await selectView("list");
    assert.equal(new URL(page.url()).hash, "#course");
    await closeHistory();
    await openHistory();
    await expectTerm("1264");
    const earlier = pane.getByRole("button", {
      name: t("Earlier years", "更早年份"),
      exact: true,
    });
    await earlier.click();
    assert.equal(await term("1264").count(), 0);
    await pane
      .getByRole("button", { name: t("Later years", "更近年份"), exact: true })
      .click();
    await term("1264").waitFor();
    await summer.click();
    await expectTerm("1264");
    await choose(t("History campus", "历史校区"), "MNS");
    await pane.locator('[data-observed-term="1268"]').waitFor();
    assert.equal(query().get("historyCampus"), "MNS");
    assert.equal(query().get("campus"), "col");
    assert.equal(await map.locator("[data-history-cell]").count(), 6);
    assert.equal(await map.locator("[data-history-gap]").count(), 9);
    assert.notEqual(
      await term("1268").getAttribute("data-calendar-kind"),
      "current",
    );
    assert.notEqual(
      await term("1268").getAttribute("data-calendar-kind"),
      "next",
    );
    assert.equal(await map.locator('a[href*="grades.llc"]').count(), 0);
    await center(map);
    await capture("sparse");
    if (width < 500) {
      await page.setViewportSize({ width: 320, height: 740 });
      await center(map);
      await capture("narrow");
      const target = await term("1268").boundingBox();
      assert(target.width >= 32 && target.height >= 32);
      assert.equal(
        await map.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        true,
      );
      await page.setViewportSize({ width, height: 844 });
    }
    await term("1248").click();
    await expectTerm("1248");
    await selectView("bars");
    await choose(t("History campus", "历史校区"), "COL");
    await expectTerm("1264");
    await choose(t("History campus", "历史校区"), "MNS");
    await expectTerm("1248");
    await closeHistory();
    await openHistory();
    await expectTerm("1248");
    await view("bars").waitFor();

    // A view is common to the entire site, but a course and its parent
    // semester must not inherit another course's campus, year or selection.
    await page.goto(origin + "/?term=1272&campus=col&filters=1&q=MATH+1151", {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator(
        '.course-card[data-analytics-value="MATH 1151"] [data-history-open]',
      )
      .first()
      .click();
    await expectTerm("1272");
    await term("1258").click();
    await expectTerm("1258");
    await view("bars").waitFor();
    await page.goto(
      origin + "/?term=1268&campus=col&filters=1&q=ACCTMIS+2200",
      { waitUntil: "domcontentloaded" },
    );
    await openHistory();
    await expectTerm("1272");
    assert.equal(query().get("term"), "1268");
    assert.notEqual(query().get("historyCampus"), "MNS");
    await summer.click();
    await expectTerm("1264");
    await view("bars").waitFor();

    // Deny both reads and writes only to the new keys. Keep the locale and
    // fixture setup working and exercise the URL-only path through a reload.
    await page.addInitScript(() => {
      for (const action of ["getItem", "setItem"]) {
        const original = Storage.prototype[action];
        Storage.prototype[action] = function (key, ...args) {
          if (
            key === "course-atlas:history-picks:v1" ||
            key === "course-atlas:view:historyView:v1"
          )
            throw new DOMException("Blocked in test", "SecurityError");
          return original.call(this, key, ...args);
        };
      }
    });
    await page.goto(
      origin + "/?term=1272&campus=col&filters=1&q=ACCTMIS+2200",
      { waitUntil: "domcontentloaded" },
    );
    await openHistory();
    await expectTerm("1272");
    await summer.click();
    await expectTerm("1264");
    await view("list").waitFor();
    await selectView("bars");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expectTerm("1264");
    await view("bars").waitFor();
    await capture("url-only");
    await closeHistory();
  },
);
