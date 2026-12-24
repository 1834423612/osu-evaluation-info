import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3000",
);
const out = resolve(
  process.env.PLANNING_SCREENSHOT_DIR ??
    resolve(tmpdir(), "planning-report-guide"),
);
await mkdir(out, { recursive: true });

// The two identical report types must remain individually removable. The
// manual reference is distinct from the student's private manual course.
function syntheticPlan() {
  const plan = emptyPlan();
  const term = "Autumn2026";
  plan.schedule.terms.push(term);
  for (const [id, source, auditMode] of [
    ["student", "student-plan", "unknown"],
    ["official-a", "expanded-audit", "official"],
    ["official-b", "expanded-audit", "official"],
    ["planned", "standard-audit", "planned"],
    ["manual", "manual", "unknown"],
    ["unlabelled", "compact-audit", "unknown"],
    ["reference", "manual", "unknown"],
    ["transfer", "student-plan", "unknown"],
  ]) {
    plan.documents.push({
      id,
      source,
      auditMode,
      pdfOrigin: "export",
      catalogTerm: term,
      ...(id === "transfer" && { transferTranscript: true }),
    });
  }
  for (const [documentId, number] of [
    ["student", "1101"],
    ["official-a", "2102"],
    ["official-b", "2103"],
    ["planned", "3104"],
    ["manual", "4105"],
    ["unlabelled", "5106"],
  ]) {
    const posted = documentId.startsWith("official");
    plan.semesters.push({
      documentId,
      term,
      reportedCredits: null,
      courses: [
        {
          id: "fixture-" + documentId,
          documentId,
          subject: "CSE",
          number,
          title: "Private specimen title",
          kind: "course",
          evidenceRole: "observation",
          page: null,
          credits: 3,
          status: posted ? "failed" : "planned",
          ...(posted && { bdpGrade: "UEN" }),
          ...(documentId === "manual" && {
            personalResult: { term, hours: 3, grade: "B+" },
          }),
        },
      ],
    });
  }
  for (const documentId of ["planned", "reference"]) {
    plan.programs.push({
      id: "program-" + documentId,
      documentId,
      code: documentId === "planned" ? "TEST-BS" : "SAMPLE-BS",
      title: "Synthetic program",
      declaration: "unknown",
      appliedVersion: "AU2026",
      catalogTerm: term,
      remainingCredits: null,
      ...(documentId === "reference" && {
        reference: {
          programId: 1,
          versionId: 2,
          edition: "20261201-r01",
          treeId: "1.1234567890abcdef1234",
          label: "AU2026",
          state: "published",
        },
      }),
    });
  }
  plan.requirements.push({
    id: "fixture-rule",
    documentId: "planned",
    programId: "program-planned",
    parentId: null,
    title: "Private specimen rule",
    kind: "courses",
    minimumCourses: 1,
    minimumCredits: null,
    alternatives: [],
    page: 1,
  });
  plan.allocations.push({
    courseId: "fixture-planned",
    requirementId: "fixture-rule",
    confirmed: true,
  });
  return planSchema.parse(plan);
}
const plan = syntheticPlan();
const privateValues =
  /Private specimen|\bUEN\b|(?:^|[^\w+$/-]|%22|%27|%3d|%20)B(?:\+|%2b)(?![\w+$/-])|personalResult|bdpGrade|fixture-(?:official|manual|student|planned)/i;

// Match grade values, including form encoding. A short sequence inside
// an opaque string is not a grade. Never exempt a host or allow a POST.
for (const value of [
  '{"grade":"B+"}',
  "grade=B%2B&other=1",
  "%22B%2B%22",
  "B+",
  "成绩 B+",
  "personalResult",
  "bdpGrade",
  "Private specimen",
  "fixture-official",
]) {
  assert.match(value, privateValues);
}
assert.doesNotMatch("sample7b+token64", privateValues);

async function isolate(context, locale, errors) {
  await context.addInitScript(
    ({ origin, key, plan, locale }) => {
      if (location.origin !== origin || window !== window.top) return;
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify(plan));
      Object.defineProperty(navigator, "doNotTrack", {
        value: "1",
        configurable: true,
      });
    },
    { origin: base.origin, key: PLAN_STORAGE_KEY, plan, locale },
  );
  // Next dev waits for its local HMR socket before enabling the workspace.
  await context.routeWebSocket(
    (u) =>
      !(
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
        u.host === base.host &&
        u.pathname.startsWith("/_next/")
      ),
    (socket) => socket.close(),
  );
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (
      privateValues.test(
        url.pathname + JSON.stringify([...url.searchParams]),
      ) ||
      privateValues.test(request.postData() ?? "")
    ) {
      errors.push(
        "Unexpected private data in " + request.method() + " request",
      );
      return route.abort();
    }
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname === "/api/auth/get-session")
      return route.fulfill({ json: null });
    if (url.pathname === "/api/account/access")
      return route.fulfill({
        json: {
          admin: false,
          development: false,
          accountId: null,
          expiresAt: null,
        },
      });
    if (
      url.pathname.startsWith("/api/") ||
      /^\/(?:_vercel|ingest)\//.test(url.pathname) ||
      !["GET", "HEAD"].includes(request.method())
    ) {
      return route.fulfill({
        status: 503,
        json: { error: "Isolated report guide fixture" },
      });
    }
    return route.continue();
  });
}

// A clipped illustration can pass a page-wide overflow check. Include the
// focus outline and check each clipping ancestor, including the preview.
function targetFits(el) {
  const r = el.getBoundingClientRect(),
    style = getComputedStyle(el);
  const pad = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    const clip = getComputedStyle(parent),
      box = parent.getBoundingClientRect();
    if (
      clip.overflowX !== "visible" &&
      (r.left - pad < box.left - 1 || r.right + pad > box.right + 1)
    )
      return false;
    if (
      clip.overflowY !== "visible" &&
      (r.top - pad < box.top - 1 || r.bottom + pad > box.bottom + 1)
    )
      return false;
  }
  return r.width > 0 && r.height > 0;
}

// Measure the painted bar, not an internal elapsed-time state. Filling a
// whole segment only on a step change would miss these intermediate values.
function progressOf(step) {
  return step
    .locator("[data-demo-fill]")
    .evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
}

async function checkPlayback(page, player, demoState, screenshot) {
  const toggle = player.locator("[data-demo-toggle]");
  const step = player.locator('[data-demo-step="1"]');
  const progress = () => progressOf(step);
  const pointer = player.locator("[data-demo-pointer]");
  const point = () =>
    pointer.evaluate((el) => {
      const { x, y } = el.getBoundingClientRect();
      const box = el.closest("[data-export-demo]").getBoundingClientRect();
      return [x - box.x, y - box.y];
    });
  await toggle.press("Enter");
  await demoState("official", 1, true);
  await page.waitForTimeout(200);
  const [x, y] = await point();
  await page.waitForTimeout(300);
  const first = await progress();
  assert.ok(
    await step.locator("[data-demo-fill]").isVisible(),
    "the current step needs a continuous progress bar",
  );
  assert.ok(
    await player
      .locator("[data-demo-trail]")
      .evaluate((path) => path.getTotalLength() > 1),
    "a visible trail follows the pointer",
  );
  await page.waitForTimeout(200);
  const [nextX, nextY] = await point();
  await page.waitForTimeout(200);
  const second = await progress();
  await page.waitForFunction(
    () => {
      const ring = document.querySelector("[data-demo-ring]");
      return ring && parseFloat(getComputedStyle(ring).opacity) > 0.05;
    },
    undefined,
    { timeout: 1500 },
  );
  assert.ok(
    first > 0 && second > first && second < 1,
    "step progress must grow between 500 and 900 ms",
  );
  assert.ok(
    Math.hypot(nextX - x, nextY - y) > 1,
    "the pointer should travel during playback",
  );
  await toggle.click();
  await demoState("official", 1);
  const paused = await progress();
  await screenshot("paused");
  await page.waitForTimeout(4000);
  await demoState("official", 1);
  assert.ok(
    Math.abs((await progress()) - paused) < 0.02,
    "pause freezes the current segment",
  );
  await toggle.click();
  await demoState("official", 1, true);
  assert.ok(
    (await progress()) >= paused - 0.02,
    "resume must not restart the segment",
  );
  await page.waitForTimeout(420);
  assert.ok((await progress()) > paused, "the resumed segment keeps filling");
  await demoState("official", 2, true);
  assert.ok((await progress()) > 0.99, "the previous step is now full");
}

async function checkSeekAndReplay(page, player, demoState) {
  const steps = player.locator("[data-demo-step]");
  const lastStep = await steps.count();
  const segment = steps.last();
  const toggle = player.locator("[data-demo-toggle]");
  const start = await steps.first().boundingBox(),
    end = await segment.boundingBox();
  assert.ok(start && end);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
  await demoState("official", lastStep);
  await page.waitForTimeout(150);
  const paused = await progressOf(segment);
  assert.ok(paused > 0.25 && paused < 0.75, "drag seeks within the last step");
  await page.waitForTimeout(430);
  assert.ok(
    Math.abs((await progressOf(segment)) - paused) < 0.02,
    "seeking while paused must not start playback",
  );
  await toggle.click();
  await demoState("official", lastStep, true);
  await demoState("official", lastStep);
  assert.ok(
    (await progressOf(segment)) > 0.99,
    "the final step must play to the end",
  );
  assert.match(await toggle.innerText(), /Replay|重播/i);
  await toggle.click();
  await demoState("official", 1, true);
  await page.waitForTimeout(150);
  assert.ok(
    (await progressOf(steps.first())) < 0.25,
    "replay restarts at the beginning",
  );
  await steps.nth(1).click();
  await demoState("official", 2);
}

async function check(context, width, locale, reduced) {
  const errors = [];
  await isolate(context, locale, errors);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  const screenshot = (state) =>
    page.screenshot({
      path: resolve(out, ["reports", width, locale, state].join("-") + ".png"),
    });
  const saved = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PLAN_STORAGE_KEY,
    );
  const guide = page.locator("[data-report-guide]");
  const sources = page.locator("[data-report-source]");
  const toggleSources = page.locator("[data-source-toggle]");
  const pick = (type) => guide.locator('[data-report-pick="' + type + '"]');
  const demo = (type) => guide.locator('[data-export-demo="' + type + '"]');
  const demoState = (type, step, playing = false) =>
    guide
      .locator(
        '[data-export-demo="' +
          type +
          '"][data-step="' +
          step +
          '"][data-playing="' +
          playing +
          '"]',
      )
      .waitFor();
  async function inspect(scope) {
    const visible = await scope.innerText();
    assert.doesNotMatch(
      visible,
      privateValues,
      "report controls must not expose academic details",
    );
    assert.doesNotMatch(visible, /CSE\s*(?:1101|2102|2103|3104|4105|5106)\b/i);
    assert.ok(
      await scope.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "horizontal overflow at " + width,
    );
    assert.deepEqual(errors, []);
  }
  async function select(type) {
    const button = pick(type);
    await button.click();
    await demoState(type, 1);
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.equal(
      await guide.locator('[data-report-pick][aria-pressed="true"]').count(),
      1,
    );
    await inspect(guide);
  }
  async function upload(type) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator('[data-report-upload="' + type + '"]').click(),
    ]);
    await chooser.setFiles([]);
  }
  await page.goto(new URL("/planning", base).href, {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await page
    .getByRole("button", {
      name: locale === "zh" ? "导入与报告" : "Reports",
      exact: true,
    })
    .click({ timeout: 30000 });
  await guide.waitFor();
  assert.match(await pick("transfer").innerText(), /Imported|已导入/);
  assert.doesNotMatch(await pick("student").innerText(), /· 2/);
  assert.match(await guide.innerText(), /200 pages|200 页/);
  await page.evaluate(() => document.fonts.ready);
  await sources.first().waitFor({ state: "hidden" });
  assert.equal(await toggleSources.getAttribute("aria-expanded"), "false");
  for (const type of ["student", "official", "planned", "transfer"]) {
    await select(type);
    await upload(type);
    const player = demo(type);
    await player.locator("[data-demo-next]").press("Enter");
    await demoState(type, 2);
    await player.locator("[data-demo-prev]").click();
    await demoState(type, 1);
    const target = player.locator("[data-bdp-target]");
    const student = type === "student";
    const transfer = type === "transfer";
    const formats =
      transfer || student ? [] : ["Expanded", "Standard", "Compact"];
    assert.deepEqual(
      await player
        .locator("[data-demo-format]")
        .evaluateAll((buttons) =>
          buttons.map((button) => button.dataset.demoFormat),
        ),
      formats,
    );
    const recommendation = player.getByRole("button", {
      name: locale === "zh" ? /Expanded.*推荐/ : /Expanded.*recommended/i,
    });
    const note = player.locator("[data-format-note]");
    assert.equal(await note.count(), formats.length ? 1 : 0);
    assert.equal(await recommendation.count(), formats.length ? 1 : 0);
    if (formats.length) {
      assert.equal(await recommendation.getAttribute("aria-pressed"), "true");
      assert.match(
        await note.innerText(),
        /Include all constraints.*Standard/s,
      );
    }
    for (const format of transfer
      ? ["Transfers"]
      : student
        ? ["Standard"]
        : formats) {
      if (formats.length) {
        const button = player.locator('[data-demo-format="' + format + '"]');
        await button.press("Enter");
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        assert.equal(await player.locator("[data-demo-format] svg").count(), 1);
        assert.ok(await recommendation.locator("svg").isVisible());
        assert.match(await button.innerText(), new RegExp(format));
        const hint = await note.innerText();
        if (format === "Expanded") {
          assert.match(hint, /Include all constraints.*Standard/s);
          assert.match(await button.innerText(), /备选|options/i);
        } else if (format === "Standard") {
          assert.match(hint, /毕业审核|graduation clearance/i);
          assert.match(await button.innerText(), /申报|program/i);
        } else {
          assert.match(hint, /毕业审核|graduation clearance/i);
          assert.match(await button.innerText(), /进度|progress/i);
        }
        assert.ok(
          await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
      }
      await demoState(type, 1);
      const count = await player.locator("[data-demo-step]").count();
      assert.ok(count >= (transfer ? 4 : student ? 6 : 7));
      for (let i = 1; i <= count; i++) {
        await player.locator('[data-demo-step="' + i + '"]').press("Enter");
        await demoState(type, i);
        assert.ok(
          await target.evaluate(targetFits),
          [width, type, format, i, "clipped target"].join(" "),
        );
        await inspect(player);
        const frame = await player
          .locator("[data-demo-scene]")
          .getAttribute("data-demo-scene");
        if (frame === "scope" || frame === "version")
          assert.equal((await target.innerText()).toLowerCase(), type);
        if (frame === "compact" || frame === "expanded")
          assert.match(await target.innerText(), new RegExp(format));
        if (frame === "privacy") {
          assert.match(await target.innerText(), /Include Grades/);
          assert.match(
            await player.locator("[data-format]").innerText(),
            /Standard/,
          );
          assert.doesNotMatch(
            await player.locator("[data-demo-scene]").innerText(),
            /Compact/,
          );
        }
        if (frame === "details" || frame === "compactDetails") {
          const checkboxes = await target.innerText();
          assert.match(checkboxes, /Show Hidden Courses/);
          assert.equal(
            checkboxes.includes("Graduation Clearance"),
            format === "Standard",
          );
        }
        if (
          ["privacy", "details", "programs", "compactDetails"].includes(frame)
        ) {
          const checks = target.locator("[data-check]");
          assert.equal(
            await checks.count(),
            frame === "compactDetails" ? 3 : 4,
          );
          assert.equal(
            await checks.locator("svg").count(),
            await checks.count(),
          );
        }
        if (frame === "constraints") {
          assert.match(await target.innerText(), /Include all constraints/i);
          assert.doesNotMatch(
            await player.locator("[data-demo-scene]").innerText(),
            /VERSION/,
          );
        }
        if (frame === "programs") {
          assert.match(await target.innerText(), /Include Programs/i);
          assert.match(await target.innerText(), /General Education/);
        }
        if (frame === "transcript")
          assert.match(await target.innerText(), /Print Transcript/);
        if (
          (width === 320 || width === 1440) &&
          (frame === "details" ||
            (frame === "privacy" && format === "Standard") ||
            frame === "transcript" ||
            frame === "constraints") &&
          type !== "planned"
        ) {
          await player.screenshot({
            path: resolve(
              out,
              ["reports", width, locale, frame].join("-") + ".png",
            ),
          });
        }
      }
      assert.equal(await player.locator("[data-demo-next]").isDisabled(), true);
    }
    await player.locator('[data-demo-step="1"]').click();
    await demoState(type, 1);
  }
  await upload("auto");
  await select("official");
  const player = demo("official");
  await player.evaluate((el) =>
    el.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  // Let the floating controls react to the settled scroll position.
  await page.waitForTimeout(550);
  await screenshot("demo");
  for (const button of ["[data-demo-next]", "[data-demo-toggle]"]) {
    assert.ok(
      await player.locator(button).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
      width + " floating UI covers " + button,
    );
  }
  if (reduced) {
    assert.equal(await player.locator("[data-demo-pointer]").count(), 0);
    assert.equal(
      await player
        .locator("[data-demo-fill]")
        .first()
        .evaluate((el) => getComputedStyle(el).display),
      "none",
    );
    assert.equal(
      await page.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
      true,
    );
    await page.waitForTimeout(4000);
    await demoState("official", 1);
    assert.deepEqual(
      await player.evaluate((el) =>
        el
          .getAnimations({ subtree: true })
          .filter(
            (a) =>
              a.playState === "running" &&
              a.effect?.getTiming().iterations === Infinity,
          )
          .map((a) => a.animationName),
      ),
      [],
    );
  } else {
    const toggle = player.locator("[data-demo-toggle]");
    await checkPlayback(page, player, demoState, screenshot);
    await toggle.click();
    await demoState("official", 2);
    await checkSeekAndReplay(page, player, demoState);
    await toggle.click();
    await demoState("official", 2, true);
    await player.locator("[data-demo-next]").click();
    await demoState("official", 3);
    await toggle.click();
    await demoState("official", 3, true);
  }
  // Switching while a timer is live must not advance a fresh guide later.
  for (const type of ["planned", "student", "official", "planned"])
    await pick(type).click();
  await demoState("planned", 1);
  await page.waitForTimeout(4000);
  await demoState("planned", 1);
  await toggleSources.click();
  await sources.first().waitFor();
  assert.equal(await toggleSources.getAttribute("aria-expanded"), "true");
  const types = () =>
    sources.evaluateAll((rows) =>
      rows.map((r) => r.dataset.reportSource).sort(),
    );
  const expected = [
    "manual",
    "official",
    "official",
    "other",
    "planned",
    "reference",
    "student",
    "student",
  ];
  assert.deepEqual(await types(), expected);
  assert.equal(
    await sources.filter({ hasText: /Transfer transcript|转学成绩单/ }).count(),
    1,
  );
  assert.equal(
    await page
      .locator('[data-report-source="manual"] [data-remove-source]')
      .count(),
    0,
  );
  assert.match(
    await page.locator('[data-report-source="planned"]').innerText(),
    /1 requirement|1 项要求/,
  );
  for (const row of await sources.all()) await inspect(row);
  await toggleSources.evaluate((el) =>
    window.scrollBy({
      top: el.getBoundingClientRect().top - innerHeight / 4,
      behavior: "instant",
    }),
  );
  await page.waitForTimeout(350);
  await screenshot("sources");
  await toggleSources.click();
  await sources.first().waitFor({ state: "hidden" });
  await toggleSources.click();
  const remove = page
    .locator('[data-report-source="official"]')
    .filter({ hasText: /#2\b/ })
    .locator("[data-remove-source]");
  const dialog = page.getByRole("dialog");
  const before = await saved();
  await remove.click();
  await dialog.waitFor();
  await dialog.locator("[data-confirm-remove]").click({ trial: true });
  await inspect(dialog);
  assert.match(await dialog.innerText(), /#2\b/);
  await screenshot("confirm");
  await dialog.locator("[data-cancel-remove]").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(
    await saved(),
    before,
    "cancelling must not change private data",
  );
  assert.deepEqual(await types(), expected);
  await remove.click();
  await dialog.locator("[data-confirm-remove]").click();
  await dialog.waitFor({ state: "hidden" });
  await page.waitForFunction(
    (key) => JSON.parse(localStorage.getItem(key)).documents.length === 7,
    PLAN_STORAGE_KEY,
  );
  const after = await saved();
  const removed = before.documents.filter(
    (d) => !after.documents.some((kept) => kept.id === d.id),
  );
  assert.equal(removed.length, 1);
  assert.equal(removed[0].id, "official-a");
  assert.deepEqual(
    after.semesters,
    before.semesters.filter((s) => s.documentId !== removed[0].id),
  );
  assert.deepEqual(after.requirements, plan.requirements);
  assert.deepEqual(after.allocations, plan.allocations);
  const manual = after.semesters.find((s) => s.documentId === "manual");
  assert.equal(manual.courses[0].personalResult.grade, "B+");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-planned-id="fixture-manual"]').waitFor();
  assert.deepEqual((await saved()).documents, after.documents);
  assert.deepEqual(errors, []);
  console.log(
    "PASS report guide",
    width,
    locale,
    reduced ? "reduce" : "motion",
  );
}

const browser = await chromium.launch({ headless: true });
try {
  for (const [width, height, locale, reduced] of [
    [1440, 900, "en", false],
    [768, 1024, "en", true],
    [390, 844, "zh", false],
    [320, 740, "zh", true],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 500,
      serviceWorkers: "block",
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    try {
      await check(context, width, locale, reduced);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
