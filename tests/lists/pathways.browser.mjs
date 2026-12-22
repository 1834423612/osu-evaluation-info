import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import {
  readPathway,
  materialize,
} from "../../scripts/planning/pathway-fixture.mjs";
import { compareSchedules } from "../../src/lib/lists/pathway-comparison.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import { pathwayIndex as pathways } from "../../scripts/planning/pathway-fixture.mjs";

const published = pathways.find((p) => p.code === "FINANCE-BS").variants;
const transfers = published.filter((v) => v.theme === "transfer");

const origin = localOrigin(process.argv[2]);
const output = process.env.LIST_SCREENSHOTS;
if (output) mkdirSync(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});

// Isolate the community feed and account APIs. Use the published pathway index and
// routes, so a non-existent major or a wrong scenario fails at its destination.
const list = {
  id: "12345678-1234-4234-8234-123456789abc",
  title: "Student picks",
  author: "River",
  visibility: "public",
  itemCount: 2,
  followers: 1,
  tags: ["Electives"],
  cover: {
    kind: "icon",
    icon: "lucide:book-open",
    background: "#5e385e",
    color: "#fffdf8",
  },
};

async function checkLabelSpacing(page, context) {
  const overlaps = await page
    .locator('[data-chart="semester-load"] a b')
    .evaluateAll((labels) => {
      const boxes = labels.map((el) => el.getBoundingClientRect());
      return boxes.filter(
        (b, i) =>
          i > 0 &&
          boxes[i - 1].right > b.left + 0.5 &&
          boxes[i - 1].top < b.bottom &&
          b.top < boxes[i - 1].bottom,
      ).length;
    });
  assert.equal(overlaps, 0, context + " contains overlapping credit labels");
}
async function checkChart(page, terms, context) {
  await checkLabelSpacing(page, context);
  const expected = terms.map((term) => ["#term-" + term.key, term.load]);
  const actual = await page
    .locator('[data-chart="semester-load"] a')
    .evaluateAll((links) =>
      links.map((link) => [
        link.getAttribute("href"),
        Number(link.querySelector("b").textContent),
      ]),
    );
  assert.deepEqual(actual, expected, context);
  assert.equal(
    await page.locator("section[id^=term-]>ul>li").count(),
    terms.flatMap((t) => t.items).length,
    context,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    context,
  );
}

async function checkSubstitutions(page, t, shot) {
  await page.goto(origin + "/lists/pathways/INFOSYS-BS?variant=standard");
  const main = page.getByRole("main");
  const swap = (code) =>
    main.getByRole("button", {
      name: t("Alternatives for " + code, code + " 的备选课"),
      exact: true,
    });
  const dialog = page.getByRole("dialog");
  const search = dialog.getByLabel(t("Find an alternative", "搜索备选课"));
  const math = swap("MATH 1151");
  await math.click();
  const calculus = dialog
    .locator('[data-option-kind="official"]')
    .filter({ hasText: "MATH 1131" });
  assert.match(await calculus.innerText(), /Min\. C|最低 C/);
  await calculus.click();
  await dialog.waitFor({ state: "hidden" });
  await swap("BUSADM 1100").click();
  await search.fill("exp1100");
  const survey = dialog
    .locator("button[data-option-size]")
    .filter({ hasText: "EXP 1100.02" });
  await survey.first().waitFor();
  await shot("survey");
  await survey.first().click();
  await dialog.waitFor({ state: "hidden" });
  const natural = swap("ANTHROP 2200");
  await natural.click();
  await dialog
    .getByRole("button", { name: t("Bundles", "拼好课"), exact: true })
    .click();
  if (await search.count()) await search.fill("Earthsc 1108");
  const pair = dialog
    .locator('button[data-option-size="2"]')
    .filter({ hasText: "EARTHSC 1108" })
    .filter({ hasText: "EARTHSC 1200" })
    .first();
  await pair.waitFor();
  await shot("bundle");
  await pair.click();
  await page.waitForURL((url) => url.searchParams.getAll("swap").length === 3);
  await page.reload();
  const semesters = page.locator('[id^="term-"] > ul');
  for (const code of [
    "EXP 1100.02",
    "MATH 1131",
    "EARTHSC 1108",
    "EARTHSC 1200",
  ])
    await semesters
      .getByRole("button", { name: new RegExp(code) })
      .first()
      .waitFor();
  const pending = page.waitForEvent("download");
  await main
    .getByRole("button", { name: t("Download JSON", "下载 JSON") })
    .click();
  const payload = JSON.parse(
    readFileSync(await (await pending).path(), "utf8"),
  );
  assert.equal(
    payload.selection["ANTHROP 2200"],
    "EARTHSC 1108 + EARTHSC 1200",
  );
  assert.equal(
    payload.replacementEvidence["MATH 1151"].choice.minimumGrade,
    "C",
  );
  await natural.focus();
  await page.keyboard.press("Enter");
  await dialog
    .getByRole("button", { name: /ANTHROP 2200/ })
    .first()
    .click();
  await page.waitForURL((url) => url.searchParams.getAll("swap").length === 2);
  assert.equal(
    await semesters.getByRole("button", { name: /EARTHSC 1200/ }).count(),
    0,
  );
}

async function checkAllPathways(page) {
  await page.goto(
    origin + "/lists/pathways/FINANCE-BS?variant=work&compare=math",
  );
  await page.locator("#plan-differences").waitFor();
  for (const width of [640, 820, 1024, 1280, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await checkLabelSpacing(page, "Finance work vs math at " + width);
  }
  for (const item of pathways) {
    const data = readPathway(item.code);
    await page.goto(
      origin + "/lists/pathways/" + item.code + "?variant=standard",
    );
    // Wait for the shared selector to mount its value before using the rail
    // on a cold navigation. Its label can wrap the header on small devices.
    await page
      .getByLabel("Entry year")
      .getByText(/Autumn 2026/)
      .first()
      .waitFor();
    for (const { id } of item.variants) {
      const selector = 'button[data-variant="' + id + '"]';
      if (id !== "standard") await page.locator(selector).click();
      await page.locator(selector + "[aria-pressed=true]").waitFor();
      await checkChart(page, materialize(data, id), item.code + "/" + id);
    }
    await page
      .getByRole("button", { name: "Compare plans", exact: true })
      .click();
    await page
      .locator('button[data-variant="' + item.variants.at(-1).id + '"]')
      .click();
    await page.locator('button[data-variant="standard"]').click();
    await page
      .locator("[data-comparison-tray]")
      .getByRole("button", { name: "Compare", exact: true })
      .click();
    await page.locator("#plan-differences").waitFor();
    const current = materialize(data, item.variants.at(-1).id);
    const reference = materialize(data, "standard");
    assert.equal(
      await page.locator("#plan-differences tbody tr").count(),
      compareSchedules(current, reference).changes.length,
      item.code,
    );
  }
}

async function checkDetails({ page, t, shot, signed, width }) {
  const main = page.getByRole("main");
  const button = (name) => main.getByRole("button", { name, exact: true });
  const pick = (id) => main.locator('button[data-variant="' + id + '"]');
  const version = pick("transfer");
  const chart = main.locator('[data-chart="semester-load"]');
  const dialog = page.getByRole("dialog");
  const closePanel = async () => {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  await main
    .getByRole("heading", { name: t("Finance", "金融学"), exact: true })
    .waitFor();
  await main
    .getByRole("heading", { name: /Autumn 2026|2026 秋季/ })
    .first()
    .waitFor();
  assert.match(
    await version.getAttribute("aria-label"),
    /Summer managerial accounting|暑期外修管理会计/,
  );
  assert.equal(await version.getAttribute("aria-pressed"), "true");
  assert.equal(await main.locator("details,summary").count(), 0);
  assert.equal(await chart.getByRole("link").count(), 9);
  await checkChart(
    page,
    materialize(readPathway("FINANCE-BS"), "transfer"),
    "transfer hours and anchors",
  );
  await shot("detail");
  await button(t("All ", "全部 ") + published.length).click();
  assert.equal(
    await dialog.locator("button[aria-pressed]").count(),
    published.length,
  );
  await shot("options");
  await dialog.locator("button[aria-pressed=true]").click();
  await dialog.waitFor({ state: "hidden" });
  const compare = button(t("Compare plans", "对比方案"));
  await compare.click();
  const tray = main.locator("[data-comparison-tray]");
  const run = tray.getByRole("button", {
    name: t("Compare", "对比"),
    exact: true,
  });
  await run.waitFor();
  assert.ok(await run.isDisabled());
  assert.equal(
    await main.locator("[data-variant][aria-pressed=true]").count(),
    0,
  );
  assert.equal(new URL(page.url()).searchParams.has("compare"), false);
  await shot("empty-tray");
  await version.click();
  assert.ok(await run.isDisabled());
  await shot("one-selected");
  await tray.getByLabel(t("Remove plan A", "移除方案 A")).click();
  assert.equal(
    await main.locator("[data-variant][aria-pressed=true]").count(),
    0,
  );
  await version.click();
  await pick("standard").focus();
  await page.keyboard.press("ArrowRight");
  assert.ok(
    await pick("math").evaluate((node) => node === document.activeElement),
  );
  await page.keyboard.press("Enter");
  assert.ok(await run.isEnabled());
  await run.click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get("compare") === "math" &&
      url.searchParams.get("variant") === "transfer",
  );
  await main.locator("#plan-differences").getByText("MATH 1148").waitFor();
  await shot("compare");
  await button(t("Use this plan", "使用此方案")).click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get("variant") === "math" &&
      !url.searchParams.has("compare"),
  );
  await tray.waitFor({ state: "hidden" });
  await version.click();
  await page.waitForURL(
    (url) => url.searchParams.get("variant") === "transfer",
  );
  await main.getByRole("button", { name: /GE & degree|通识与学位/i }).click();
  await dialog.getByRole("tab", { name: t("Sources", "来源") }).click();
  assert.ok((await dialog.getByRole("link").count()) > 1);
  await shot("sources");
  await closePanel();
  await chart.locator('a[href="#term-1268"]').click();
  await page.waitForURL((url) => url.hash === "#term-1268");
  await shot("courses");
  await main
    .locator("#term-1268")
    .getByRole("button", { name: /^MATH 1131 BDP/ })
    .click();
  await dialog
    .getByRole("tab", { name: t("Classes & ratings", "开课与评教") })
    .click();
  await dialog.getByText(/SSLE/).first().waitFor();
  await shot("record");
  await dialog.getByRole("tab", { name: t("Transfer", "外校对应") }).click();
  await dialog.getByRole("link").first().waitFor();
  await closePanel();
  await main.locator('nav a[href="#year-2028"]').click();
  await page.waitForURL((url) => url.hash === "#year-2028");
  await main.locator('nav a[href="#overview"]').click();
  await page.waitForURL((url) => url.hash === "#overview");

  const online = button(t("This term, fully online only", "仅看当期纯线上"));
  const campus = main.getByRole("link", { name: /ACCT 1212/ });
  await campus.waitFor();
  await online.click();
  assert.equal(await campus.count(), 0);
  assert.equal(await main.getByRole("link", { name: /ACCT 1341/ }).count(), 0);
  assert.ok(
    await main.getByRole("link", { name: /Lakeland .*ACCT 1200/ }).isVisible(),
  );
  await shot("online");

  const alternatives = button(
    t("Alternatives for HISTORY 2003", "HISTORY 2003 的备选课"),
  );
  await alternatives.focus();
  await page.keyboard.press("Enter");
  const replacement = dialog.getByRole("button", { name: /CIVICLL 2120/ });
  await replacement.waitFor();
  await replacement.scrollIntoViewIfNeeded();
  await shot("alternatives");
  await replacement.click();
  await page.waitForURL(
    (url) => url.searchParams.get("swap") === "CIVICLL 2120",
  );
  await main
    .getByRole("button", { name: /CIVICLL 2120/ })
    .first()
    .waitFor();
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await alternatives.evaluate((el) => el === document.activeElement));
  await compare.click();
  await tray.getByLabel(t("Select plan A", "选择方案 A")).click();
  await page.locator('[role=option][data-choice-value="transfer"]').click();
  await tray.getByLabel(t("Select plan B", "选择方案 B")).click();
  await page.locator('[role=option][data-choice-value="standard"]').click();
  await main.locator("#term-1278").scrollIntoViewIfNeeded();
  const top = await tray.evaluate((node) => node.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < 160);
  await run.click();
  await page.waitForURL(
    (url) => url.searchParams.get("compare") === "standard",
  );
  await main.locator("#plan-differences").waitFor();
  assert.match(
    await main.locator("#plan-differences").innerText(),
    /CIVICLL 2120/,
  );
  await button(t("Exit comparison", "退出对比")).click();
  await page.waitForURL(
    (url) =>
      !url.searchParams.has("compare") &&
      url.searchParams.get("swap") === "CIVICLL 2120",
  );

  const pending = page.waitForEvent("download");
  await button(t("Download JSON", "下载 JSON")).click();
  const download = await pending;
  const payload = JSON.parse(readFileSync(await download.path(), "utf8"));
  assert.equal(payload.code, "FINANCE-BS");
  assert.equal(payload.referenceVariant.id, "transfer");
  assert.ok(
    payload.manualTransferReview.choices.some(
      (row) => row.course === "ACCT 1200",
    ),
  );
  const courses = payload.terms.flatMap((term) => term.items);
  assert.ok(courses.some((c) => c.code === "CIVICLL 2120"));
  assert.ok(!courses.some((c) => c.code === "HISTORY 2003"));

  const key = signed
    ? PLAN_STORAGE_KEY + ":account:review-user"
    : PLAN_STORAGE_KEY;
  const stored = async () => {
    const data = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      key,
    );
    return signed ? data?.plan : data;
  };
  const before = await stored();
  const save = button(t("Save as independent plan", "存为独立方案"));
  await save.click();
  const submit = dialog.getByRole("button", {
    name: t("Save plan", "保存方案"),
  });
  await dialog.getByRole("textbox").fill("My draft");
  if (width === 320) {
    // Fail only the first draft commit. An error must not acknowledge or
    // overwrite the existing plan, and another attempt must remain possible.
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          Storage.prototype.setItem = original;
          throw new DOMException("Storage full", "QuotaExceededError");
        }
        return original.call(this, name, value);
      };
    }, key);
    await submit.click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: /Could not save/ })
      .waitFor();
    assert.deepEqual(await stored(), before);
    await shot("storage-error");

    // Another tab clears its workspace while this retry waits for the sync
    // store. Interleave the clear immediately before the real lock request,
    // without sleeping or replacing the transaction or its success callback.
    assert.ok(before.semesters.length && before.schedule.calendars.length);
    await submit.evaluate((button, key) => {
      button.addEventListener(
        "click",
        () => {
          const get = IDBObjectStore.prototype.get;
          IDBObjectStore.prototype.get = function (...args) {
            if (
              this.name === "sync" &&
              this.transaction.mode === "readwrite" &&
              args[0] === "__saved_workspace_mutex__"
            ) {
              IDBObjectStore.prototype.get = get;
              localStorage.removeItem(key);
            }
            return get.apply(this, args);
          };
        },
        { capture: true, once: true },
      );
    }, key);
  }
  await submit.click();
  const saved = main.getByRole("link", {
    name: t("Open saved plan", "打开已存方案"),
  });
  await saved.waitFor();
  const after = await stored();
  if (width === 320) {
    assert.deepEqual(
      after.semesters,
      [],
      "Do not resurrect a concurrently cleared workspace",
    );
    assert.equal(after.schedule.calendars?.length ?? 0, 0);
  } else if (before) assert.deepEqual(after.semesters, before.semesters);
  assert.equal(after.scenarios.length, (before?.scenarios?.length ?? 0) + 1);
  const draft = after.scenarios.at(-1);
  assert.equal(
    new URL(await saved.getAttribute("href"), origin).searchParams.get("plan"),
    draft.id,
  );
  assert.equal(draft.title, "My draft");
  const rows = draft.plan.semesters.flatMap((term) => term.courses);
  assert.ok(rows.every((c) => c.status === "planned" && c.credits === null));
  assert.ok(rows.some((c) => c.subject === "CIVICLL" && c.number === "2120"));
  assert.ok(
    rows.some(
      (c) => c.kind === "placeholder" && c.title.includes("ACCTMIS 2300"),
    ),
  );
  assert.ok(!rows.some((c) => c.subject === "ACCTMIS" && c.number === "2300"));
  await shot("saved");
  const originalURL = page.url();
  await button(t("Compare with my plan", "与我的规划对比")).click();
  await dialog.getByLabel(t("Personal plan", "选择个人规划")).click();
  await page
    .locator('[role=option][data-choice-value="' + draft.id + '"]')
    .click();
  await dialog
    .getByText(/CIVICLL 2120/)
    .first()
    .waitFor();
  assert.equal(page.url(), originalURL);
  await shot("my-plan");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await button(t("Course key", "课程图例"))
    .or(button(t("Key", "图例")))
    .first()
    .click();
  await dialog.getByText("GE · F2", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await main.getByLabel(t("Entry year", "入学年份")).click();
  await page
    .locator('[role=option][data-choice-value="' + "2027" + '"]')
    .click();
  await main.getByLabel(t("Planning campus", "规划校区")).click();
  await page
    .locator('[role=option][data-choice-value="' + "MNS" + '"]')
    .click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get("entry") === "2027" &&
      url.searchParams.get("campus") === "MNS",
  );
  await main.locator("#term-1268").waitFor({ state: "detached" });
  await main.locator("#term-1278").waitFor();
  assert.equal(await main.locator("#term-1268").count(), 0);
  await main
    .getByText(/Check if a campus change is needed|确认是否需转校区/)
    .waitFor();
  await main.getByText(/Course list pending|新课表待公布/i).waitFor();
  await shot("project");
  await save.click();
  await submit.click();
  await saved.waitFor();
  const shifted = (await stored()).scenarios.at(-1).plan;
  assert.ok(
    shifted.semesters.some((s) => s.term?.replaceAll(" ", "") === "Autumn2027"),
  );
  assert.ok(JSON.stringify(shifted.schedule).includes("MNS"));
  await main
    .getByRole("link", { name: t("All pathways", "全部专业课单") })
    .click();
}

try {
  for (const [width, locale] of [
    [320, "en"],
    [1280, "en"],
    [1280, "zh"],
    [390, "zh"],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const phone = width < 640;
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const signed = locale === "zh" && !phone;
    await isolate(
      context,
      origin,
      signed ? "account" : "guest",
      locale,
      new Set(),
    );
    await context.route(origin + "/api/pathways*", (r) => r.continue());
    await context.route(origin + "/api/pathways/**", (r) => r.continue());
    let offline = false;
    const errors = [];
    await context.route(origin + "/api/lists*", async (route) => {
      const request = route.request();
      const params = new URL(request.url()).searchParams;
      if (
        request.method() !== "GET" ||
        (!signed && params.get("scope") !== "public")
      )
        errors.push("Unexpected list request " + request.method());
      if (offline)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      await route.fulfill({
        json: { lists: params.get("q") ? [] : [list], more: false },
      });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${locale} ${width}px overflow in ${name}`,
      );
      if (output)
        await page.screenshot({
          path: `${output}/${locale}-${width}-${name}.png`,
          animations: "disabled",
        });
    };
    const main = page.getByRole("main");
    const shelf = main.getByRole("region", {
      name: t("Major pathways", "专业课单"),
    });
    const communityList = main.getByRole("link", { name: /Student picks/ });
    const links = shelf.getByRole("link");
    const finance = shelf.locator('a[href^="/lists/pathways/FINANCE-BS?"]');
    const search = shelf.getByRole("searchbox");
    const major = shelf.getByRole("combobox", { name: t("Major", "专业") });
    const theme = shelf.getByRole("combobox", {
      name: t("Scenario", "选课情景"),
    });

    await page.goto(origin + "/lists");
    await communityList.waitFor();
    await links.first().waitFor();
    const initial = await links.count();
    assert.ok(initial > 0 && initial < 30, "Show a compact major preview");
    const bounds = await communityList.boundingBox();
    assert.ok(
      bounds.y + bounds.width / 2 < page.viewportSize().height,
      "The first community cover should be at least half visible",
    );
    await shot("discover");
    const expand = shelf.getByRole("button", { name: /30/ });
    if (phone) await expand.tap();
    else {
      await expand.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      assert.ok(await search.evaluate((el) => el === document.activeElement));
    }
    await search.waitFor();
    assert.equal(await links.count(), 30);
    const collapse = shelf.getByRole("button", {
      name: t("Show fewer", "收起"),
    });
    assert.ok(
      (await finance.innerText()).includes(`+ ${published.length - 1} `),
    );
    assert.equal(
      new Set(
        await links.evaluateAll((links) => links.map((link) => link.pathname)),
      ).size,
      30,
    );
    await shot("all");
    for (const q of [
      "金融",
      "Finance",
      "MATH1131",
      "数学 １１３１",
      "ACCTMIS 2300",
    ]) {
      await search.fill(q);
      await finance.waitFor();
      assert.ok((await links.count()) < 30, q);
    }
    await search.fill("MATH 1131.01");
    assert.equal(await finance.count(), 0, "Do not conflate decimal suffixes");
    for (const course of ["MATH 1148", "数学1148", "1148"]) {
      await search.fill(course);
      assert.equal(
        new URL(await finance.getAttribute("href"), origin).searchParams.get(
          "variant",
        ),
        "math",
        "Open the version that actually includes the requested course",
      );
    }
    await search.fill("CIVICLL 2120");
    assert.match(
      await finance.innerText(),
      /Alternative.*HISTORY 2003|HISTORY 2003 的备选/,
    );
    assert.equal(
      new URL(await finance.getAttribute("href"), origin).searchParams.has(
        "swap",
      ),
      false,
    );
    await search.fill("CSE");
    assert.match(await links.first().getAttribute("href"), /\/CSENG-BS\?/);
    await search.fill("MATH 99999");
    await shelf
      .getByRole("status")
      .getByText(/No matching|没有匹配/)
      .waitFor();
    assert.equal(await links.count(), 0);
    assert.ok(await communityList.isVisible());
    await shot("empty");
    const clear = shelf.getByRole("button", {
      name: t("Clear filters", "清空筛选"),
    });
    await clear.focus();
    await page.keyboard.press("Enter");
    assert.equal(await links.count(), 30);
    assert.ok(
      await search.evaluate((el) => el === document.activeElement),
      "Keep keyboard focus in the filter region after clearing",
    );

    if (phone) {
      await page.setViewportSize({ width: 740, height: 320 });
      await major.click();
      await page
        .getByRole("option", {
          name: /Computer Science .* Engineering|计算机科学与工程/,
        })
        .click();
      await shot("landscape");
      await page.setViewportSize({ width, height: 850 });
      assert.ok((await links.count()) > 0);
      assert.ok(
        await links.evaluateAll((items) =>
          items.every((link) => link.pathname === "/lists/pathways/CSENG-BS"),
        ),
      );
      await shot("long-major");
      await clear.click();
      await collapse.click();
      assert.equal(await links.count(), initial);
      await expand.tap();
    }

    await major.click();
    await page.getByRole("option", { name: /Nursing|护理学/ }).click();
    await theme.focus();
    await page.keyboard.press("Enter");
    const transfer = page.getByRole("option", {
      name: /Summer transfer|暑期外修/,
    });
    await transfer.waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await theme.evaluate((el) => el === document.activeElement));
    await theme.click();
    await transfer.click();
    assert.equal(
      await links.count(),
      0,
      "Never substitute the standard plan for an unavailable scenario",
    );
    await clear.click();
    await major.click();
    await page.getByRole("option", { name: /Finance|金融/ }).click();
    assert.equal(
      await finance.count(),
      published.length,
      "Open any version from the selected major",
    );
    assert.match(
      await finance.and(page.locator('[href*="variant=writing"]')).innerText(),
      /Writing support|英语与写作/,
      "Show which preparation a version addresses",
    );
    await theme.click();
    await transfer.click();
    const host = shelf.getByRole("combobox", {
      name: t("Host sections", "外校班次"),
    });
    await host.click();
    await page.getByRole("option", { name: /^CSU / }).click();
    assert.equal(await finance.count(), 3);
    assert.equal(
      await finance.and(page.locator('[href*="variant=statistics"]')).count(),
      0,
    );
    await host.click();
    await page
      .getByRole("option", { name: t("All section records", "全部班次记录") })
      .click();
    await search.fill("MATH 1148");
    assert.equal(
      await finance.count(),
      0,
      "Do not show a summer plan without the requested math course",
    );
    await search.fill("math1131");
    assert.deepEqual(
      await finance.evaluateAll((links) =>
        links
          .map((link) => new URL(link.href).searchParams.get("variant"))
          .sort(),
      ),
      transfers.map((v) => v.id).sort(),
      "A shared scenario may contain several distinct choices",
    );
    const accounting = finance.and(page.locator('[href*="variant=transfer"]'));
    const target = new URL(await accounting.getAttribute("href"), origin);
    assert.equal(target.searchParams.get("variant"), "transfer");
    assert.equal(target.searchParams.get("major"), "FINANCE-BS");
    assert.equal(target.searchParams.get("theme"), "transfer");
    assert.equal(target.searchParams.get("q"), "math1131");
    await shot("transfer");

    offline = true;
    await page.reload();
    await main
      .getByRole("alert")
      .getByRole("button", { name: t("Retry", "重试") })
      .waitFor();
    assert.equal(await search.inputValue(), "math1131");
    assert.equal(await links.count(), transfers.length);
    assert.equal(
      new URL(await accounting.getAttribute("href"), origin).href,
      target.href,
    );
    await shot("community-error");
    offline = false;
    await main
      .getByRole("alert")
      .getByRole("button", { name: t("Retry", "重试") })
      .click();
    await communityList.waitFor();
    await accounting.focus();
    await page.keyboard.press("Enter");
    await checkDetails({ page, t, shot, signed, width });
    await accounting.waitFor();
    assert.equal(await search.inputValue(), "math1131");
    assert.equal(
      new URL(await accounting.getAttribute("href"), origin).href,
      target.href,
    );
    await shot("returned");
    const communitySearch = main.getByRole("searchbox", {
      name: t("Search lists", "搜索课单"),
      exact: true,
    });
    await communitySearch.fill("no student picks");
    await communitySearch.press("Enter");
    await main
      .getByRole("heading", { name: t("No matches", "没有匹配的课单") })
      .waitFor();
    assert.equal(await links.count(), transfers.length);
    await page.goto(origin + "/lists?scope=mine&pathways=all");
    if (signed) await communityList.waitFor();
    else
      await main
        .getByRole("link", { name: t("My account", "我的账号") })
        .waitFor();
    assert.equal(await shelf.count(), 0);
    if (width === 390 || (width === 1280 && locale === "en"))
      await checkSubstitutions(page, t, shot);
    if (width === 320 && process.env.LIST_ALL_PATHWAYS === "1")
      await checkAllPathways(page);
    assert.deepEqual(errors, []);
    await context.close();
    console.log("Major pathways passed", locale, width);
  }
} finally {
  await browser.close();
}
