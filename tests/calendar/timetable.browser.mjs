import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import {
  projectTimetable,
  publicTimetable,
} from "../../src/lib/calendar/timetable.ts";
const origin = localOrigin(process.argv[2]);
const out = process.env.TIMETABLE_SCREENSHOTS;
if (out) await mkdir(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const roster = [
  [
    "MATH",
    "1151",
    "Calculus I",
    5,
    [0, 2, 4],
    "9:10 am",
    "10:05 am",
    "Dreese Labs 101",
  ],
  [
    "PSYCH",
    "1100",
    "Introduction to Psychology",
    3,
    [1, 3],
    "10:20 am",
    "11:40 am",
    "Hitchcock Hall 35",
  ],
  [
    "ENGLISH",
    "1110.01",
    "First-Year English Composition",
    3,
    [0, 2],
    "11:30 am",
    "12:25 pm",
    "Online",
  ],
  [
    "CSE",
    "2111",
    "Modeling and Problem Solving with Spreadsheets and Databases",
    3,
    [1, 3],
    "2:20 pm",
    "3:40 pm",
    "Dreese Labs 303",
  ],
  [
    "ART",
    "2555",
    "Photography I",
    3,
    [2],
    "12:50 pm",
    "2:30 pm",
    "Hopkins Hall 21",
  ],
  ["GENED", "1201", "GE Launch Seminar", 1, [], "", "", "Online"],
  ["EXP", "1100.02", "Transfer Student Survey", 1, [], "", "", ""],
];
const courses = roster.map(
  (
    [
      subject,
      catalogNumber,
      title,
      credits,
      days,
      startTime,
      endTime,
      location,
    ],
    i,
  ) => ({
    subject,
    catalogNumber,
    title,
    campusCode: "COL",
    termCode: "1268",
    creditsMin: credits,
    creditsMax: credits,
    sections: [
      {
        classNumber: String(10235 + i),
        section: "0010",
        component: "Lecture",
        instructionMode:
          location === "Online" ? "Distance Learning" : "In Person",
        session: "Regular Academic Term",
        instructors: [{ name: "Test instructor" }],
        meetings: days.length
          ? [
              {
                days,
                startTime,
                endTime,
                startDate: "2026-08-31",
                endDate: "2026-09-18",
                location,
              },
            ]
          : [],
      },
    ],
  }),
);
const reports = courses.map(
  ({ subject, catalogNumber: number, title, creditsMax: credits }, i) => ({
    id: "row-" + i,
    subject,
    number,
    title,
    kind: "course",
    section: "0010",
    credits,
    page: 1,
    ...(i
      ? { status: "in-progress" }
      : { status: "planned", userStatus: "registered" }),
  }),
);
// Two classes for the same course. There is no defensible default.
courses[0].sections.push({
  ...courses[0].sections[0],
  classNumber: "84531",
  section: "0020",
  instructors: [{ name: "Second Instructor" }],
  meetings: [{ ...courses[0].sections[0].meetings[0], days: [1] }],
});
reports[0].section = undefined;
const plan = planSchema.parse({
  ...emptyPlan(),
  semesters: [
    {
      term: "Autumn2026",
      campus: "COL",
      reportedCredits: null,
      courses: reports,
    },
    {
      term: "Spring2027",
      campus: "COL",
      reportedCredits: null,
      courses: [{ ...reports[0], id: "row-88", number: "1152" }],
    },
  ],
});
const days = [
  {
    id: "holiday",
    date: "2026-09-07",
    end: "2026-09-07",
    noClasses: true,
    kind: "holiday",
    title: "Labor Day · no classes",
    categories: [],
  },
];
const publicView = publicTimetable(
  projectTimetable(plan, "Autumn2026", courses, days),
  false,
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [390, "zh"],
    [1366, "en"],
    [320, "en"],
    [1024, "zh"],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 910 },
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(ctx, origin, "guest", locale, new Set());
    await ctx.addInitScript(
      ({ key, value }) => {
        if (!sessionStorage.getItem("seeded")) {
          localStorage.setItem(key, value);
          sessionStorage.setItem("seeded", "1");
        }
      },
      { key: PLAN_STORAGE_KEY, value: JSON.stringify(plan) },
    );
    await ctx.route(origin + "/api/calendar/academic*", (r) =>
      r.fulfill({ json: { days } }),
    );
    await ctx.route(origin + "/api/calendar/public*", (r) =>
      r.fulfill({ json: { timetable: publicView } }),
    );
    await ctx.route(origin + "/api/catalog/course*", (r) => {
      const params = new URL(r.request().url()).searchParams;
      const course = courses.find(
        (c) =>
          c.subject === params.get("subject") &&
          c.catalogNumber === params.get("catalog") &&
          c.termCode === params.get("term"),
      );
      return r.fulfill({ status: course ? 200 : 404, json: { course } });
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
    p.setDefaultTimeout(16000);
    const t = (a, b) => (locale === "zh" ? b : a);
    const main = p.getByRole("main");
    const button = (name) => main.getByRole("button", { name, exact: true });
    const shot = async (label) => {
      await p.evaluate(() => document.fonts.ready);
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        width + "px " + label + " overflow",
      );
      if (out)
        await p.screenshot({
          path: out + "/" + width + "-" + label + ".png",
          animations: "disabled",
        });
    };
    await p.goto(origin + "/timetable");
    const term = main.getByRole("combobox", { name: t("Semester", "学期") });
    await term.waitFor();
    if (!/2026/.test(await term.innerText())) {
      await term.click();
      await p.getByRole("option", { name: /2026/ }).click();
    }
    const grid = p.locator("[data-week-grid]");
    const dialog = p.getByRole("dialog");
    await grid.waitFor();
    assert.equal(await grid.locator('[data-meeting="MATH 1151"]').count(), 0);
    await button("MATH 1151 · " + t("Pick section", "选班次")).click();
    await dialog.getByRole("searchbox").fill("84531");
    await dialog.getByText(/Second Instructor/).waitFor();
    await dialog.getByRole("searchbox").fill("Test instructor");
    const pick = dialog.getByRole("button", { name: /10235/ });
    assert.ok(
      await pick.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      "section details fit the choice",
    );
    await shot("sections");
    await dialog.getByRole("button", { name: /10235/ }).click();
    await dialog
      .getByRole("button", { name: t("Save to main plan", "保存到主规划") })
      .click();
    await grid.locator('[data-meeting="MATH 1151"]').first().waitFor();
    await p.reload();
    await grid.locator('[data-meeting="MATH 1151"]').first().waitFor();
    await main.locator("[data-term-roster]").waitFor();
    assert.equal(await main.locator("[data-term-course]").count(), 7);
    assert.match(await main.locator("[data-term-totals]").innerText(), /19/);
    assert.match(
      await main.locator("[data-term-course='MATH 1151']").innerText(),
      /10235/,
    );
    await main.locator("[data-untimed=online]").waitFor();
    await main.locator("[data-untimed=pending]").waitFor();
    await shot("week");
    assert.equal(await grid.locator("[data-meeting]").count(), 10);
    await main
      .getByText(t("Online · no fixed time", "线上 · 无固定时间"), {
        exact: true,
      })
      .waitFor();
    await main
      .getByText(t("Time to confirm", "时间待确认"), { exact: true })
      .waitFor();
    assert.equal(await main.locator("select:visible").count(), 0);
    await grid.locator('[data-meeting="MATH 1151"]').first().click();

    await dialog.getByText("Test instructor").waitFor();
    await shot("detail");
    await dialog.getByRole("button", { name: t("Done", "完成") }).click();
    await dialog.waitFor({ state: "hidden" });
    await button(t("Next week", "下一周")).click();
    await grid.locator('[data-day="2026-09-07"]').waitFor();
    assert.equal(
      await grid.locator('[data-day="2026-09-07"] [data-meeting]').count(),
      0,
    );
    assert.equal(await grid.locator('[data-meeting="MATH 1151"]').count(), 2);
    await button(t("List", "按天")).click();
    await p.locator("[data-week-list]").waitFor();
    await shot("list");
    await button(t("Week", "周表")).click();
    await button(t("Busy times", "分享忙闲")).click();
    const url = await dialog.getByRole("textbox").inputValue();
    assert.match(url, /\/timetable\/share#week=1\.2026-09-07\.[0-9.-]+$/);
    await shot("sharing");
    await dialog
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .last()
      .click();
    await dialog.waitFor({ state: "hidden" });
    await button(t("Export", "导出")).click();
    const image = dialog.locator("img");
    await image.waitFor();
    const initialTerm = await image.getAttribute("src");
    await dialog.getByRole("radio", { name: t("This week", "本周") }).click();
    await image.waitFor();
    const single = await image.getAttribute("src");
    assert.ok(single.startsWith("data:image/png"));
    await shot("export-week");
    await dialog
      .getByRole("radio", { name: t("Whole semester", "整个学期") })
      .click();
    await image.waitFor();
    assert.equal(await image.getAttribute("src"), initialTerm);
    await dialog.getByRole("combobox").click();
    await p
      .getByRole("option", {
        name: t("Include rooms & section details", "含教室及班次详情"),
      })
      .click();
    await image.waitFor();
    const full = await image.getAttribute("src");
    assert.notEqual(full, initialTerm);
    assert.doesNotMatch(
      await dialog.innerText(),
      /Week numbers match|非每周上课|周次与课程表/,
    );
    assert.notEqual(single, full);
    await shot("export-term");
    if (width < 600) {
      await dialog
        .getByRole("button", { name: t("Zoom in", "放大预览") })
        .click();
      assert.ok(
        await image.evaluate(
          (el) => el.parentElement.scrollWidth > el.parentElement.clientWidth,
        ),
      );
      await dialog
        .getByRole("button", { name: t("Fit page", "适应屏幕") })
        .click();
    }
    if (width === 390 || width === 1366)
      for (const format of ["png", "pdf"]) {
        const pending = p.waitForEvent("download", { timeout: 45000 });
        await dialog
          .getByRole("button", { name: format === "png" ? /PNG/ : /PDF/ })
          .click();
        const file = await pending;
        assert.match(file.suggestedFilename(), /Autumn2026/);
        assert.match(file.suggestedFilename(), /_\d{14}\.(png|pdf)$/);
        const bytes = await readFile(await file.path());
        if (format === "png") {
          assert.equal(bytes.toString("base64"), full.split(",")[1]);
          assert.equal(bytes.readUInt32BE(16), 2200);
          assert.equal(bytes.readUInt32BE(20), 1700);
        } else {
          assert.match(
            bytes.toString("latin1"),
            /\/MediaBox\s*\[0 0 792 612\]/,
          );
          assert.equal(
            (bytes.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length,
            1,
          );
        }
        if (out) await writeFile(out + "/" + width + "-print." + format, bytes);
      }
    await dialog.getByRole("combobox").click();
    await p
      .getByRole("option", { name: t("Busy times only", "仅忙碌时段") })
      .click();
    await image.waitFor();
    assert.notEqual(await image.getAttribute("src"), full);
    await shot("export-busy");
    await dialog
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .last()
      .click();
    await dialog.waitFor({ state: "hidden" });
    await term.click();
    await p.getByRole("option", { name: /2027/ }).click();
    await main.getByText("MATH 1152", { exact: true }).first().waitFor();
    assert.equal(await grid.count(), 0);
    await p.goto(url);
    await grid.waitFor();
    assert.doesNotMatch(await main.innerText(), /MATH|PSYCH|Dreese|instructor/);
    await shot("busy");
    await p.goto(origin + "/timetable/share#week=bad");
    await main.getByRole("alert").waitFor();
    await p.goto(
      origin +
        "/timetable/share#id=24d59516-fcaa-403e-937c-cbea11ddcb2b&key=" +
        "S".repeat(43),
    );
    await grid.waitFor();
    await shot("public");
    assert.doesNotMatch(await main.innerText(), /Dreese|Test instructor/);
    assert.equal(await button(t("Share & sync", "分享订阅")).count(), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log("Timetable passed", locale, width);
  }
} finally {
  await browser.close();
}
