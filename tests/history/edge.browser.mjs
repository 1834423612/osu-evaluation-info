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
    await page.route("**/api/catalog/history", async (route) => {
      const { campus, codes, detail, excludeInferred } = route
        .request()
        .postDataJSON();
      reads.push({ campus, codes, detail });
      if (campus === "MRN") {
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
            disputedOnly
              ? {
                  code,
                  identity: "unknown",
                  missingReason: "identity_conflict",
                  observations: [],
                }
              : {
                  code,
                  identity: "matched",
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
    await trigger.getByText(/Check identity|身份待核/).waitFor();
    assert.doesNotMatch(
      await trigger.innerText(),
      /No earlier records|未见往年记录/,
    );
    assert.equal(await card.locator("[data-history-latest]").count(), 0);
    await trigger.click();
    const notice = history.locator('[data-history-empty][role="status"]');
    await notice.waitFor();
    assert.match(await notice.innerText(), /identit.*conflict|身份.*冲突/i);
    assert.doesNotMatch(await notice.innerText(), /another campus|切换校区/);
    assert.equal(await history.locator("[data-history-map]").count(), 0);
    await capture("identity-conflict");
  },
);
