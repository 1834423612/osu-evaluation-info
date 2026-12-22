import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const dir = process.env.PLANNING_SAMPLE_OUTPUT ?? ".cache/sample-plans";
await mkdir(dir, { recursive: true });
const edition = "20261212-r02";
const programs = [101, 202, 918].map((id) => ({
  id,
  code: "TEST-" + id,
  title:
    id === 101
      ? "Visual Arts"
      : id === 918
        ? "Information Systems"
        : "Art Education",
  degree: "BA",
  college: "Arts and Sciences",
  hold: false,
  versions: [{ id: 408, label: "Autumn 2024" }],
}));
const candidate = {
  id: "a".repeat(24),
  title: "Visual Arts and Design",
  type: "four_year_example",
  year: "2025–26",
  publication: "published_example",
  review: "layout_extracted",
  campus: "Columbus",
  programIds: [101, 202],
  usage: ["verify_before_advice"],
  candidate: true,
  semesters: 8,
  periods: 8,
  checkedAt: "2026-12-10",
  verifiedVersion: null,
  url: "https://osu.edu/",
};
const history = {
  ...candidate,
  id: "b".repeat(24),
  title: "Historical Handbook",
  publication: "historical_example",
  usage: ["history_or_index_only"],
  candidate: false,
};
const proposal = {
  ...candidate,
  id: "c".repeat(24),
  title: "Proposed Curriculum",
  publication: "proposal_example",
  usage: ["proposal_review"],
  candidate: false,
  programIds: [],
};
const quarters = {
  ...history,
  id: "d".repeat(24),
  programIds: [918],
  type: "four_year_quarters",
  title: "Information Systems",
  version: "2011 conversion file · preceding quarter curriculum",
  year: null,
  semesters: 0,
  periods: 1,
  publication: "archived_quarter_example",
  usage: ["exclude_quarter"],
};
const samples = [
  history,
  proposal,
  quarters,
  candidate,
  { ...candidate, id: "e".repeat(24), geSystem: "GEL", title: "Dietetics" },
  ...Array.from({ length: 24 }, (_, i) => ({
    ...history,
    id: (100 + i).toString(16).padStart(24, "0"),
    title: "Archive " + i,
  })),
];
const quarterPeriods = [
  {
    year: 1,
    season: "Autumn",
    label: "Year 1 · Autumn quarter",
    order: 1,
    items: [
      {
        order: 1,
        label: "CSE 670",
        courses: [],
        numbers: [
          {
            printed: "CSE 670",
            matches: [
              {
                semester: "CSE 3241",
                catalog: "CSE 3241",
                page: 102,
                conditional: false,
              },
              {
                semester: "CSE 5241",
                catalog: null,
                page: 103,
                conditional: true,
              },
            ],
          },
        ],
      },
      {
        order: 2,
        label: "BUSMGT 330",
        courses: [],
        numbers: [
          {
            printed: "BUSMGT 330",
            matches: [
              {
                semester: "BUSMGT 2320",
                catalog: "BUSOBA 2320",
                page: 64,
                conditional: false,
              },
            ],
          },
        ],
      },
    ],
  },
];
const periods = Array.from({ length: 8 }, (_, i) => {
  const year = Math.ceil((i + 1) / 2),
    season = i % 2 ? "Spring" : "Autumn";
  const ref = {
    printed: "MATH 1151",
    code: "MATH 1151",
    status: "as_printed_number_only",
    relation: "example_placement",
    versionId: null,
    route: null,
  };
  return {
    year,
    season,
    label: "Year " + year + ": " + season,
    order: i,
    items: i
      ? [{ order: 1, label: "General Education elective", courses: [] }]
      : [
          {
            order: 1,
            label: "MATH 1151 — Calculus I",
            courses: [ref],
            locator: "Page 2, row 1",
          },
          {
            order: 2,
            label: "Writing seminar or approved equivalent",
            courses: [
              {
                ...ref,
                printed: "ENGLISH 1110",
                code: "ENGLISH 1110",
                relation: "contextual_mention",
              },
            ],
          },
          {
            order: 3,
            label: "ARTEDUC 4189 field placement",
            courses: [
              {
                ...ref,
                printed: "ARTEDUC 4189",
                code: "ARTEDUC 4189.02",
                status: "confirmed",
                route: "licensure",
                versionId: 30808,
              },
            ],
          },
          {
            order: 4,
            label: "Pending course number",
            courses: [
              {
                ...ref,
                printed: "ART 1234",
                code: "ART 1234",
                status: "unresolved_abbreviation",
              },
            ],
          },
        ],
  };
});
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [1440, "en"],
    [1280, "zh"],
    [390, "zh"],
    [320, "en"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 960 },
      reducedMotion: "reduce",
    });
    await context.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    const errors = [],
      read = [],
      calls = [];
    let offline = false,
      sampleOffline = false;
    await context.route("**/*", (route) => {
      const r = route.request(),
        u = new URL(r.url());
      if (
        u.origin !== base ||
        r.method() !== "GET" ||
        u.pathname.startsWith("/_vercel")
      )
        return route.abort();
      if (u.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (u.pathname === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            accountId: null,
            development: false,
            expiresAt: null,
          },
        });
      if (u.pathname === "/api/planning/reference") {
        const view = u.searchParams.get("view");
        calls.push(view);
        if (offline) return route.fulfill({ status: 503, json: {} });
        if (view === "index")
          return route.fulfill({ json: { edition, programs } });
        if (view === "examples")
          return route.fulfill({ json: { edition, samples } });
        if (view === "sample") {
          if (sampleOffline) {
            return route.fulfill({ status: 503, json: {} });
          }
          const sample = samples.find(
              (s) => s.id === u.searchParams.get("example"),
            ),
            programId = u.searchParams.has("program")
              ? Number(u.searchParams.get("program"))
              : null;
          read.push([sample.id, programId]);
          return route.fulfill({
            json: {
              sample,
              edition,
              programId,
              periods: sample === quarters ? quarterPeriods : periods,
            },
          });
        }
      }
      if (
        u.pathname === "/api/planning/curricula" &&
        u.searchParams.get("gallery") === "1"
      ) {
        calls.push("legacy");
        return route.fulfill({
          json: {
            samples: [
              {
                id: "archive",
                program: "Legacy BFA",
                college: "Arts",
                source: { url: "https://osu.edu/", fetchedAt: "2020-06-01" },
                semesters: [
                  {
                    label: "Autumn",
                    entries: [
                      { evidence: "MATH 1151", credits: { min: 99, max: 99 } },
                    ],
                  },
                ],
              },
            ],
          },
        });
      }
      if (u.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const p = await context.newPage();
    p.setDefaultTimeout(8500);
    p.on("pageerror", (e) => errors.push(e.message));
    const t = (en, zh) => (locale === "en" ? en : zh);
    const gallery = p.locator('[data-analytics-area="planning_examples"]');
    const button = (name) => gallery.getByRole("button", { name });
    const rows = gallery.locator("button[id^=sample-]");
    const show = async () => {
      await p.goto(base + "/planning");
      await p
        .getByRole("button", {
          name: t("Four-year examples", "四年示例"),
          exact: true,
        })
        .click();
      await rows.first().waitFor();
    };
    const check = async (name) => {
      await gallery.scrollIntoViewIfNeeded();
      await p.evaluate(() =>
        window.scrollTo({
          top:
            document
              .querySelector('[data-analytics-area="planning_examples"]')
              .getBoundingClientRect().top +
            scrollY -
            170,
          behavior: "instant",
        }),
      );
      await p.waitForTimeout(200);
      await p.screenshot({ path: dir + "/" + name + "-" + width + ".png" });
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
    };
    await show();
    assert.equal(await rows.count(), 1);
    assert.match(await rows.first().innerText(), /Visual Arts and Design/);
    await check("gallery");
    const back = () => button(t("All examples", "所有示例")).click();
    const add = button(/Add to plan|添加到规划/);
    await gallery.getByRole("searchbox").fill("test-918");
    assert.equal(await rows.count(), 0);
    assert.equal(
      await button(t("View program requirements", "查看专业要求")).count(),
      1,
    );
    await gallery.getByRole("searchbox").clear();
    await gallery
      .getByRole("combobox", { name: t("Program", "专业"), exact: true })
      .click();
    await p.locator('[data-choice-value="918"]').click();
    assert.equal(await rows.count(), 0);
    await button(t("View program requirements", "查看专业要求")).waitFor();
    await check("program");
    await button(/read-only source|只读资料/).click();
    assert.equal(await rows.count(), 1);
    assert.match(await rows.first().innerText(), /quarter|季度制/i);
    assert.match(await rows.first().innerText(), /2011/);
    await p.waitForFunction(() =>
      document.activeElement?.id.startsWith("sample-"),
    );
    sampleOffline = true;
    await p.keyboard.press("Enter");
    const retry = button(t("Retry", "重试"));
    await retry.waitFor();
    sampleOffline = false;
    await retry.click();
    await gallery.getByText("BUSOBA 2320", { exact: true }).waitFor();
    assert.match(await gallery.innerText(), /CSE 3241/);
    assert.match(await gallery.innerText(), /CSE 5241/);
    assert.match(await gallery.innerText(), /Multiple|多条|多个/);
    assert.match(await gallery.innerText(), /conditions|条件/i);
    assert.equal(
      await gallery.locator('a[href$="q2s_guide.pdf#page=102"]').count(),
      1,
    );
    assert.equal(await add.count(), 0);
    await check("quarters");
    await back();
    assert.equal(
      await rows.first().evaluate((el) => el === document.activeElement),
      true,
    );
    await button(t("Reset filters", "重置筛选")).click();
    assert.equal(await rows.count(), 1);
    await gallery
      .getByRole("combobox", { name: t("Schedule type", "示例类型") })
      .click();
    await p.locator('[data-choice-value="review"]').click();
    assert.equal(await rows.count(), 24);
    await button(t("Show more examples", "显示更多示例")).click();
    assert.equal(await rows.count(), 28);
    const legacy = button(/Dietetics/);
    assert.match(await legacy.innerText(), /Legacy GE|旧通识/);
    await legacy.click();
    await gallery
      .getByText("MATH 1151 — Calculus I", { exact: true })
      .waitFor();
    assert.equal(await add.count(), 0);
    await back();
    for (const sample of [history, proposal]) {
      await button(new RegExp(sample.title)).click();
      await gallery
        .getByText("MATH 1151 — Calculus I", { exact: true })
        .waitFor();
      assert.equal(await add.count(), 0);
      await back();
    }
    assert.deepEqual(read.at(-1), [proposal.id, null]);
    await button(t("Reset filters", "重置筛选")).click();
    await gallery.getByRole("searchbox").fill("Visual Arts and Design");
    await rows.first().click();
    await add.waitFor();
    assert.equal(await add.count(), 1);
    assert.equal((await add.innerText()).trim(), "MATH 1151");
    assert.equal(
      await gallery.getByText("Page 2, row 1", { exact: true }).isVisible(),
      true,
    );
    const sourceLabel = t("Source status and version", "来源状态与版本");
    const source = button(sourceLabel);
    await source.press("Enter");
    const sheet = p.getByRole("dialog", { name: sourceLabel });
    await sheet.getByText(t("Edition", "数据版本"), { exact: true }).waitFor();
    await p.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    assert.ok(await source.evaluate((el) => el === document.activeElement));
    await check("periods");
    await add.evaluate((element) =>
      element.scrollIntoView({ block: "center" }),
    );
    await p.screenshot({ path: dir + "/period-rows-" + width + ".png" });
    await gallery
      .getByRole("combobox", { name: t("Linked program", "关联专业") })
      .click();
    await p.locator('[data-choice-value="202"]').click();
    await add.waitFor();
    assert.deepEqual(read.at(-1), [candidate.id, 202]);
    assert(!calls.includes("legacy"));
    await gallery
      .getByRole("combobox", { name: t("Target campus", "目标校区") })
      .click();
    await p.locator('[data-choice-value="MNS"]').click();
    assert.match(await add.getAttribute("aria-label"), /MNS/);
    await add.click();
    await p.waitForFunction(
      (key) => Boolean(localStorage.getItem(key)?.includes("1151")),
      PLAN_STORAGE_KEY,
    );
    const stored = JSON.parse(
      await p.evaluate((key) => localStorage.getItem(key), PLAN_STORAGE_KEY),
    );
    const placed = stored.semesters.flatMap((s) => s.courses);
    assert.equal(placed.length, 1);
    assert.equal(placed[0].credits, null);
    assert.equal(placed[0].number, "1151");
    assert.equal(stored.schedule.campuses[stored.semesters[0].term], "MNS");
    assert(await add.isDisabled());
    await gallery
      .getByRole("combobox", { name: t("Target semester", "目标学期") })
      .click();
    await p.locator('[data-choice-value^="Autumn"]').last().click();
    assert(await add.isDisabled());
    assert.equal(
      JSON.parse(
        await p.evaluate((key) => localStorage.getItem(key), PLAN_STORAGE_KEY),
      ).semesters[0].term,
      stored.semesters[0].term,
    );
    offline = true;
    await show();
    await rows.first().click();
    await gallery.getByText("MATH 1151", { exact: true }).waitFor();
    assert(!/99/.test(await gallery.innerText()));
    assert.equal(await add.count(), 0);
    assert(calls.includes("legacy"));
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      "Gallery, program-specific placements and historical fallback passed",
      width,
      locale,
    );
  }
} finally {
  await browser.close();
}
