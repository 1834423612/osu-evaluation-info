import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
import { course } from "../ui-review/catalog-fixtures.mjs";

course.subject = "AEROSPCE";
course.catalogNumber = "01100.02H";
const code = course.subject + " " + course.catalogNumber;
const grade = {
  kind: "grade",
  url: "https://foia.grades.llc/schools/osu/requests/c995479e",
};
const observation = {
  term: "1202",
  evidence: "grade_observed",
  inferred: true,
  originalTerm: "1208",
  gradeSections: 1,
  listedSections: 0,
  identifiedSections: 1,
  eariSections: null,
  eariEnrolled: null,
  reportTerm: null,
  lettersAE: null,
  reportedTotal: 13,
  marks: { A: null, E: null, W: 13 },
  locators: [],
  sources: [grade, grade],
};
await runHistoryScreens(
  "edge",
  async ({ page, context, origin, t, capture, choose }) => {
    await isolate(context, origin, "home", t("en", "zh"), new Set());
    const slow = Promise.withResolvers(),
      sent = Promise.withResolvers();
    const reads = [];
    let disputedOnly = false;
    let scoped = false;
    const release = {
      term: "1248",
      sections: 1,
      reported: 20,
      bands: { A: 5, B: 5, C: 4, D: 3, E: 3 },
      withdrawals: null,
      includesW: false,
      other: null,
      otherLabels: [],
      sources: [grade.url],
    };
    let admin = false;
    await page.route("**/api/account/access", (route) =>
      route.fulfill({
        json: { admin, development: admin, accountId: null, expiresAt: null },
      }),
    );
    const conflicts = {
      COL: {
        conflictReason: "multiple_careers",
        conflictTerms: [
          "1248",
          "1248",
          "1212",
          "1208",
          "1224",
          "1232",
          "bad",
          1242,
          null,
        ],
      },
      MNS: { conflictReason: "multiple_offerings", conflictTerms: ["1258"] },
      MRN: { conflictReason: "career_mismatch", conflictTerms: ["1242"] },
      NWK: { conflictReason: "identity_mismatch", conflictTerms: ["1244"] },
      WST: { conflictReason: "section_mismatch", conflictTerms: ["1238"] },
    };
    await page.route("**/api/catalog/history", async (route) => {
      const { campus, codes, detail, excludeInferred } = route
        .request()
        .postDataJSON();
      reads.push({ campus, codes, detail });
      if (!disputedOnly && campus === "MRN") {
        await slow.promise;
        sent.resolve();
      }
      const rows = excludeInferred
        ? []
        : campus === "LMA"
          ? [
              {
                ...observation,
                term: "1248",
                evidence: "listed_zero",
                inferred: false,
                gradeSections: 0,
                listedSections: 1,
                scheduleEnrolled: 0,
                scheduleCapacity: 30,
                reportedTotal: null,
                marks: null,
                sources: [
                  { kind: "schedule", url: "https://lima.osu.edu/media/389" },
                ],
              },
            ]
          : [observation];
      if (disputedOnly && campus === "LMA" && rows.length)
        rows[0].conflictedSections = 2;
      const observations = detail
        ? rows
        : rows.map(({ term, evidence, sources, inferred }) => ({
            term,
            evidence,
            sources,
            inferred,
          }));
      await route.fulfill({
        json: {
          version: "synthetic-v2",
          campus,
          courses: codes.map((code) =>
            disputedOnly && campus !== "LMA"
              ? {
                  code,
                  identity: campus === "WST" ? "unknown" : "conflict",
                  missingReason: "identity_conflict",
                  ...conflicts[campus],
                  gradeSummary: release,
                  // Never trust metrics or links attached to a disputed course.
                  observations: campus === "MNS" ? observations : [],
                }
              : {
                  code,
                  identity: "matched",
                  ...(scoped && !detail && campus === "COL"
                    ? {
                        historyScope: "course_code",
                        gradeSummary: release,
                        gradeSeries: [release, { ...release, term: "1242" }],
                      }
                    : {}),
                  ...(disputedOnly && campus === "LMA"
                    ? { historyScope: "course_code" }
                    : {}),
                  missingReason: observations.length
                    ? undefined
                    : "no_observations",
                  observations,
                },
          ),
        },
      });
    });
    await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 60000 });
    const card = page.locator(".course-card").first();
    await card.locator("[data-history-latest]").waitFor();
    assert.match(
      await card.locator("[data-history-latest]").innerText(),
      /Inferred term|推断学期/,
    );
    assert(reads.some((q) => q.codes.includes(code)));
    assert.equal(await card.locator("[data-history-sources]").count(), 0);
    assert.equal(await card.locator('a[href="' + grade.url + '"]').count(), 0);
    assert.doesNotMatch(
      await card.locator("[data-history-open]").innerText(),
      /Grades LLC|Released grades|公开成绩/,
    );
    await card.locator("[data-history-open]").click();
    const history = page.locator("[data-offering-history]");
    await history.locator('[data-observed-term="1202"]').waitFor();
    assert.equal(await history.locator("[data-history-code-scope]").count(), 0);
    assert.equal(
      await history.locator('a[href="' + grade.url + '"]').count(),
      1,
    );
    assert.doesNotMatch(await history.innerText(), /%|GPA/);
    assert.match(await history.innerText(), /1208/);
    await capture("inferred");
    const strict = history.getByRole("checkbox", {
      name: /Exclude inferred|排除推断/,
    });
    await strict.click();
    await history.locator("[data-history-empty]").waitFor();
    assert.match(
      await history.innerText(),
      /No matching records|未查到匹配记录/,
    );
    await strict.click();
    await history.locator('[data-observed-term="1202"]').waitFor();
    const campus = t("History campus", "历史校区");
    await choose(campus, "MRN");
    await history.locator("[data-history-loading]").waitFor();
    await choose(campus, "LMA");
    await history.locator('[data-observed-term="1248"]').waitFor();
    slow.resolve();
    await sent.promise;
    await capture("zero");
    assert.doesNotMatch(await history.innerText(), /Grades LLC/);
    assert.match(await history.innerText(), /zero enrollment|零注册/i);
    assert.equal(
      await history
        .locator('[data-history-count="scheduleEnrolled"]')
        .innerText(),
      "0",
    );
    await page.keyboard.press("Escape");
    await history.waitFor({ state: "hidden" });
    await card.locator('[data-analytics-action="course_open"]').click();
    // The title follows the last selected tab and its last explicit campus.
    await history.locator('[data-observed-term="1248"]').waitFor();
    await page.locator('[data-tab-value="sections"]').click();
    await page
      .locator('[data-tab-value="sections"][aria-selected="true"]')
      .waitFor();
    assert(!new URL(page.url()).searchParams.has("historyCampus"));

    // A disputed class number can leave a code without a verified identity.
    // The reason must reach both the summary and the expanded view.
    disputedOnly = true;
    await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 60000 });
    const trigger = card.locator("[data-history-open]");
    await trigger.getByText(t("Records differ", "记录有差异")).waitFor();
    assert.equal(await card.locator("[data-grade-summary]").count(), 0);
    assert.doesNotMatch(
      await trigger.innerText(),
      /No earlier records|未见往年记录/,
    );
    assert.equal(await card.locator("[data-history-latest]").count(), 0);
    await trigger.click();
    // The local history selection was Lima. Retain the verified term and
    // show the exclusion without disclosing an admin action to visitors.
    await history.locator('[data-observed-term="1248"]').waitFor();
    const partial = history.locator("[data-history-excluded]");
    await partial.waitFor();
    assert.match(
      await history.locator("[data-history-code-scope]").innerText(),
      /offering numbers|开课编号/,
    );
    assert.match(await partial.innerText(), /2 class numbers|2 个班号/);
    assert.equal(await history.locator("[data-history-review]").count(), 0);
    assert.equal(await history.locator("[data-history-sources]").count(), 1);
    await choose(campus, "COL");
    const notice = history.locator("[data-history-conflict]");
    await notice.waitFor();
    assert.match(await notice.innerText(), /academic levels|学生类型/i);
    assert((await notice.innerText()).includes(code));
    assert.match(await notice.innerText(), /Columbus|哥伦布/);
    assert.equal(await history.locator("[data-history-review]").count(), 0);
    assert.equal(
      await notice.locator('[data-disputed-term="1248"]').count(),
      1,
    );
    assert.equal(await notice.locator("[data-disputed-term]").count(), 5);
    assert.match(await notice.innerText(), /AU2024/);
    await notice.locator("summary").focus();
    await page.keyboard.press("Enter");
    await notice.locator('[data-disputed-term="1208"]').waitFor();
    assert.doesNotMatch(await notice.innerText(), /bad|null|SP2024/);
    assert.equal(await history.locator("[data-history-map]").count(), 0);
    await capture("identity-conflict");
    admin = true;
    await page.evaluate(() =>
      window.dispatchEvent(new Event("waho:admin-access")),
    );
    const review = history.locator("[data-history-review]");
    const checkReview = async (campus) => {
      await review.waitFor();
      const url = new URL(await review.getAttribute("href"), origin);
      assert.equal(url.origin, origin);
      assert.equal(url.pathname, "/admin/history");
      assert.deepEqual([...url.searchParams].sort(), [
        ["campus", campus],
        ["q", code],
      ]);
      assert.equal(await review.getAttribute("target"), "_blank");
    };
    await checkReview("COL");
    for (const [value, reason] of [
      ["MNS", /multiple catalog entries|多条课程目录/],
      ["MRN", /different academic level|学生类型不符/],
      ["NWK", /different course|不同课程/],
      ["WST", /class number|班号/],
    ]) {
      await notice.locator('[data-switch-campus="' + value + '"]').focus();
      await page.keyboard.press("Enter");
      await notice
        .locator(
          '[data-disputed-term="' + conflicts[value].conflictTerms[0] + '"]',
        )
        .waitFor();
      assert.match(await notice.innerText(), reason);
      assert.equal(
        await history
          .getByRole("combobox", { name: campus })
          .evaluate((node) => document.activeElement === node),
        true,
      );
      assert.equal(
        new URL(page.url()).searchParams.get("historyCampus"),
        value,
      );
      assert.equal(
        await history
          .locator(
            "[data-history-map], [data-observed-term], [data-history-sources], [data-history-count], [data-history-grade], [role=checkbox]",
          )
          .count(),
        0,
      );
      assert.doesNotMatch(await history.innerText(), /Grades LLC|SP2020|13/);
      await checkReview(value);
    }
    await capture("identity-admin");
    await notice.locator('[data-switch-campus="LMA"]').click();
    await partial.waitFor();
    await checkReview("LMA");
    assert.equal(await history.locator("[data-history-conflict]").count(), 0);
    assert.equal(
      await history
        .locator('[data-history-count="scheduleEnrolled"]')
        .innerText(),
      "0",
    );
    await capture("identity-partial");
    await partial.scrollIntoViewIfNeeded();
    await capture("identity-exclusion");
    admin = false;
    await page.evaluate(() =>
      window.dispatchEvent(new Event("waho:admin-access")),
    );
    await review.waitFor({ state: "detached" });
    // An earlier server may supply only the top-level identity flag.
    conflicts.COL = {};
    await choose(campus, "COL");
    await notice.waitFor();
    assert.match(await notice.innerText(), /cannot match|无法匹配/i);
    assert.equal(await notice.locator("[data-disputed-term]").count(), 0);
    assert.equal(
      await history
        .locator("[data-history-map], [data-history-review]")
        .count(),
      0,
    );
    disputedOnly = false;
    scoped = true;
    await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 60000 });
    await card.locator("[data-history-latest]").waitFor();
    assert.match(
      await trigger.getAttribute("title"),
      /undergraduate and graduate|本科和研究生/,
    );
    assert.equal(await card.locator("[data-history-code-scope]").count(), 0);
    for (const [control, name, shot] of [
      ["[data-grade-summary]", "[data-grade-release]", "release"],
      ["[data-grade-overall]", "[data-overall-panel]", "overall"],
    ]) {
      const button = card.locator(control);
      await button.click();
      const scope = page.locator(name).locator("[data-history-code-scope]");
      await scope.waitFor();
      assert.match(await scope.innerText(), /offering numbers|开课编号/);
      assert.match(
        await scope.innerText(),
        /undergraduate and graduate|本科和研究生/,
      );
      await capture("scope-" + shot);
      await page.keyboard.press("Escape");
      await scope.waitFor({ state: "detached" });
    }
  },
);
