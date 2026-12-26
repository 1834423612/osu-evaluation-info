import assert from "node:assert/strict";
import {
  reviewBatch,
  reviewCase,
  validateDecision,
} from "../../src/lib/history/review.ts";
import { fixtureResponse, isolate } from "../ui-review/fixtures.mjs";
import { runHistoryScreens } from "./session.browser.mjs";

const source = "https://foia.grades.llc/schools/osu/requests/43eeb95c";
function evidence(number, subject, catalog, printed, campus = "COL") {
  return {
    key: "1262/" + number,
    class_number: number,
    term: "1262",
    campus: "COL",
    subject,
    catalog,
    disputed: true,
    inferred: false,
    collision: false,
    stamp: "synthetic-1",
    grade_url: source,
    schedule_url: null,
    claims: [
      {
        kind: "evaluation",
        campus,
        subject,
        catalog: printed,
        career: null,
        course_id: null,
        offering: null,
        cancelled: false,
      },
    ],
  };
}

// Use the actual decision contract, but never connect to a real admin API.
// A second reviewer holds and then reopens one case during the first POST.
function reviewFixture() {
  const rows = [
    evidence("00111", "ARTEDUC", "7000.10", "7000.1"),
    evidence("00112", "MATH", "4100.20", "4100.2"),
    evidence("00113", "CSE", "1223", "1223", "MNS"),
  ];
  const events = new Map(rows.map((row) => [row.key, []]));
  const requests = [];
  let revision = 0;
  const current = () =>
    rows.map((row) => {
      const log = events.get(row.key);
      return { ...reviewCase(row, log[0]), events: log };
    });
  function append(item, decision, note, actor) {
    events.get(item.key).unshift({
      id: String(++revision),
      digest: item.digest,
      decision,
      note,
      actor,
      created: "2026-12-15T15:00:00Z",
    });
  }
  return {
    requests,
    ready: true,
    admin: false,
    current,
    serve(request) {
      const method = request.method();
      if (!this.admin) {
        requests.push({ method, forbidden: true });
        return { status: 403, json: { error: "forbidden" } };
      }
      if (method === "GET") {
        requests.push({ method });
        const items = this.ready
          ? current()
          : rows.map((row) => ({ ...reviewCase(row), events: [] }));
        return { json: { items, ready: this.ready } };
      }
      assert.equal(method, "POST");
      assert(this.ready, "read-only views cannot submit decisions");
      const body = reviewBatch.parse(request.postDataJSON());
      requests.push({ method, body });
      const before = current();
      for (const input of body.items)
        validateDecision(
          before.find((c) => c.key === input.key),
          input,
          body.decision,
        );
      if (revision === 0) {
        append(before[0], "hold", "Needs more evidence", "other-admin");
        append(before[0], "reopen", "Evidence updated", "other-admin");
        return { status: 409, json: { error: "stale" } };
      }
      for (const item of body.items)
        append(item, body.decision, body.note, "review-user");
      return { json: { ok: true } };
    },
  };
}

// Exercise the public review contract, independent of the production queue.
// Test both orientations. Source order does not establish the direction of change.
function verifiedBatch() {
  const classes = Array.from({ length: 31 }, (_, index) => ({
    ...reviewCase(
      evidence(String(81000 + index), "ARTEDUC", "7000.10", "7000.1"),
    ),
    events: [],
  }));
  for (const [number, from, to, reverse] of [
    ["82001", "BUSOBA 7332", "BUSOBA 7332.01", true],
    ["82002", "ENGLISH 2271", "ENGLISH 3271", false],
    ["82003", "EDUTL 8610", "TLCTE 8610", true],
  ]) {
    const [subject, catalog] = (reverse ? to : from).split(" ");
    const [other, printed] = (reverse ? from : to).split(" ");
    const row = evidence(number, subject, catalog, printed);
    row.claims[0].subject = other;
    classes.push({
      ...reviewCase(row),
      events: [],
      eligible: true,
      kind: subject === other ? "renumber" : "subject_change",
      change: {
        from,
        to,
        proof: "https://oaa.osu.edu/test/notice-" + number + ".pdf",
        corroboration:
          "https://solutions.org.ohio-state.edu/test/term-" + number + ".pdf",
      },
    });
  }
  return classes;
}

await runHistoryScreens(
  "admin-review",
  async ({ page, context, origin, t, capture, choose, width }) => {
    await isolate(context, origin, "admin-history", t("en", "zh"), new Set());
    const fixture = reviewFixture();
    const api = "/api/admin/history";
    const local = (url) => url.origin === origin;
    await page.route(
      (url) =>
        local(url) &&
        ["/api/auth/get-session", "/api/account/access"].includes(url.pathname),
      (route) =>
        route.fulfill(
          fixtureResponse(
            new URL(route.request().url()),
            fixture.admin ? "admin-history" : "home",
            null,
          ),
        ),
    );
    await page.route(
      (url) => local(url) && url.pathname === api,
      (route) => route.fulfill(fixture.serve(route.request())),
    );

    const get = (name) => page.getByTestId("review-" + name);
    const list = get("row"),
      search = get("search"),
      bulk = get("bulk");
    const visit = (suffix = "") =>
      page.goto(origin + "/admin/history" + suffix, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
    const posts = () => fixture.requests.filter((r) => r.method === "POST");
    const response = (method) =>
      page.waitForResponse(
        (res) =>
          new URL(res.url()).pathname === api &&
          res.request().method() === method,
      );
    async function count(n) {
      await page.waitForFunction(
        (expected) =>
          document.querySelectorAll('[data-testid="review-row"]').length ===
          expected,
        n,
      );
      assert.equal(await list.count(), n);
    }
    const check = async (label) => {
      const overflow = await page
        .locator(
          '[data-testid="review-row"], [data-testid^="review-filter-"], [role="dialog"]',
        )
        .evaluateAll((nodes) =>
          nodes
            .filter((el) => el.getBoundingClientRect().width > 0)
            .map((el) => el.scrollWidth - el.clientWidth),
        );
      assert(
        overflow.every((diff) => diff <= 1),
        label + " panel overflow " + overflow,
      );
      await capture(label);
    };
    async function mobileEdges(label) {
      if (width >= 640) return;
      const original = page.viewportSize();
      try {
        for (const size of [320, 380]) {
          await page.setViewportSize({
            width: size,
            height: size === 320 ? 690 : 844,
          });
          await check(label + "-" + size);
        }
      } finally {
        await page.setViewportSize(original);
      }
    }
    async function filter(value, n) {
      await get("filter-" + value).click();
      await count(n);
    }
    async function openBatch() {
      const select = get("select-page");
      if (!(await select.isChecked())) await select.press("Space");
      assert(await select.isChecked());
      await bulk.press("Enter");
      await get("note").waitFor();
      await page.waitForFunction(
        () => !!document.activeElement?.closest('[role="dialog"]'),
      );
      assert(await page.getByRole("dialog").isVisible());
    }

    await visit();
    await page
      .getByText(t(/Administrator access required/i, /需要管理员权限/))
      .first()
      .waitFor();
    assert.equal(await search.count(), 0);
    assert.equal(await list.count(), 0);
    assert.equal(fixture.requests.length, 0, "guest cannot load private cases");
    assert.doesNotMatch(
      await page.locator("body").innerText(),
      /ARTEDUC|7000\.10|00111/,
    );
    await check("guest");

    fixture.admin = true;
    await visit("?campus=COL&q=ARTEDUC");
    await search.waitFor();
    await count(1);
    assert.equal(await search.inputValue(), "ARTEDUC");
    const root = await page.evaluateHandle(() => document.documentElement);
    const initialRequests = fixture.requests.length;
    assert.match(await list.innerText(), /7000\.10/);
    const compare = list.getByTestId("review-compare");
    assert.equal(await compare.getAttribute("aria-expanded"), "false");
    await compare.press("Enter");
    const external = page.locator('a[href="' + source + '"]:visible').first();
    await external.waitFor();
    assert.equal(await compare.getAttribute("aria-expanded"), "true");
    assert.equal(await external.getAttribute("target"), "_blank");
    assert.match(await external.getAttribute("rel"), /noreferrer/);
    assert.match(await list.innerText(), /7000\.1(?!\d)/);
    assert.match(await list.innerText(), /Active evaluation|当前评教记录/);
    await check("compare");
    await mobileEdges("compare");
    await search.fill("math");
    await page
      .getByTestId("review-row")
      .filter({ hasText: "4100.20" })
      .waitFor();
    await count(1);
    await search.fill("");
    await filter("pending", 3);
    await choose(t("Campus", "校区"), "MNS");
    await count(1);
    assert.match(await list.innerText(), /CSE/);
    assert.equal(new URL(page.url()).searchParams.get("campus"), "MNS");
    await choose(t("Campus", "校区"), "COL");
    await count(3);
    await filter("complex", 1);
    assert.match(await list.innerText(), /CSE/);
    await filter("all", 3);
    await check("queue");
    await mobileEdges("queue");
    assert.equal(
      fixture.requests.length,
      initialRequests,
      "filtering should not reload the queue",
    );
    assert(await root.evaluate((root) => root.isConnected));
    const filters = page.locator('[data-testid^="review-filter-"]');
    const positions = await filters.evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
    );
    assert.equal(positions.length, 6);
    assert.equal(
      new Set(positions).size,
      width < 640 ? 2 : 1,
      "no orphaned status filters",
    );
    if (width >= 1024)
      assert.equal(
        await filters.locator("svg:visible").count(),
        6,
        "all filter icons render offline",
      );
    await openBatch();
    assert(
      !(await get("action-release").isVisible()) ||
        (await get("action-release").isDisabled()),
      "a campus mismatch must block bulk release",
    );
    for (const action of ["hold", "investigate"])
      assert(await get("action-" + action).isEnabled());
    await check("mixed");
    await page.keyboard.press("Escape");
    await get("note").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("data-testid") === "review-bulk",
    );
    assert.equal(posts().length, 0);

    const rationale = t(
      "Confirmed decimal padding only",
      "仅小数末尾补零，已核对原始文件",
    );
    async function submitRelease(stale) {
      await filter("format", 2);
      await openBatch();
      await get("action-release").click();
      const note = get("note");
      await note.fill("  ok  ");
      assert(await get("submit").isDisabled());
      await note.fill(rationale);
      assert(await get("submit").isEnabled());
      await check(stale ? "decision" : "retry");
      if (stale) await mobileEdges("decision");
      const expected = fixture
        .current()
        .filter((c) => c.eligible)
        .map(({ key, revision, digest }) => ({ key, revision, digest }));
      const submit = get("submit");
      if (width < 640) {
        await submit.scrollIntoViewIfNeeded();
        const rect = await submit.boundingBox();
        assert(
          rect &&
            rect.y >= 0 &&
            rect.y + rect.height <= page.viewportSize().height + 1,
        );
      }
      const [post] = await Promise.all([
        response("POST"),
        stale ? null : response("GET"),
        width < 640 ? submit.tap() : submit.click(),
      ]);
      assert.equal(post.status(), stale ? 409 : 200);
      const { body } = posts().at(-1);
      assert.equal(body.decision, "release");
      assert.equal(body.note, rationale);
      assert.deepEqual(
        body.items.toSorted((a, b) => a.key.localeCompare(b.key)),
        expected,
      );
      assert(!page.url().includes(encodeURIComponent(rationale)));
      await note.waitFor({ state: "hidden" });
    }
    if (width < 640) await page.setViewportSize({ width: 320, height: 690 });
    await submitRelease(true);
    await get("error").waitFor();
    assert(await get("select-page").isDisabled());
    assert(await bulk.isDisabled());
    assert.match(
      await get("error").innerText(),
      t(/refresh|changed|stale/i, /刷新|变化|更新|变更/),
    );
    assert.equal(posts().length, 1);
    assert(!fixture.current().some((item) => item.state === "release"));
    await check("stale");
    await Promise.all([response("GET"), get("refresh").click()]);
    await get("error").waitFor({ state: "hidden" });
    if (width < 640) await page.setViewportSize({ width: 380, height: 844 });
    await submitRelease(false);
    assert.equal(posts().length, 2);
    assert.equal(
      posts()[0].body.items.find((item) => item.key === "1262/00111").revision,
      "0",
    );
    assert.equal(
      posts()[1].body.items.find((item) => item.key === "1262/00111").revision,
      "2",
    );
    await filter("done", 2);
    assert.doesNotMatch((await list.allInnerTexts()).join(" "), /CSE/);
    const reviewed = list.filter({ hasText: "ARTEDUC" });
    await reviewed.getByTestId("review-compare").click();
    await reviewed.getByText(/Last five decisions|最近五次处理/).waitFor();
    assert((await reviewed.innerText()).includes(rationale));
    assert((await reviewed.innerText()).includes("Evidence updated"));
    await check("done");
    await openBatch();
    assert(await get("action-reopen").isEnabled());
    await page.keyboard.press("Escape");
    await get("note").waitFor({ state: "hidden" });
    await filter("pending", 1);
    assert.match(await list.innerText(), /CSE/);
    fixture.ready = false;
    await Promise.all([response("GET"), get("refresh").click()]);
    await get("readonly").waitFor();
    await count(3);
    await list.first().getByTestId("review-compare").click();
    await external.waitFor();
    assert(!(await bulk.isVisible()) || (await bulk.isDisabled()));
    assert(
      !(await get("select-page").isVisible()) ||
        (await get("select-page").isDisabled()),
    );
    assert.equal(posts().length, 2);
    await check("readonly");
    assert(await root.evaluate((root) => root.isConnected));
    await root.dispose();

    // One page can contain both categories of eligible classes. Changing
    // the filter never silently selects hidden records or auto-submits.
    const queue = verifiedBatch();
    let submitted;
    await page.route(
      (url) => local(url) && url.pathname === api,
      (route) => {
        const req = route.request();
        if (req.method() === "GET")
          return route.fulfill({ json: { items: queue, ready: true } });
        assert.equal(req.method(), "POST");
        assert.equal(submitted, undefined, "one explicit batch only");
        submitted = reviewBatch.parse(req.postDataJSON());
        for (const item of submitted.items) {
          const row = queue.find((r) => r.key === item.key);
          validateDecision(row, item, submitted.decision);
          row.state = submitted.decision;
        }
        return route.fulfill({ json: { ok: true } });
      },
    );
    await visit("?filter=verified");
    await get("filter-verified").waitFor();
    await count(3);
    assert.equal(
      await get("filter-verified").getAttribute("aria-pressed"),
      "true",
    );
    await check("verified");
    await mobileEdges("verified");
    for (const { change, number, kind } of queue.filter((row) => row.change)) {
      const row = list.filter({ hasText: "#" + number });
      assert.match(
        await row.innerText(),
        kind === "renumber"
          ? t(/Renumbered/i, /课号变更/)
          : t(/Subject change/i, /学科变更/),
      );
      await row.getByTestId("review-compare").press("Enter");
      const changeArea = row.getByTestId("review-change");
      await changeArea.waitFor();
      const text = await changeArea.innerText();
      assert(text.includes(change.from) && text.includes(change.to));
      assert(
        text.indexOf(change.from) < text.lastIndexOf(change.to),
        "official direction",
      );
      assert.doesNotMatch(await row.innerText(), /decimal ending|小数末尾/i);
      for (const href of [change.proof, change.corroboration]) {
        const link = changeArea.locator('a[href="' + href + '"]');
        assert(await link.isVisible());
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.match(await link.getAttribute("rel"), /noreferrer/);
      }
      await changeArea.scrollIntoViewIfNeeded();
      await check(kind + "-" + number);
      await row.getByTestId("review-compare").click();
    }
    await search.fill("edutl8610");
    await count(1);
    assert.match(await list.innerText(), /TLCTE/);
    await search.fill("");
    await filter("format", 31);
    await filter("verified", 3);
    await openBatch();
    assert(await get("action-release").isEnabled());
    await page.keyboard.press("Escape");
    await get("note").waitFor({ state: "detached" });
    await filter("pending", 34);
    assert(!(await get("select-page").isChecked()));
    await openBatch();
    await get("action-release").click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.locator("li").count(), 34);
    assert.match(
      await dialog.locator("li").first().innerText(),
      /BUSOBA 7332 → BUSOBA 7332\.01/,
      "show official changes before the long list of trailing zeros",
    );
    const breakdown = await get("breakdown").innerText();
    assert.match(breakdown, /31/);
    assert.match(breakdown, /\b3\b/);
    assert.match(breakdown, t(/verified changes/i, /已查证变更/));
    assert.match(await dialog.innerText(), /EDUTL 8610/);
    assert.match(await dialog.innerText(), /TLCTE 8610/);
    assert.equal(
      await dialog
        .locator("li")
        .filter({ hasText: "#82002" })
        .locator("strong")
        .innerText(),
      "ENGLISH 3271",
      "the restored code supersedes the original when the schedule is stale",
    );
    assert.match(
      await dialog.innerText(),
      t(/verified course codes/i, /已核实课号/),
    );
    assert.match(
      await dialog.innerText(),
      t(/source files and planning rules/i, /原始文件和排课规则/),
    );
    await get("note").fill(
      t(
        "Verified course changes and decimal padding",
        "已核对课程变更依据及尾零差异",
      ),
    );
    await check("batch-34");
    await mobileEdges("batch-34");
    const [saved] = await Promise.all([
      response("POST"),
      response("GET"),
      get("submit").click(),
    ]);
    assert.equal(saved.status(), 200);
    assert.equal(submitted.decision, "release");
    assert.equal(submitted.items.length, 34);
    assert.deepEqual(
      submitted.items
        .filter((item) => Object.hasOwn(item, "target"))
        .map(({ key, target }) => [key, target])
        .sort(),
      [
        ["1262/82001", "BUSOBA 7332.01"],
        ["1262/82002", "ENGLISH 3271"],
        ["1262/82003", "TLCTE 8610"],
      ],
      "only verified changes acknowledge a target code",
    );
    assert.deepEqual(
      new Set(submitted.items.map((r) => r.key)),
      new Set(queue.map((r) => r.key)),
    );
    await count(0);
    await filter("done", 34);
    // Missing, unsafe, or unrelated proof must not become a release option.
    const [one, two, three] = queue.filter((r) => r.change);
    queue.push(
      { ...one, key: "1262/82004", number: "82004", eligible: false },
      {
        ...two,
        key: "1262/82005",
        number: "82005",
        change: { ...two.change, from: "ENGLISH 2272" },
      },
      {
        ...three,
        key: "1262/82006",
        number: "82006",
        claims: [{ ...three.claims[0], campus: "MNS" }],
      },
    );
    one.change.proof = "javascript:alert(1)";
    two.change.corroboration = "https://osu.edu.example.invalid/test";
    three.change = undefined;
    for (const row of queue) row.state = "pending";
    await visit("?filter=complex");
    await count(6);
    for (const compare of await list.getByTestId("review-compare").all())
      await compare.click();
    assert.equal(await get("change").count(), 0);
    assert.equal(
      await list
        .locator('a[href^="javascript:"],a[href*="example.invalid"]')
        .count(),
      0,
    );
    await openBatch();
    assert(await get("action-release").isDisabled());
    assert(await get("action-investigate").isEnabled());
    await check("unverified");
  },
);
