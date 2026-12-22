// Isolated public and personal views of the same synthetic BDP outline.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { fixture, record, rule } from "./reference-fixtures.mjs";

const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3102");
const output = process.env.PLANNING_TEST_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const options = ["ENGLISH 1110.01", "ENGLISH 1110.02", "ENGLISH 1110.03"];
const titles = [
  "Foundation",
  "Languages",
  "Written communication",
  "Core requirements",
  "ENGLISH 1110 Writing & Information Literacy",
  "ENGLISH 1110 First Year Composition",
];
const { tree } = fixture(
  titles
    .slice(0, -1)
    .reduceRight((child, title) => ({ title, children: [child] }), {
      title: titles.at(-1),
      options,
      unresolved: ["ENGLISH 1110.01H"],
      rules: [
        rule("xfromcourseset", 1, "courses", {
          comparison: "exactly",
          wording:
            "Select exactly one course from this list. " + options.join(", "),
        }),
      ],
    }),
);
tree.nodes[2].title += " " + "LongCatalogTitle".repeat(5);
tree.program.fullName = tree.program.title;
tree.program.category = "Major";
tree.program.categoryZh = "主修";
tree.program.college = "Testing College";
tree.program.url = base;
tree.program.examples = 0;
tree.examples.push({
  path: tree.nodes.at(-1).path,
  code: "TEST 1234",
  title: "Example requires confirmation",
});

async function checkOutline(page, outline, label) {
  const rows = outline.locator("button[data-rule-id][aria-expanded]");
  assert.equal(await rows.count(), titles.length);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 940 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo({ top: 0, behavior: "instant" });
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    });
    await page.mouse.move(0, 0);
    const layout = await rows.evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        const panel = document.getElementById(
          button.getAttribute("aria-controls"),
        );
        return {
          open:
            !!panel &&
            !panel.hidden &&
            button.getAttribute("aria-expanded") === "true",
          left: box.left,
          width: box.width,
          tone: getComputedStyle(button).backgroundColor,
        };
      }),
    );
    if (output)
      await page.screenshot({
        fullPage: true,
        clip: await outline.boundingBox(),
        path: output + "/" + label + "-" + width + ".png",
      });
    assert.equal(
      new Set(layout.map((row) => row.tone)).size,
      titles.length,
      "each level has its own tone",
    );
    assert.ok(
      layout.every(
        (row, i) => row.open && (!i || row.left > layout[i - 1].left),
      ),
      "nested disclosures are connected and indented",
    );
    assert.ok(
      layout.at(-1).width >= layout[0].width * 0.7,
      "deep rows retain reading width at " +
        width +
        "px: " +
        JSON.stringify(layout),
    );
    assert.ok(
      await outline.evaluate(
        (root) =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...root.querySelectorAll("button, summary, li")].every(
            (element) =>
              element.scrollWidth <= element.clientWidth + 1 &&
              element.getBoundingClientRect().right <=
                root.getBoundingClientRect().right + 1,
          ),
      ),
      "content fits the outline at " + width,
    );
  }
  assert.match(await rows.last().innerText(), /First Year Composition/);
  assert.doesNotMatch(await rows.last().innerText(), /ENGLISH 1110/);
  await rows.first().focus();
  await page.keyboard.press("ArrowRight");
  assert.ok(
    await rows.nth(1).evaluate((node) => node === document.activeElement),
  );
  await page.keyboard.press("ArrowLeft");
  assert.equal(await rows.count(), 2);
  await page.keyboard.press("ArrowLeft");
  assert.ok(
    await rows.first().evaluate((node) => node === document.activeElement),
  );
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  assert.equal(await rows.count(), titles.length);
}

async function checkAction(button) {
  const contrast = await button.evaluate((el) => {
    const computed = getComputedStyle(el);
    const context = document.createElement("canvas").getContext("2d");
    const luminance = (color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data]
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const a = luminance(computed.color);
    const b = luminance(computed.backgroundColor);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  assert.ok(
    contrast >= 4.5,
    "keep the action label readable even when blocked: " + contrast,
  );
}

try {
  for (const locale of ["en", "zh"]) {
    const t = (en, zh) => (locale === "en" ? en : zh);
    const ctx = await browser.newContext({
      reducedMotion: "reduce",
      hasTouch: true,
      serviceWorkers: "block",
    });
    await ctx.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    await ctx.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== base ||
        !["GET", "HEAD"].includes(route.request().method())
      )
        return route.abort();
      if (url.pathname === "/api/planning/reference") {
        const view = url.searchParams.get("view");
        if (view === "index")
          return route.fulfill({
            json: {
              edition: tree.edition,
              programs: [tree.program],
              asOf: "2026-12-12",
            },
          });
        if (view === "tree") return route.fulfill({ json: tree });
      }
      if (url.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/_vercel/")
      )
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(13000);
    await page.goto(base + "/planning?tool=requirements", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    const library = page.getByRole("region", {
      name: t("Program requirements", "专业与项目要求"),
    });
    await library.locator("#ref-program-44").click();
    await library
      .getByRole("button", {
        name: t("Expand groups", "展开分组"),
        exact: true,
      })
      .click();
    const outline = library.getByRole("list", {
      name: t("Program rules", "项目规则目录"),
      exact: true,
    });
    await checkOutline(page, outline, "reference-" + locale);
    assert.equal(
      await outline.locator("[data-status]").count(),
      0,
      "public rules are not personal progress",
    );
    assert.match(await outline.innerText(), /Exactly 1 course|恰好 1 门课/);
    const search = library.getByRole("searchbox", {
      name: t("Search rules and courses", "搜索规则与课程"),
    });
    await library
      .getByRole("button", { name: t("Collapse groups", "收起分组") })
      .click();
    const heading = outline.getByRole("button", { name: /^Languages/ });
    assert.equal(await heading.getAttribute("aria-expanded"), "false");
    await search.fill("ENGLISH 1110.02");
    for (const name of options)
      await outline.getByText(name, { exact: true }).waitFor();
    assert.match(await outline.innerText(), /ENGLISH 1110\.01H/);
    assert.match(await outline.innerText(), /Example requires confirmation/);
    assert.doesNotMatch(
      await outline.innerText(),
      /Select exactly one/,
      "a course search should not duplicate its options in the original wording",
    );
    await outline.locator("summary").last().click();
    await outline.getByText(titles.at(-1), { exact: true }).waitFor();
    await heading.click();
    assert.equal(await heading.getAttribute("aria-expanded"), "false");
    await search.fill("exactly one course");
    await outline
      .getByText(/Select exactly one course from this list/)
      .waitFor();
    await search.clear();
    assert.equal(await heading.getAttribute("aria-expanded"), "false");
    await library
      .getByRole("button", {
        name: t("Add requirements", "加入本方案"),
        exact: true,
      })
      .click();
    const personal = page.getByRole("list", {
      name: t("Degree requirement outline", "学位要求目录"),
    });
    await personal.waitFor();
    await page.setViewportSize({ width: 1440, height: 960 });
    const legend = page.getByRole("group", {
      name: t("Leaf requirement counts and filters", "按末级要求状态筛选"),
    });
    const legendMark = legend.locator('[data-status="remaining"]').first();
    const rowMark = personal
      .locator("button[aria-expanded] > [data-status]")
      .last();
    const border = (el) => getComputedStyle(el).borderTopColor;
    assert.equal(
      await legendMark.evaluate(border),
      await rowMark.evaluate(border),
      "the legend and row share the same status color",
    );
    await checkOutline(page, personal, "progress-" + locale);
    assert.doesNotMatch(await personal.innerText(), /推算|\bEst\./);
    for (const name of options)
      await personal.getByRole("button", { name, exact: true }).waitFor();
    await personal.locator("summary").last().click();
    await personal.getByText(titles.at(-1), { exact: true }).waitFor();
    const seeded = structuredClone(tree);
    seeded.nodes
      .at(-2)
      .rules.push(rule("mingrade", null, "grade", { grade: "C" }));
    const imported = parsePlanLines(
      [
        "AUDIT REPORT",
        "Program: TEST-BS",
        "Applied Version: AU2022",
        titles.at(-2) + " (Courses: (1 taken))",
        "-- " +
          titles.at(-1) +
          " (through ENGLISH 1110.01 First-Year Composition 3 hours TRANSFERRED Autumn '26 KA)",
      ].map((text) => ({ text, page: 2 })),
      "standard-audit",
    ).plan;
    imported.documents[0].auditMode = "official";
    async function openPlan(plan) {
      const snapshot = projectReference(plan, seeded);
      await page.evaluate(
        ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
        [PLAN_STORAGE_KEY, snapshot],
      );
      await page.goto(base + "/planning?tool=requirements", {
        waitUntil: "domcontentloaded",
      });
      await page
        .getByRole("button", {
          name: t("Check progress", "查看进度"),
          exact: true,
        })
        .click();
      const source = {
        name: t("Program references", "项目参考"),
        exact: true,
      };
      await page.getByRole("button", source).click();
      // Both the official report and the reference contain ENGLISH 1110.01.
      // Wait for the selected source and its rule before reading the status.
      await page.getByRole("button", { ...source, pressed: true }).waitFor();
      const leaf = snapshot.requirements.find(
        (rule) => rule.referenceRule?.path === seeded.nodes.at(-1).path,
      );
      assert.ok(leaf);
      const node = personal.locator(`li[data-tree-node="${leaf.id}"]`);
      await node
        .getByRole("button", { name: options[0], exact: true })
        .waitFor();
      return { node, snapshot };
    }
    const { node, snapshot } = await openPlan(imported);
    assert.match(await node.innerText(), /BDP Completed|BDP 已完成/);
    assert.match(await node.innerText(), /Transfer credit|转学学分/);
    assert.doesNotMatch(await node.innerText(), /1110\.02|1110\.03/);
    assert.equal(
      await node.getByRole("button", { name: /^Add |^加入 / }).count(),
      0,
    );
    await checkOutline(page, personal, "confirmed-" + locale);
    const header = node.locator("button[data-rule-id]");
    await header.tap();
    assert.match(await header.innerText(), /ENGLISH 1110\.01/);
    assert.match(await header.innerText(), /Transfer credit|转学学分/);
    await header.tap();
    await node.locator("summary").click();
    assert.match(await node.innerText(), /AU2022/);
    assert.match(await node.innerText(), /Report page 2|报告第 2 页/);
    await node.locator("summary").click();
    const more = node.getByRole("button", { name: /other options|其他候选/ });
    await more.focus();
    await page.keyboard.press("Enter");
    assert.ok(await more.evaluate((el) => el === document.activeElement));
    await node.getByRole("button", { name: options[1], exact: true }).waitFor();
    assert.equal(
      await node.getByRole("button", { name: /^Add |^加入 / }).count(),
      0,
    );
    await node.getByRole("button", { name: options[1], exact: true }).click();
    const dialog = page.getByRole("dialog", {
      name: t("Course details", "课程详情"),
    });
    const add = dialog.getByRole("button", {
      name: t("Add to selected semester", "加入所选学期"),
    });
    assert.ok(
      await add.isDisabled(),
      "the inspector must respect the same private report on a different option",
    );
    assert.match(await dialog.innerText(), /BDP/);
    await checkAction(add);
    if (output)
      await dialog.screenshot({
        path: output + "/inspector-" + locale + "-320.png",
      });
    const back = dialog.getByRole("button", {
      name: t("Back to choices", "返回选课"),
    });
    await back.focus();
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "hidden" });
    await more.click();
    const lookup = page.getByRole("searchbox", {
      name: t("Find a requirement or course", "查找要求或课程"),
    });
    await lookup.fill(options[2]);
    await node.getByRole("button", { name: options[2], exact: true }).waitFor();
    await lookup.fill("1110");
    await more.waitFor();
    await lookup.clear();
    assert.deepEqual(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      ),
      JSON.parse(JSON.stringify(snapshot)),
    );

    const other = structuredClone(imported);
    other.programs[0].appliedVersion = "AU2023";
    const pending = await openPlan(other);
    assert.match(await pending.node.innerText(), /Record found|有记录/);
    assert.match(await pending.node.innerText(), /Needs review|待核对/);
    assert.doesNotMatch(
      await pending.node.innerText(),
      /BDP Completed|BDP 已完成|1110\.02/,
    );
    await checkOutline(page, personal, "unlinked-" + locale);
    await more.click();
    await pending.node
      .getByRole("button", { name: options[1], exact: true })
      .click();
    assert.ok(
      await add.isEnabled(),
      "a different version must not prohibit choosing a different course",
    );
    await checkAction(add);
    await back.click();
    await dialog.waitFor({ state: "hidden" });
    await pending.node
      .getByRole("button", { name: t("Review reports", "查看报告") })
      .click();
    await personal.waitFor({ state: "hidden" });
    for (const status of ["planned", "in-progress"]) {
      const example = fixture({});
      record(example, options[0], status, "Spring2027", 3, {
        userStatus: "registered",
      });
      const current = await openPlan(example.plan);
      assert.match(
        await current.node.innerText(),
        status === "planned" ? /Registered|已注册/ : /In progress|正在修读/,
      );
      assert.equal(
        await current.node
          .getByRole("button", { name: /^Assign to requirement|^关联此要求/ })
          .count(),
        status === "planned" ? 1 : 0,
      );
      assert.equal(
        await current.node
          .getByRole("button", { name: /^Add |^加入 / })
          .count(),
        0,
      );
      if (output)
        await current.node.screenshot({
          path: output + "/" + status + "-" + locale + "-320.png",
        });
    }
    const disagreement = structuredClone(imported);
    record({ plan: disagreement }, options[0], "completed", "Spring2027", 4);
    const { node: conflicted } = await openPlan(disagreement);
    assert.match(await conflicted.innerText(), /Needs review|待核对/);
    assert.doesNotMatch(
      await conflicted.innerText(),
      /BDP Completed|BDP 已完成/,
    );
    await conflicted.locator("summary").tap();
    assert.match(
      await conflicted.innerText(),
      /course records disagree|课程记录不一致/i,
    );
    assert.deepEqual(errors, []);
    await ctx.close();
  }
} finally {
  await browser.close();
}
