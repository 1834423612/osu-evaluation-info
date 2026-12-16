import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";
import { planningHorizon } from "../../src/lib/planning/degree-policy.ts";
import { renderComparison } from "../../scripts/planning/render-study-comparison.mjs";

const times = planningHorizon("1268", 8, false);
const a = "MATH 1148",
  b = "PHYSICS 1250";
const htmlText = '</script><img src=x onerror="window.injection=true">';

async function sample(t, cohort = "development") {
  const dir = await mkdtemp(join(tmpdir(), "comparison-render-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const examples = {
    edition: referenceEdition,
    publication: "sample",
    publishedAt: "2026-12-14T00:00:00Z",
    cases: Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      sample: i < 24 ? "development" : "holdout",
      title: "Synthetic program " + (i + 1),
      code: "TEST" + i + "-BS",
      college: "Arts and Sciences",
      version: i + 101,
      versionLabel: "AU2025",
      scenario: { tracks: {} },
      minimum: 121,
      terms: times.map((_, i) =>
        i === 0
          ? [a, "CSE 2123", "ENGLISH 1110.01"]
          : i === 1
            ? [b]
            : i === 2
              ? ["@Practice|2"]
              : [],
      ),
      units: times.map((_, i) =>
        i === 0 ? [3, 3, 3] : i === 1 ? [3] : i === 2 ? [2] : [],
      ),
      milestones: [
        [a, 1],
        [b, 2],
      ],
      edges: [[a, b]],
      track: "Track",
      trackZh: "参考方向",
      assumptions: "Assumptions",
      assumptionsZh: htmlText,
      sources: [
        "https://artsandsciences.osu.edu/major",
        "javascript:alert(1)",
        "https://osu.edu.evil.invalid",
        "https://user:secret@osu.edu/",
        "data:text/html,evil",
      ],
      ignored: "Example field to exclude",
    })),
  };
  const out = join(dir, "report.html");
  const args = ["--report", join(dir, "default.json"), "--out", out];
  if (cohort !== "development") args.push("--cohort", cohort);
  async function prepare(scenario = "default", edit = () => {}) {
    const light = scenario === "light",
      math = scenario === "math";
    const report = {
      manifest: {
        format: 1,
        edition: examples.edition,
        publication: examples.publication,
        publishedAt: examples.publishedAt,
        cohort,
        scenario,
        campus: "COL",
        career: "UGRD",
      },
      results: examples.cases
        .filter((c) => cohort === "all" || cohort === c.sample)
        .map(({ id, title, code, version, versionLabel, sample, college }) => ({
          id,
          title,
          code,
          version,
          versionLabel,
          sample,
          college,
          program: {
            id,
            title,
            code,
            college,
            degree: "Bachelor of Science",
            category: "major",
            career: "UGRD",
            hold: false,
          },
          options: {
            start: "1268",
            count: 8,
            forecast: true,
            summer: false,
            limit: light ? 14 : 18,
            sensitive: light
              ? ["MATH", "STAT", "PHYSICS"]
              : math
                ? ["MATH", "STAT"]
                : [],
            heavyLimit: light || math ? 1 : 20,
            honors: false,
            priorCredits: 0,
            degree: {
              entry: "1268",
              graduation: "1302",
              admission: "1268",
              education: "auto",
              entryReady: true,
              complete: true,
              target: code === "SOCWORK-BS" ? 120 : 121,
              ...(["gentle", "confident"].includes(scenario) && {
                pace: { quantitative: scenario },
              }),
              ...(scenario === "coding" && { pace: { coding: "gentle" } }),
              tracks: {},
            },
          },
          plan: {
            publication: "sample",
            limited: false,
            terms: times.map((term, i) => ({
              term,
              locked: 0,
              load: i === 0 ? 9 : i === 2 ? 3 : 0,
            })),
            picks: [
              {
                code: b,
                term: times[0],
                observedTerm: times[0],
                credits: 3,
                review: [],
              },
              {
                code: "ENGLISH 1110.01",
                term: times[0],
                observedTerm: times[0],
                credits: 3,
                review: [],
              },
              {
                code: "CSE 2123",
                term: times[0],
                observedTerm: times[0],
                credits: 3,
                review: [],
              },
              {
                code: a,
                term: times[2],
                observedTerm: times[0],
                credits: null,
                estimatedHours: 3,
                review: [htmlText],
              },
            ],
            degree: [{ key: "F5", state: "missing", codes: [] }],
            gaps: [
              { kind: "manual", title: "Check the major" },
              {
                kind: "distribution",
                title: "Optional pool",
                distribution: {
                  actual: 4,
                  target: 3,
                  comparison: "at_most",
                  metric: "credits",
                },
              },
            ],
            checks: [],
            ignored: "Never embed arbitrary saved fields",
          },
        })),
    };
    edit(report);
    const filename = join(dir, scenario + ".json");
    await writeFile(filename, JSON.stringify(report));
    return filename;
  }
  await prepare();
  return { dir, examples, out, args, prepare };
}

const dataOf = (html) =>
  JSON.parse(
    html.match(
      /<script id="data" type="application\/json">([\s\S]+?)<\/script>/,
    )[1],
  );

test("self-contained Chinese report regrades the selected scope and embeds public display fields only", async (t) => {
  const { out, args, examples } = await sample(t);
  const network = t.mock.method(globalThis, "fetch", () =>
    assert.fail("offline only"),
  );
  await renderComparison(args, examples);
  assert.equal(network.mock.callCount(), 0);
  const html = await readFile(out, "utf8");
  assert.match(html, /<html lang="zh-CN">/);
  assert.doesNotMatch(
    html,
    /Synthetic program 25|Never embed arbitrary|Example field to exclude|<img|onerror="window|javascript:|data:text|evil\.invalid|user:secret|<script src=|<link rel=/,
  );
  assert.match(html, /default-src 'none'/);
  for (const tag of ["style", "script"]) {
    const content = html.match(
      new RegExp("<" + tag + ">([\\s\\S]+?)</" + tag + ">"),
    )[1];
    const hash = createHash("sha256").update(content).digest("base64");
    assert.ok(html.includes("'sha256-" + hash + "'"));
  }
  const data = dataOf(html);
  assert.equal(data.cases.length, 24);
  assert.equal(data.cases[0].assumptionsZh, htmlText);
  assert.ok(
    data.cases[0].sources.includes("https://artsandsciences.osu.edu/major"),
  );
  assert.equal(data.cases[0].plans.default.row.reversed.length, 1);
  await assert.rejects(renderComparison(args, examples), /EEXIST/);
});

test("a benchmark floor stays distinct from the solver target and its public evidence", async (t) => {
  const { out, args, examples } = await sample(t);
  examples.cases[0].minimum = 124;
  await renderComparison(args, examples);
  const current = dataOf(await readFile(out, "utf8")).cases[0];
  assert.equal(current.target, 121);
  assert.equal(current.plans.default.row.target, 124);
  assert.equal(current.plans.default.row.deficit, 112);
  assert.ok(current.sources.includes(current.targetSource));
  assert.ok(current.targetNotes && current.targetNotesZh);
});

test("explicit all-cohort reports preserve scenarios with the same case identities", async (t) => {
  const { args, examples, out, prepare } = await sample(t, "all");
  await renderComparison(
    [
      ...args,
      "--math",
      await prepare("math"),
      "--light",
      await prepare("light"),
    ],
    examples,
  );
  const data = dataOf(await readFile(out, "utf8"));
  assert.equal(data.cases.length, 30);
  assert.equal(data.cases.filter((c) => c.sample === "holdout").length, 6);
  assert.deepEqual(Object.keys(data.cases[0].plans), [
    "default",
    "math",
    "light",
  ]);
  assert.equal(data.cases[0].plans.light.limit, 14);
});

test("preference supplements retain independent CSE and quantitative stacking and the baseline", async (t) => {
  const { args, examples, prepare, out } = await sample(t);
  const flags = [];
  for (const m of ["gentle", "coding", "confident"]) {
    flags.push(
      "--" + m,
      await prepare(m, (r) => {
        const p = r.results[0].plan;
        p.picks.push(
          ...["CSE 2221", "CSE 2321", "STAT 1450.01"].map((code) => ({
            code,
            term: times[0],
            observedTerm: times[0],
            credits: 3,
            review: [],
          })),
        );
        p.terms[0].load += 9;
      }),
    );
  }
  await renderComparison([...args, ...flags], examples);
  const data = dataOf(await readFile(out, "utf8"));
  const p = data.cases[0].plans;
  assert.equal(p.default.row.stack, 0);
  assert.equal(p.gentle.row.stack, 1);
  assert.equal(p.coding.codingStack, 2);
  assert.equal(p.confident.row.actual, 21);
  assert.equal(data.groups.development.coding.codingStack, 2);
  assert.equal(data.groups.development.gentle.stacked, 1);
});

function fieldSample(examples) {
  Object.assign(examples.cases[0], {
    code: "SOCWORK-BS",
    college: "Social Work",
    versionLabel: "AU2024",
    minimum: 120,
  });
  return (r) => {
    const p = r.results[0].plan;
    const practicum = {
      code: "SOCWORK 4189",
      hours: 5,
      seminar: "SOCWORK 4188.01",
      path: "0.000001",
      ignore: "private-field",
    };
    Object.assign(p.terms[6], { load: 1, reservedHours: 5, practicum });
    p.picks.push({
      code: practicum.seminar,
      term: times[6],
      observedTerm: times[0],
      credits: null,
      estimatedHours: 1,
      review: [],
      conditional: true,
    });
    p.gaps.push({
      kind: "practicum",
      path: practicum.path,
      title: practicum.code,
    });
  };
}
test("field work stays an unresolved reservation, outside picks and the solver credit total", async (t) => {
  const { args, examples, prepare, out } = await sample(t);
  const apply = fieldSample(examples);
  for (const edit of [
    (p) => (p.terms[6].reservedHours = 7),
    (p) => delete p.terms[6].practicum,
    (p) => (p.picks.at(-1).conditional = false),
    (p) => p.gaps.pop(),
    (p) => {
      delete p.terms[6].practicum;
      delete p.terms[6].reservedHours;
    },
    (p) => p.gaps.push(p.gaps.at(-1)),
  ]) {
    await prepare("default", (r) => {
      apply(r);
      edit(r.results[0].plan);
    });
    await assert.rejects(
      renderComparison(args, examples),
      /practicum|reservation/i,
    );
  }
  await prepare("default", apply);
  await renderComparison(args, examples);
  const html = await readFile(out, "utf8");
  assert(!html.includes("private-field"));
  const data = dataOf(html),
    p = data.cases[0].plans.default;
  assert.equal(p.row.actual, 13);
  assert.equal(p.row.deficit, 107);
  assert.equal(p.loads[6], 1);
  assert.equal(p.reservedHours, 5);
  assert.equal(p.field[6].hours, 5);
  assert.equal(data.groups.development.default.reservedHours, 5);
  assert(!p.picks.some((x) => x.code === "SOCWORK 4189"));
});

test("a mismatched supplement, corrupt metric or in-checkout destination fails closed", async (t) => {
  const { examples, args, prepare, out } = await sample(t);
  for (const edit of [
    (r) => {
      r.manifest.publication = "old";
    },
    (r) => {
      r.manifest.scenario = "light";
    },
    (r) => {
      r.manifest.cohort = "all";
    },
    (r) => {
      r.results[0].version++;
    },
    (r) => {
      r.results[0].program.degree = "Bachelor of Arts";
    },
    (r) => {
      r.results[0].options.heavyLimit = 20;
    },
    (r) => {
      r.summary = { programs: 30 };
    },
  ]) {
    const file = await prepare("math", edit);
    await assert.rejects(renderComparison([...args, "--math", file], examples));
    await assert.rejects(readFile(out), /ENOENT/);
  }
  await assert.rejects(
    renderComparison([...args.slice(0, 2), "--out", "inside.html"], examples),
    /outside/,
  );
});

test(
  "development report separates enrollment uncertainty, unrecorded evidence and credit targets on mobile",
  { skip: !process.env.STUDY_REPORT_BROWSER },
  async (t) => {
    const { chromium } = await import(
      process.env.PLAYWRIGHT_MODULE ?? "playwright"
    );
    const { out, args, prepare, examples } = await sample(t);
    examples.cases = examples.cases.slice(0, 2);
    examples.cases[0].minimum = 124;
    examples.cases[0].sources.push(
      "https://degreeplanner.osu.edu/app/program/info?id=1",
    );
    await prepare("default", (r) => {
      const p = r.results[0].plan;
      p.gaps = [];
      p.terms[0].blocked = true;
      delete p.picks[0].observedTerm;
      Object.assign(r.results[1].plan, { limited: true, terms: [], picks: [] });
    });
    await renderComparison(args, examples);
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 320, height: 720 },
    });
    const failures = [];
    page.on("pageerror", (e) => failures.push(e.message));
    page.on("request", (req) => {
      if (!req.url().startsWith("file:")) failures.push(req.url());
    });
    await page.goto(pathToFileURL(out).href);
    assert.match(
      await page.locator("article").innerText(),
      /参考最低 124 学分/,
    );
    await page.locator("#lang").click();
    assert.match(await page.locator("article").innerText(), /blocked term/i);
    await page.locator(".algo .course").filter({ hasText: b }).click();
    assert.match(
      await page.getByRole("dialog").innerText(),
      /source term is missing/i,
    );
    await page.keyboard.press("Escape");
    await page.locator("#issues").click();
    const panel = page.locator("#panel");
    assert.match(await panel.innerText(), /GPA/);
    assert.match(await panel.innerText(), /Scheduling gaps \(0\)/);
    await page.locator("#sources").click();
    assert.match(await panel.innerText(), /Solver target.*121/i);
    assert.match(await panel.innerText(), /info\?id=1/);
    await page.locator("#program").selectOption("2");
    await page.locator("#schedule").click();
    assert.match(
      await page.locator("article").innerText(),
      /no schedule was generated/i,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(failures, []);
  },
);

test(
  "keyboard, mobile comparison and bilingual scenario changes stay local",
  {
    skip: !process.env.STUDY_REPORT_BROWSER,
  },
  async (t) => {
    const { chromium } = await import(
      process.env.PLAYWRIGHT_MODULE ?? "playwright"
    );
    const { args, out, examples, prepare } = await sample(t, "all");
    const apply = fieldSample(examples);
    await prepare("default", apply);
    await renderComparison(
      [
        ...args,
        "--math",
        await prepare("math", apply),
        "--light",
        await prepare("light", apply),
        "--gentle",
        await prepare("gentle", apply),
        "--coding",
        await prepare("coding", apply),
        "--confident",
        await prepare("confident", apply),
      ],
      examples,
    );
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const failures = [];
    page.on("pageerror", (e) => failures.push(e.message));
    page.on("request", (r) => {
      if (!r.url().startsWith("file:")) failures.push(r.url());
    });
    await page.goto(pathToFileURL(out).href);
    assert.equal(await page.locator(".semester").count(), 8);
    assert.match(await page.locator(".reserve").innerText(), /SOCWORK 4189/);
    assert.equal(await page.locator(".algo .course + .reserve").count(), 1);
    assert.equal(await page.locator("#scenario option").count(), 6);
    for (const m of ["gentle", "coding", "confident"]) {
      await page.locator("#scenario").selectOption(m);
      assert.match(await page.locator(".scenario-change").innerText(), /默认/);
    }
    const first = page.locator(".semester").first();
    for (const side of [".algo", ".ref"]) {
      assert.deepEqual(
        (await first.locator(side + " .code").allTextContents()).slice(0, 2),
        ["CSE 2123", "ENGLISH 1110.01"],
      );
    }
    await page.locator("#only").check();
    assert.equal(await first.locator(".course").count(), 2);
    await page.locator("#only").uncheck();
    await page.locator("#search").fill("TEST25-BS");
    await page.locator("#list button").click();
    await page.locator("#cohort").selectOption("holdout");
    assert.equal(await page.locator("#program option").count(), 6);
    await page.locator("#scenario").selectOption("light");
    await page.locator("#lang").click();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    await page.setViewportSize({ width: 320, height: 670 });
    await page.locator("#program").selectOption("30");
    await page.locator("#sources").click();
    assert.match(await page.locator("#panel").innerText(), /extra courses/i);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(
      await page
        .locator('#panel a[href="https://artsandsciences.osu.edu/major"]')
        .count(),
      1,
    );
    assert.match(await page.locator("#panel").innerText(), /Assumptions/);
    await page.locator("#differences").click();
    assert.match(await page.locator("#panel").innerText(), /reversed/i);
    await page.locator("#issues").click();
    assert.match(await page.locator("#panel").innerText(), /Check the major/);
    assert.match(
      await page.locator("#panel").innerText(),
      /4 credits.*at most 3/,
    );
    await page.locator("#schedule").click();
    const pick = page.locator(".semester").nth(2).locator(".course").last();
    await pick.press("Enter");
    assert.match(await page.getByRole("dialog").innerText(), /2026/);
    await page.keyboard.press("Escape");
    assert.ok(await pick.evaluate((el) => el === document.activeElement));
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          !window.injection,
      ),
    );
    assert.deepEqual(failures, []);
  },
);
