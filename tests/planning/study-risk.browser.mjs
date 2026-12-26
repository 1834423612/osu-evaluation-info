// Run against the no-dump DEV sandbox. All inputs here are synthetic.
// PLANNING_RISK_STRESS=1 exercises five warmups and thirty measured cancels.
import assert from "node:assert/strict";
import {
  studyTab,
  readStudyTerms,
  findStudyItem,
  expandSettings,
} from "./study-pages.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { studyReviewScenario as scenario } from "../../scripts/dev-db/scenarios.mjs";

const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3218",
);
const out = process.env.PLANNING_TEST_OUTPUT;
if (out) await mkdir(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
// The no-dump database only covers one academic year. Produce a public,
// versioned response with a gap in the previous year from its course IDs.
// Other viewports exercise the actual API or a controlled service outage.
function publicHistory(header) {
  const { campus, publishedAt: asOf, publication } = header;
  const latest = new Map(
    header.terms
      .slice()
      .sort()
      .map((t) => [t[3], t]),
  );
  const terms = [...latest.values()]
    .flatMap((recent) =>
      [20, 10, 0].map((age) => ({
        term: String(Number(recent) - age),
        complete: age !== 10,
        publishedAt: age === 10 ? null : asOf,
      })),
    )
    .sort((a, b) => Number(a.term) - Number(b.term));
  const index = new Map(
    header.offerings
      .filter((row) => row.status === "fixed" && row.credits > 0)
      .sort((a, b) => Number(a.term) - Number(b.term))
      .map((row) => [row.code, row]),
  );
  const entries = terms
    .filter((t) => t.complete)
    .flatMap(({ term }) =>
      [...index.values()].map(
        ({ code, courseId, offering, title, credits }) => ({
          term,
          code,
          courseId,
          offering,
          title,
          credits,
          state: "offered",
        }),
      ),
    )
    .sort((a, b) => {
      for (const key of ["term", "code", "courseId", "offering"])
        if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
      return 0;
    });
  return {
    campus,
    publication,
    asOf,
    version: "a".repeat(64),
    career: "UGRD",
    page: 0,
    nextPage: null,
    terms,
    entries,
  };
}
async function exercise(width, locale, limit) {
  const t = (en, zh) => (locale === "en" ? en : zh);
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 800 : 940 },
    locale: t("en-US", "zh-CN"),
    hasTouch: width < 500,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    colorScheme: locale === "en" ? "dark" : "light",
  });
  try {
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        !msg.text().includes("Failed to load resource")
      )
        errors.push(msg.text().slice(0, 200));
    });
    page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
    // Only for the two zero-budget counterexamples, expose the same pure solver
    // with a fixed search limit. Other runs exercise the real browser Worker.
    let hasBudget = null;
    if (limit) {
      await page.exposeFunction("limitedSolve", (input) => {
        const result = solveReference(
          input,
          limit === "time" ? { deadline: 0 } : { nodes: 0 },
        );
        hasBudget = !!result.budget;
        console.log("Zero budget", limit, hasBudget, result.report.limitedBy);
        assert.ok(result.report.limitedBy.includes(limit));
        return result;
      });
    }
    await page.addInitScript(
      ([lang, bounded]) => {
        localStorage.setItem("course-atlas:locale:v1", lang);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        const checks = { auto: [], manual: [], solves: 0, fault: null };
        window.sandboxProbe = checks;
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...rest) {
          const input = message.input ?? message;
          const { type, jobId, key, publication } = message;
          if (
            (type === undefined || type === "solve") &&
            input.tree?.version?.treeId &&
            input.plan &&
            input.options &&
            !message.timing
          )
            checks.solves++;
          const reply = (outcome) =>
            this.dispatchEvent(
              new MessageEvent("message", {
                data: { type, jobId, key, publication, ...outcome },
              }),
            );
          if (type === "compare" && checks.fault === "compare") {
            checks.fault = null;
            queueMicrotask(() => reply({ ok: false, error: "worker" }));
            return;
          }
          if (type === "risk") {
            if (message.request) {
              checks.manual.push({
                event: message.request.event.kind,
                extend: !!message.request.extend,
              });
              const fault = checks.fault;
              checks.fault = null;
              if (fault === "fail") {
                queueMicrotask(() => reply({ ok: false, error: "worker" }));
                return;
              }
              if (fault === "hold") {
                window.finishProbe = () =>
                  reply({ ok: false, error: "worker" });
                return;
              }
            } else checks.auto.push(message.remainingMs);
          }
          if (
            bounded &&
            (type === undefined || type === "solve") &&
            input.tree?.version?.treeId &&
            input.plan &&
            input.options &&
            !message.timing
          ) {
            void window
              .limitedSolve(input)
              .then((result) => reply({ ok: true, result }));
            return;
          }
          return send.call(this, message, ...rest);
        };
      },
      [locale, !!limit],
    );
    const custom = !limit && (width === 390 || width === 1440);
    const outage = width === 320 || width === 360;
    const headers = new Map(),
      historyRequests = [];
    let offline = width === 390 && !limit;
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (
        url.origin !== base ||
        req.method() !== "GET" ||
        path.startsWith("/_vercel")
      )
        return route.abort();
      if (path === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (path === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            accountId: null,
            development: false,
            expiresAt: null,
          },
        });
      if (path === "/api/planning/reference") {
        if (offline && url.searchParams.get("view") === "catalog")
          return route.fulfill({ status: 503, json: {} });
        if (custom && url.searchParams.get("view") === "catalog") {
          const response = await route.fetch();
          const header = await response.json();
          headers.set(header.campus, { ...header, offerings: [] });
          return route.fulfill({ response, json: header });
        }
        if (custom && url.searchParams.get("view") === "workload") {
          const response = await route.fetch();
          const data = await response.json();
          headers.get(data.campus).offerings.push(...data.offerings);
          return route.fulfill({ response, json: data });
        }
        if (url.searchParams.get("view") === "history") {
          assert.deepEqual([...url.searchParams.keys()].sort(), [
            "campus",
            "career",
            "page",
            "view",
          ]);
          historyRequests.push(url.searchParams.get("campus"));
          if (outage) return route.fulfill({ status: 503, json: {} });
          if (custom)
            return route.fulfill({
              json: publicHistory(headers.get(url.searchParams.get("campus"))),
            });
        }
        // Assign a college to the synthetic major only. The actual public catalog,
        // eligibility pipeline, worker and UI are otherwise unchanged.
        if (url.searchParams.get("view") === "tree") {
          const response = await route.fetch();
          const json = await response.json();
          const program = (json.tree ?? json).program;
          assert.equal(program?.code, scenario.code);
          program.college = "Business";
          return route.fulfill({ response, json });
        }
        return route.continue();
      }
      if (path.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(base + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill(scenario.code);
    await page.locator("#ref-program-" + scenario.program).click();
    const preview = button(t("Preview schedule", "生成排课预览"));
    await preview.waitFor();
    const external = width === 768 || width === 1024;
    const campusTest = !limit && (external || width === 320 || width === 360);
    const choice = (name) => page.getByRole("combobox", { name, exact: true });
    const choose = async (name, value) => {
      await choice(name).press("Enter");
      await page.locator('[data-choice-value="' + value + '"]').click();
    };
    const entry = t("Application path", "申请身份");
    const effective = t("Specialization takes effect", "专业方向生效时间");
    const across = t("Columbus courses before the move", "转校前的主校课程");
    if (custom || campusTest) {
      assert.equal(await choice(entry).count(), 1, "No entry path selector");
      assert.equal(await choice(across).count(), 0);
      await choose(entry, external ? "external_transfer" : "current_osu");
      await choose(effective, "1288");
      if (campusTest) {
        await choose(t("Starting campus", "开始排课时的校区"), "MNS");
        assert.equal(await choice(across).count(), 0);
        await choose(t("Move to Columbus", "从何时转到主校"), "1288");
        await choose(across, "no_col");
        await page.locator('[data-visit-mode="no_col"]').waitFor();
        await choose(across, "no_travel");
        await page.locator('[data-visit-mode="no_travel"]').waitFor();
        await choose(across, "compare");
        assert.match(
          await page.locator('[data-visit-mode="compare"]').innerText(),
          /approval|批准/,
        );
        assert.equal(
          await page
            .getByRole("checkbox", {
              name: /My campus change has been approved|我已获准转到主校/,
            })
            .isChecked(),
          false,
        );
      }
    }
    const soft = page.getByRole("spinbutton", {
      name: t("Preferred credits per term", "每学期希望不超过"),
      exact: true,
    });
    if (custom) {
      const toggle = page.locator("[data-study-preference] summary");
      assert.equal(
        await toggle.count(),
        1,
        "Missing optional workload preference",
      );
      await toggle.press("Enter");
      await soft.fill("19");
      assert.equal(await soft.getAttribute("aria-invalid"), "true");
      assert.ok(await preview.isDisabled());
      await soft.fill("10");
      assert.equal(await soft.getAttribute("aria-invalid"), "false");
    }
    await preview.click();
    if (offline) {
      await page
        .getByRole("alert")
        .filter({ hasText: /catalog|目录|local search|计算/ })
        .first()
        .waitFor();
      assert.equal(await page.locator("[data-study-assessment]").count(), 0);
      offline = false;
      await preview.click();
    }
    const root = page.locator("[data-study-overview]");
    const assessment = page.locator("[data-study-assessment]");
    const restored = async () => {
      await page
        .locator("[data-study-restored][data-study-reused]")
        .waitFor({ timeout: 60000 });
      assert.equal(
        await page.evaluate(() => window.sandboxProbe.solves),
        0,
        "Reopening verified results should not re-run the solver",
      );
    };
    await studyTab(page, "terms").catch(async (error) => {
      console.error(
        "Preview failure",
        errors,
        await page.getByRole("alert").allTextContents(),
      );
      throw error;
    });
    if (limit) assert.equal(await root.count(), Number(hasBudget));
    else {
      await root.waitFor();
      assert(
        (await page.evaluate(() => window.sandboxProbe.solves)) > 0,
        "The observer must count the original solve",
      );
    }
    await studyTab(page, "checks");
    assert.equal(
      await assessment.count(),
      1,
      "Missing scoped assessment in Checks",
    );
    const shot = async (label, el = assessment) => {
      await el.evaluate((e) =>
        e.scrollIntoView({ block: "start", behavior: "instant" }),
      );
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + width + "-" + label + ".png",
          animations: "disabled",
        });
    };
    if (!limit) {
      const state = assessment.locator("[data-risk-state]");
      assert.equal(
        await state.count(),
        1,
        "Missing automatic course impact analysis",
      );
      await assessment.locator('[data-risk-state="ready"]').waitFor();
      const roots = assessment.locator("[data-study-risk]");
      const size = await roots.count();
      assert.ok(size > 0 && size <= 3);
      const auto = await page.evaluate(() => window.sandboxProbe.auto);
      assert.equal(auto.length, 1);
      assert.ok(auto[0] > 0 && auto[0] <= 1500);
    }
    await shot(limit ?? "assessment");
    assert.doesNotMatch(
      await assessment.innerText(),
      /(?:^|\s)0 (?:checks|条检查)|(?:^|\s)1 candidate terms/,
    );
    if (!limit) {
      assert.ok(historyRequests.length > 0, "Missing public history request");
      const warning = page.locator("[data-study-history-outage]");
      if (outage) {
        await warning.waitFor();
        assert.match(
          await warning.innerText(),
          /历史资料暂不可用|historical records are temporarily unavailable/i,
        );
        await shot("history-outage", warning);
      }
      if (custom) {
        assert.equal(await warning.count(), 0);
        const first = page
          .locator("[data-study-course] [data-study-history]")
          .first();
        await findStudyItem(page, first);
        assert.match(await first.innerText(), /2.*3|3.*2/);
        const row = first.locator("xpath=ancestor::button[1]");
        await row.press("Enter");
        const details = page
          .getByRole("dialog")
          .locator("[data-history-record]");
        await details.waitFor();
        assert.equal(
          await details.locator('[data-history-state="unknown"]').count(),
          1,
        );
        assert.equal(
          await details.locator('[data-history-state="offered"]').count(),
          2,
        );
        assert.match(await details.innerText(), /20\d\d-\d\d-\d\d/);
        assert.doesNotMatch(
          await details.innerText(),
          /概率|probability|[0-9]%|0\/3/i,
        );
        await shot("history", details.locator("xpath=ancestor::section[1]"));
        await page
          .getByRole("dialog")
          .locator("[data-risk-lost]")
          .press("Enter");
        await page
          .locator('[data-risk-result="lostOffering"][data-risk-manual]')
          .waitFor({ timeout: 45000 });
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        assert.ok(await row.evaluate((el) => el === document.activeElement));
      }
      console.log(
        "History",
        width,
        locale,
        outage ? "503" : custom ? "synthetic 2/3" : "sandbox",
        historyRequests.length,
        "requests",
      );
    }
    if (!limit) {
      await studyTab(page, "checks");
      const guidance = page.locator("[data-entry-guidance]");
      const now = guidance.locator(
        '[data-entry-group="relevantNow"] [data-entry-id]',
      );
      await now.first().waitFor();
      if (custom || campusTest) {
        assert.equal(
          await now.first().getAttribute("data-entry-id"),
          external ? "fisher-transfer" : "fisher-current",
        );
        await shot("entry", guidance);
        if (campusTest) {
          await expandSettings(page);
          await choice(across).evaluate((e) =>
            e.scrollIntoView({ block: "center", behavior: "instant" }),
          );
          if (out)
            await page.screenshot({
              path: out + "/" + locale + width + "-campus-settings.png",
              animations: "disabled",
            });
          if (!external) {
            const campus = guidance.getByRole("button", {
              name: /Review campus and registration rules|查看校区与注册限制/,
            });
            await campus.press("Enter");
            await page.waitForFunction(() =>
              document.activeElement?.id.endsWith("campus"),
            );
            await shot("campus", page.locator("[data-campus-transfer]"));
          }
          await page.locator("[data-study-saved]").waitFor();
          await page.reload({ waitUntil: "domcontentloaded" });
          await restored();
          await expandSettings(page);
          await page.locator('[data-visit-mode="compare"]').waitFor();
          assert.match(await choice(effective).innerText(), /2028/);
          await studyTab(page, "terms");
          await root.waitFor();
          await studyTab(page, "checks");
          assert.equal(
            await now.first().getAttribute("data-entry-id"),
            external ? "fisher-transfer" : "fisher-current",
          );
        }
      } else {
        for (const id of ["entry-current_osu", "entry-external_transfer"])
          assert.equal(
            await guidance.locator('[data-entry-id="' + id + '"]').count(),
            1,
          );
      }
    }
    if (custom) {
      const excess = page.locator("[data-study-above-preference]").first();
      await findStudyItem(page, excess);
      await excess.waitFor();
      await shot("preferred", excess.locator("xpath=ancestor::section[1]"));
      assert.match(await excess.innerText(), /over preference|超过偏好/);
      await page.locator("[data-study-saved]").waitFor();
      await page.reload({ waitUntil: "domcontentloaded" });
      await restored();
      await findStudyItem(page, excess);
      await excess.waitFor();
      await expandSettings(page);
      assert(await soft.isVisible(), "workload disclosure restored");
      assert.equal(await soft.inputValue(), "10");
      assert.match(await choice(entry).innerText(), /Current|在校/);
      assert.match(await choice(effective).innerText(), /2028/);
      if (out) {
        await soft.evaluate((e) =>
          e.scrollIntoView({ block: "center", behavior: "instant" }),
        );
        await page.screenshot({
          path: out + "/" + locale + width + "-settings.png",
          animations: "disabled",
        });
      }
      assert.equal(
        await page
          .getByRole("spinbutton", {
            name: t("Credits per term, max", "每学期学分上限"),
            exact: true,
          })
          .inputValue(),
        "18",
      );
    }
    await studyTab(page, "checks");
    if (limit) {
      const key =
        limit === "time"
          ? t("Time limit", "时间上限")
          : t("Node limit", "节点上限");
      assert.ok((await assessment.innerText()).includes(key));
      assert.doesNotMatch(
        await assessment.innerText(),
        /No solution|无解|一定延毕/,
      );
    } else {
      const trigger = assessment.locator("[data-review-toggle]");
      await trigger.press("Enter");
      assert.equal(await trigger.getAttribute("aria-expanded"), "true");
      const center = assessment.locator("[data-review-center]");
      await center.waitFor();
      await center.locator("[data-review-critical]").press("Space");
      assert.equal(
        await center
          .locator("[data-review-critical]")
          .getAttribute("aria-pressed"),
        "true",
      );
      await center.locator("[data-review-critical]").press("Space");
      // The schedule restores before background probes are ready.
      await center.locator("[data-review-risk-term]").first().waitFor();
      const filter = center.locator("[data-review-filter]");
      await filter.selectOption({ index: 1 });
      const firstTerm = await filter.inputValue();
      assert.ok(firstTerm);
      for (const value of await center
        .locator("[data-review-risk-term]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.dataset.reviewRiskTerm),
        ))
        assert.equal(value, firstTerm);
      await filter.selectOption("");
      assert.ok((await center.locator("[data-review-risk-term]").count()) > 0);
      await shot("checks", center);
      const course = center.locator("[data-review-course]").first();
      const code = await course.getAttribute("data-review-course");
      await course.press("Enter");
      await page.waitForFunction(
        (code) =>
          document.activeElement?.getAttribute("data-study-course") === code,
        code,
      );
      await page.keyboard.press("Escape");
      await center.locator("[data-review-course]:focus").waitFor();
      assert.ok(await course.evaluate((e) => document.activeElement === e));
      await trigger.press("Space");
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      await assessment.locator('[data-risk-state="ready"]').waitFor();
      const timing = assessment.locator("[data-review-timing]");
      assert.ok(
        await timing
          .locator(":scope > span:last-child")
          .evaluate(
            (el) =>
              el.clientHeight <=
              parseFloat(getComputedStyle(el).lineHeight) + 1,
          ),
        "Compare label must fit one line",
      );
      const requested = await timing.locator("strong").innerText();
      await timing.press("Enter");
      const sheet = page.getByRole("dialog");
      await sheet.locator("[data-study-defer]").first().waitFor();
      const requestedButton = sheet
        .locator("[data-study-defer]")
        .filter({ hasText: requested });
      assert.equal(await requestedButton.count(), 1);
      await page.waitForFunction(
        (code) =>
          document.activeElement?.hasAttribute("data-study-defer") &&
          document.activeElement.innerText.includes(code),
        requested,
        { timeout: 3000 },
      );
      const picked = requestedButton.locator("xpath=ancestor::li[1]");
      const missed = picked.locator("[data-risk-missed]");
      await missed.waitFor();
      if (custom)
        assert.ok(
          (await sheet.locator("[data-study-history]").count()) > 0,
          "Course timing lacks seasonal evidence",
        );
      const checkWidth = async () =>
        assert.ok(
          await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
      await checkWidth();
      if (custom) {
        const result = picked.locator("[data-risk-result]");
        await page.evaluate(() => (window.sandboxProbe.fault = "fail"));
        await missed.press("Enter");
        const retry = picked.locator("[data-risk-retry]");
        await retry.waitFor();
        await retry.press("Enter");
        await picked
          .locator('[data-risk-result="missed"][data-risk-manual]')
          .waitFor({ timeout: 45000 });
        assert.ok((await result.locator("[data-risk-windows]").count()) > 0);
        assert.doesNotMatch(
          await result.innerText(),
          /null|undefined|必然延毕|will graduate/i,
        );
        await picked.locator("[data-risk-extend]").press("Enter");
        await picked
          .locator('[data-risk-extended="true"]')
          .waitFor({ timeout: 45000 });
        await requestedButton.press("Enter");
        await picked
          .locator('[data-risk-result="excludeTerm"]')
          .waitFor({ timeout: 45000 });
        assert.deepEqual(
          (await page.evaluate(() => window.sandboxProbe.manual)).slice(-4),
          [
            { event: "missed", extend: false },
            { event: "missed", extend: false },
            { event: "missed", extend: true },
            { event: "excludeTerm", extend: false },
          ],
        );
        const stress = process.env.PLANNING_RISK_STRESS === "1";
        const samples = [];
        for (let cycle = 0; cycle < (stress ? 35 : 1); cycle++) {
          await page.evaluate(() => (window.sandboxProbe.fault = "hold"));
          await missed.press("Enter");
          const cancel = picked.locator("[data-risk-cancel]");
          await cancel.evaluate((button) => {
            const row = button.closest("li");
            window.cancelTime = null;
            button.addEventListener(
              "click",
              () => {
                const start = performance.now();
                const watch = new MutationObserver(() => {
                  if (
                    button.isConnected ||
                    !row.querySelector("[data-risk-missed]:enabled")
                  )
                    return;
                  watch.disconnect();
                  window.cancelTime = performance.now() - start;
                });
                watch.observe(row, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                });
              },
              { once: true, capture: true },
            );
          });
          await cancel.press("Enter");
          await missed.waitFor();
          await page.waitForFunction(
            () => typeof window.cancelTime === "number",
          );
          const delta = await page.evaluate(() => window.cancelTime);
          samples.push(delta);
          console.log(
            "Cancel to interactive",
            width,
            locale,
            cycle + 1,
            delta,
            "ms",
          );
          assert.ok(delta >= 0 && delta <= 200);
          await page.evaluate(() => window.finishProbe());
          assert.equal(await retry.count(), 0);
          assert.equal(
            await result.getAttribute("data-risk-result"),
            "excludeTerm",
          );
        }
        if (stress) {
          const measured = samples.slice(5).sort((a, b) => a - b);
          assert.equal(measured.length, 30);
          console.log(
            "PASS timing",
            JSON.stringify({
              width,
              locale,
              warmup: samples.slice(0, 5),
              measurements: samples.slice(5),
              p50: measured[14],
              p95: measured[28],
              max: measured[29],
            }),
          );
        }
        await result.evaluate((el) =>
          el.scrollIntoView({ block: "center", behavior: "instant" }),
        );
        await checkWidth();
      }
      if (out)
        await page.screenshot({
          path: out + "/" + locale + width + "-timing.png",
          animations: "disabled",
        });
      if (custom) {
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        await missed.evaluate((el) =>
          el.scrollIntoView({ block: "center", behavior: "instant" }),
        );
        await checkWidth();
        assert.ok(
          await sheet
            .locator('[data-slot="sheet-description"]')
            .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
          "200% text must keep the timing distinction visible",
        );
        assert.ok(
          await missed.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth
            );
          }),
        );
        if (out)
          await page.screenshot({
            path: out + "/" + locale + width + "-text200.png",
            animations: "disabled",
          });
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
        });
        // Chromium pinch zoom, distinct from the 200% text-only check.
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send("Emulation.setPageScaleFactor", {
            pageScaleFactor: 2,
          });
          await page.waitForFunction(() => visualViewport.scale === 2);
          await missed.evaluate((el) =>
            el.scrollIntoView({
              block: "center",
              inline: "center",
              behavior: "instant",
            }),
          );
          await checkWidth();
          const visible = await missed.evaluate((el) => {
            const b = el.getBoundingClientRect(),
              v = visualViewport;
            return (
              b.top < v.offsetTop + v.height &&
              b.bottom > v.offsetTop &&
              b.left < v.offsetLeft + v.width &&
              b.right > v.offsetLeft
            );
          });
          assert.ok(
            visible,
            "The timing action must stay reachable at 200% zoom",
          );
          if (out)
            await page.screenshot({
              path: out + "/" + locale + width + "-zoom200.png",
              animations: "disabled",
            });
        } finally {
          await cdp.send("Emulation.setPageScaleFactor", {
            pageScaleFactor: 1,
          });
          await cdp.detach();
        }
        const move = picked.getByRole("combobox");
        await move.selectOption({ index: 1 });
        await picked
          .getByRole("button", { name: /Test move|试算换期/ })
          .press("Enter");
        await picked
          .locator('[data-risk-result="forceTerm"]')
          .waitFor({ timeout: 45000 });
      }
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.hasAttribute("data-review-timing"),
      );
      if (custom) {
        const target = page
          .locator(
            '[data-study-course="' + requested + '"] [data-course-evidence]',
          )
          .first();
        await findStudyItem(page, target);
        await target.press("Enter");
        await sheet.locator("[data-course-risk]").waitFor();
        assert.equal(
          await sheet
            .locator("[data-risk-result]")
            .getAttribute("data-risk-result"),
          "forceTerm",
        );
        await sheet
          .locator("[data-course-risk]")
          .evaluate((el) =>
            el.scrollIntoView({ block: "center", behavior: "instant" }),
          );
        await checkWidth();
        if (out)
          await page.screenshot({
            path: out + "/" + locale + width + "-course-risk.png",
            animations: "disabled",
          });
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        assert.equal(
          await target.evaluate((el) => el === document.activeElement),
          true,
        );
      }
      await studyTab(page, "terms");
      const ledger = page.locator("[data-credit-ledger]");
      await ledger.press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /Estimated|预估|预计/);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.hasAttribute("data-credit-ledger"),
      );
    }
    if (custom) {
      await studyTab(page, "compare");
      const board = page
        .locator("[data-study-comparison]")
        .filter({ has: page.locator("[data-compare-start]") });
      assert.equal(
        await board.count(),
        1,
        "Missing schedule comparison workspace",
      );
      const before = await page.evaluate(
        (key) => localStorage.getItem(key),
        PLAN_STORAGE_KEY,
      );
      const courseList = async () => {
        const previous = await page
          .locator('[data-study-tab][aria-selected="true"]')
          .getAttribute("data-study-tab");
        const pages = await readStudyTerms(page, (semester) =>
          semester
            .locator("[data-study-course]")
            .evaluateAll((rows) =>
              rows.map((r) => [
                r.closest("section")?.id.slice(-4),
                r.dataset.studyCourse,
              ]),
            ),
        );
        await studyTab(page, previous);
        assert(pages.flat().length);
        return pages.flat();
      };
      const primary = await courseList();
      await page.evaluate(() => (window.sandboxProbe.fault = "compare"));
      await board.locator("[data-compare-start]").press("Enter");
      await board
        .getByRole("button", { name: t("Retry", "重试"), exact: true })
        .waitFor();
      assert.deepEqual(await courseList(), primary);
      await board.locator("[data-compare-start]").press("Enter");
      const options = board.locator("[data-study-option]");
      await options.first().waitFor({ timeout: 45000 });
      console.log("Portfolio options", await options.count());
      assert.ok(
        (await options.count()) >= 2,
        "The public catalog should expose different assignments",
      );
      assert.doesNotMatch(
        await board.innerText(),
        /undefined|null|最优|best route|0 个工作日|0 workdays/i,
      );
      await shot("comparison", board);
      const alternate = board
        .locator('[data-study-option][aria-pressed="false"]')
        .first();
      const scenario = await alternate.getAttribute("data-study-option");
      await alternate.press("Enter");
      const active = board.locator('[data-study-option][aria-pressed="true"]');
      await page.waitForFunction(
        (id) =>
          document
            .querySelector('[data-study-option][aria-pressed="true"]')
            ?.getAttribute("data-study-option") === id,
        scenario,
      );
      const chosen = await courseList();
      assert.notDeepEqual(chosen, primary);
      await board.locator("[data-lock-toggle]").press("Enter");
      const picks = board.locator("[data-lock-course]");
      const first = await picks.inputValue();
      assert.ok(first);
      await board.locator("[data-lock-kind]").selectOption("term");
      await board.locator("[data-lock-try]").press("Enter");
      const lock = board.locator('[data-active-lock="term"]');
      await lock.waitFor({ timeout: 45000 });
      assert.ok((await lock.innerText()).includes(first));
      await shot("locked", board);
      const lockedTag = page.locator(
        '[data-study-course="' + first + '"] [data-study-locked="term"]',
      );
      await findStudyItem(page, lockedTag);
      assert.match(await lockedTag.innerText(), /Term locked|学期已锁/);
      const electives = page
        .locator("[data-study-course]")
        .getByRole("button", { name: /Alternatives for |的备选课/ })
        .first();
      await findStudyItem(page, electives);
      await electives.press("Enter");
      const picker = page.getByRole("dialog");
      await picker
        .locator('[data-study-choice][aria-pressed="false"]:enabled')
        .first()
        .press("Enter");
      const summary = picker.locator("[data-study-choice-diff]");
      await summary.waitFor();
      assert.match(await summary.innerText(), /Estimated change|预计变化/);
      assert.match(await summary.innerText(), /sections|班次/i);
      await shot("elective", summary);
      await page.keyboard.press("Escape");
      await picker.waitFor({ state: "hidden" });
      const edited = await courseList();
      await button(t("Switch to Chinese", "切换到英文")).press("Enter");
      await page.locator("[data-study-export]").press("Enter");
      const sheet = page.getByRole("dialog");
      await sheet.getByText("JSON", { exact: true }).click();
      await sheet.locator("pre").waitFor();
      assert.ok((await sheet.locator("pre").innerText()).includes(first));
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      assert.deepEqual(await courseList(), edited);
      await context.grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: base,
      });
      await studyTab(page, "checks");
      const advisor = page.locator("[data-study-explanation]");
      const toggle = advisor.locator("summary").first();
      await toggle.press("Enter");
      const questions = advisor.locator("[data-advisor-questions]");
      const expected = await questions.inputValue();
      assert.ok(expected.trim().length > 0);
      assert.doesNotMatch(
        expected,
        /\bGPA\b|private-|course-atlas:|@|\b\d{7,}\b/i,
      );
      await advisor.locator("[data-advisor-copy]").press("Enter");
      await advisor
        .locator('[data-advisor-status][data-copy-state="copied"]')
        .waitFor();
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        expected,
      );
      await shot("advisor", advisor);
      await toggle.press("Enter");
      assert.deepEqual(await courseList(), edited);
      await context.clearPermissions();
      console.log("PASS advisor copy after language switch", width, locale);
      await button(t("切换到英文", "Switch to Chinese")).press("Enter");
      await studyTab(page, "compare");
      await board.locator("[data-lock-toggle]").press("Enter");
      await lock.waitFor();
      await board.locator("[data-comparison-undo]").press("Enter");
      await lock.waitFor({ state: "detached", timeout: 45000 });
      assert.deepEqual(await courseList(), chosen);
      assert.equal(await active.getAttribute("data-study-option"), scenario);
      assert.equal(
        await page.evaluate(
          (key) => localStorage.getItem(key),
          PLAN_STORAGE_KEY,
        ),
        before,
        "Preview must not write the saved plan",
      );
      await page.locator("[data-study-saved]").waitFor();
      await page.reload({ waitUntil: "domcontentloaded" });
      await restored();
      await studyTab(page, "compare");
      await active.waitFor({ timeout: 60000 });
      assert.equal(await active.getAttribute("data-study-option"), scenario);
      assert.deepEqual(await courseList(), chosen);
      const comparisonRow = alternate.locator("xpath=ancestor::li[1]");
      await comparisonRow.locator("summary").press("Enter");
      const piece = comparisonRow.getByRole("checkbox").first();
      await piece.press("Space");
      assert.ok(await piece.isChecked());
      const pieceText = await piece.locator("xpath=parent::label").innerText();
      const adopted = pieceText.split(" · ")[0];
      await shot("changes", comparisonRow);
      await comparisonRow.locator("[data-adopt-selection]").press("Enter");
      await board.locator("[data-comparison-undo]").waitFor({ timeout: 45000 });
      await board.locator("[data-lock-toggle]").press("Enter");
      const partial = board.locator('[data-active-lock="place"]');
      await partial.waitFor({ timeout: 45000 });
      assert.match(await partial.innerText(), new RegExp(adopted));
      await board.locator("[data-comparison-undo]").press("Enter");
      await partial.waitFor({ state: "detached" });
      assert.deepEqual(await courseList(), chosen);
      const popup = context.waitForEvent("page");
      await page.evaluate(() => {
        window.open(location.href, "_blank");
      });
      const peer = await popup;
      peer.setDefaultTimeout(45000);
      await peer.locator("[data-study-restored]").waitFor();
      await expandSettings(peer);
      await peer
        .getByRole("spinbutton", {
          name: t("Preferred credits per term", "每学期希望不超过"),
          exact: true,
        })
        .fill("11");
      const conflict = page.locator("[data-study-conflict]");
      await conflict.waitFor();
      assert.ok(
        await board.locator("[data-lock-toggle]").isDisabled(),
        "Conflicting tabs cannot alter locks",
      );
      assert.deepEqual(await courseList(), chosen);
      await shot("conflict", conflict);
      await page.locator("[data-study-export]").press("Enter");
      await sheet.getByText("JSON", { exact: true }).click();
      await sheet.locator("pre").waitFor();
      assert.ok((await sheet.locator("pre").innerText()).includes(first));
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      await peer.close();
      await conflict.getByRole("button").press("Enter");
      await conflict.waitFor({ state: "hidden" });
      await studyTab(page, "terms");
      await root.waitFor({ timeout: 60000 });
      await expandSettings(page);
      assert.equal(await soft.inputValue(), "11");
      console.log("PASS multi-tab conflict and reload", locale, width);
      console.log(
        "PASS comparison, preview-only undo and reopen",
        locale,
        width,
      );
    }
    assert.deepEqual(errors, []);
    console.log("PASS", width, locale, limit ?? "review and ledger");
  } finally {
    await context.close();
  }
}
try {
  console.log("Chromium", browser.version());
  for (const args of [
    [390, "en", "nodes"],
    [1440, "zh", "time"],
    [390, "zh"],
    [1440, "en"],
    [320, "en"],
    [360, "zh"],
    [768, "en"],
    [1024, "zh"],
    [1536, "en"],
  ])
    await exercise(...args);
} finally {
  await browser.close();
}
