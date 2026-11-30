import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, rename, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fixtureMarker } from "./ready.mjs";
import { date, isolate } from "./fixtures.mjs";
import { localOrigin, routes, states } from "./routes.mjs";
import { inventoryControls, accessibilityTree } from "./control-inventory.mjs";

const [source, directory, filter = "", widths = "390,1440"] =
  process.argv.slice(2);
if (!source || !directory || !process.env.REVIEW_REVISION)
  throw Error(
    "Use REVIEW_REVISION=sha node control-audit.mjs LOCAL_URL OUTPUT [route,...] [width,...]",
  );
const origin = localOrigin(source),
  root = resolve(directory);
const maxDepth = Number(process.env.REVIEW_DEPTH || 5),
  maxActions = Number(process.env.REVIEW_ACTION_LIMIT || 200);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const fixtureFiles = [
  "./fixtures.mjs",
  "./catalog-fixtures.mjs",
  "./routes.mjs",
  "../user-data/fixtures.mjs",
];
const fixtureHash = hash(
  Buffer.concat(
    await Promise.all(
      fixtureFiles.map((file) => readFile(new URL(file, import.meta.url))),
    ),
  ),
);
await mkdir(root, { recursive: true });
const rootPlan = process.env.REVIEW_ROOT_PLAN
  ? JSON.parse(await readFile(process.env.REVIEW_ROOT_PLAN, "utf8"))
  : null;
const scenarios = [...routes, ...states].filter(
  ([name]) => !filter || filter.split(",").includes(name),
);
const queue = scenarios.flatMap((entry) =>
  widths.split(",").map((w) => ({ entry, width: Number(w) })),
);
if (process.env.REVIEW_EXTEND === "1" && process.env.REVIEW_RETRY_FAILED === "1") {
  // Finish distinct route workflows before exploring new values on high-cardinality pickers.
  const valueHeavy = new Set(["home", "saved", "planning", "calendar"]);
  queue.sort((left, right) => Number(valueHeavy.has(left.entry[0])) - Number(valueHeavy.has(right.entry[0])));
}
async function waitWhilePaused() {
  const file = process.env.REVIEW_PAUSE_FILE;
  while (
    file &&
    (await access(file).then(
      () => true,
      () => false,
    ))
  )
    await new Promise((resolve) => setTimeout(resolve, 1000));
}
const frame = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
function activationIdentity(key, scenario) {
  const identity = JSON.parse(key);
  const [region, role, label] = identity;
  if (scenario.startsWith("calendar") && role === "button" && /^20\d{2}-\d{2}-\d{2}$/.test(label)) {
    const [year, month, day] = label.split("-").map(Number);
    // Exercise every visible date in the fixture's initial five-week grid.
    if (label >= "2026-10-25" && label <= "2026-12-06") return key;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const position = day === 1 ? "first" : day === last ? "last" : "interior";
    const period = year === 2026 ? (month < 11 ? "prior month" : "next month")
      : year < 2026 ? "prior year" : "next year";
    identity[2] = period + " " + position;
    return JSON.stringify(identity);
  }
  if (scenario.startsWith("calendar") && region === "listbox" && role === "option" && /^20\d{2}$/.test(label)) {
    const year = Number(label);
    // Keep the selected fixture year and its immediate neighbours individually.
    // Earlier and later years select values through the same year combobox.
    if (year < 2025 || year > 2027) {
      identity[2] = year < 2025 ? "earlier fixture year" : "later fixture year";
      return JSON.stringify(identity);
    }
  }
  if (region === "listbox" && role === "option" && /^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(label)) {
    // Keep boundary hours and each selectable quarter-hour step. The raw option
    // name and every occurrence still belong to the per-state inventory.
    const [hour, minute] = label.split(":");
    identity[2] = ["00", "12", "23"].includes(hour) ? label : "time option :" + minute;
    return JSON.stringify(identity);
  }
  if (region === "dialog" && role === "textbox") {
    const name = ["Your tags", "自定义标签"].find((text) =>
      label.startsWith(text),
    );
    // The legacy label also contained chosen tag chips and the help message.
    if (name) {
      identity[2] = name;
      return JSON.stringify(identity);
    }
  }
  return key;
}
function exclusion(c) {
  if (c.inert) return "inert or aria-hidden subtree";
  if (c.disabled) return "disabled in this state";
  if (
    [
      "focusable",
      "dialog",
      "alertdialog",
      "tablist",
      "tabpanel",
      "radiogroup",
      "toolbar",
      "listbox",
      "menu",
      "region",
      "group",
    ].includes(c.role)
  )
    return "focus region without a distinct activating role";
  if (c.href) {
    const url = new URL(c.href, origin);
    if (url.origin !== origin) return "external link; destination recorded";
    if (url.pathname.startsWith("/api/")) return "direct API or download link";
  }
  if (c.type === "file") return "file selection tracked by input-audit";
  if (["password"].includes(c.type))
    return "requires personal/authentication data";
  if (/sign in with|passkey|authenticate with/i.test(c.label))
    return "browser or provider authentication";
  return "";
}
async function activate(page, c) {
  const target = page.locator('[data-review-control="' + c.index + '"]');
  await target.scrollIntoViewIfNeeded({ timeout: 1200 });
  await target.focus({ timeout: 1200 });
  const focused = await target.evaluate(
    (el) =>
      el === document.activeElement || el.contains(document.activeElement),
  );
  if (["Drag to close", "拖动关闭"].includes(c.label)) {
    const point = await target.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      return {x, y, hit:el.contains(document.elementFromPoint(x, y))};
    });
    if (!point.hit) throw Error("Drawer drag handle center is obstructed");
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x, point.y + 95, { steps: 8 });
    await page.mouse.up();
    return { focused, operation: "drag handle down 95 CSS pixels" };
  }
  if (c.tag === "select") {
    const value = await target.evaluate(
      (el) =>
        [...el.options].find((o) => !o.disabled && o.value !== el.value)?.value,
    );
    if (value === undefined)
      return { focused, operation: "focus; single available option" };
    await target.selectOption(value, { timeout: 1400 });
    return { focused, operation: "select alternative" };
  }
  if (c.role === "textbox" || c.role === "spinbutton") {
    if (await target.evaluate((el) => el.readOnly))
      return { focused, operation: "focus read-only field" };
    const value =
      {
        date: "2026-11-23",
        time: "10:30",
        number: "2",
        "datetime-local": "2026-11-23T10:30",
        month: "2026-11",
        week: "2026-W47",
        url: "http://localhost/",
        email: "alex@example.test",
        tel: "202-555-0100",
      }[c.type] ?? "review";
    await target.fill(value, { timeout: 1500 });
    return { focused, operation: "fill synthetic value" };
  }
  if (c.type === "color" || c.role === "slider") {
    await target.press("ArrowRight", { timeout: 1200 });
    return { focused, operation: "keyboard arrow" };
  }
  const destination = c.href ? new URL(c.href, page.url()) : null;
  const followsDocument =
    destination &&
    destination.origin === origin &&
    destination.pathname !== new URL(page.url()).pathname &&
    !(await target.getAttribute("target"));
  await target.click({ timeout: 2500 });
  if (followsDocument) {
    await page
      .waitForURL((url) => url.pathname === destination.pathname, {
        timeout: 2500,
        waitUntil: "domcontentloaded",
      })
      .catch(() => {});
  }
  return { focused, operation: "activate" };
}
function signature(s) {
  return hash(
    JSON.stringify([
      s.url,
      s.overlays,
      s.contentDigest,
      s.controls.map((c) => [c.key, c.attrs, c.disabled]),
    ]),
  );
}
async function job({ entry: [name, path, routeExpected], width }) {
  const plan = rootPlan?.[name + "-" + width];
  if (rootPlan && !plan?.root.length) return;
  const expected = fixtureMarker(name, routeExpected);
  const dest = join(root, name + "-" + width);
  const resume = process.env.REVIEW_RESUME === "1";
  await mkdir(dest, { recursive: resume });
  async function existing(file) {
    try {
      return JSON.parse(await readFile(join(dest, file), "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
  }
  let report = {
    name,
    path: path.split("#")[0],
    width,
    revision: process.env.REVIEW_REVISION,
    fixtureHash,
    browser: browser.version(),
    stateIdentity: "controls-and-visible-content-v2",
    states: [],
    actions: [],
    excluded: [],
    errors: [],
    unconfigured: [],
  };
  const unhandled = new Set(),
    work = [],
    scheduled = new Set(),
    snapshots = new Map();
  for (const key of plan?.alreadyActivated || []) scheduled.add(activationIdentity(key, name));
  const checkpoints = new Set();
  let seq = 0;
  if (resume) {
    const done = await existing("coverage.json");
    const extend = done && process.env.REVIEW_EXTEND === "1";
    const ck = done && !extend ? null : await existing("checkpoint.json");
    const resumeExtension =
      extend &&
      ck?.phase === "extend" &&
      ck.report.actions.length > done.actions.length &&
      ck.depth <= maxDepth &&
      ck.limit <= maxActions;
    const previous = resumeExtension ? ck.report : done || ck?.report;
    if (
      previous &&
      (previous.revision !== report.revision ||
        previous.fixtureHash !== fixtureHash ||
        previous.browser !== report.browser ||
        previous.width !== width)
    )
      throw Error("Mismatched checkpoint " + dest);
    if (done && process.env.REVIEW_AX_ONLY === "1") {
      await waitWhilePaused();
      await visit([], async (page) => {
        const observed = await page.evaluate(inventoryControls);
        const tree = await accessibilityTree(page, observed.controls);
        await writeFile(
          join(dest, "accessibility.json"),
          JSON.stringify({
            revision: done.revision,
            width,
            fixtureHash,
            browser: browser.version(),
            ...tree,
          }),
        );
      });
      return;
    }
    if (done && process.env.REVIEW_FILL_SHOTS === "1") {
      report = done;
      for (const state of report.states) {
        if (state.screenshot) continue;
        await waitWhilePaused();
        try {
          await visit(state.chain, async (page) => {
            const observed = await readState(page);
            if (signature(observed) !== signature(state)) {
              const beforeControls = new Map(state.controls.map((c) => [c.key, JSON.stringify(c.attrs)]));
              const afterControls = new Map(observed.controls.map((c) => [c.key, JSON.stringify(c.attrs)]));
              state.replayDifference = {
                url: [state.url, observed.url],
                overlays: [state.overlays, observed.overlays],
                contentDigestChanged: state.contentDigest !== observed.contentDigest,
                removed: [...beforeControls.keys()].filter((k) => !afterControls.has(k)),
                added: [...afterControls.keys()].filter((k) => !beforeControls.has(k)),
                changedAttributes: [...beforeControls].filter(([k, v]) => afterControls.has(k) && afterControls.get(k) !== v)
                  .map(([k, v]) => ({key:k, before:JSON.parse(v), after:JSON.parse(afterControls.get(k))})),
              };
              await screenshot(page, observed);
              state.differentReplayScreenshot = observed.screenshot;
              throw Error("Replayed control state differs from original");
            }
            await screenshot(page, state);
            state.screenshotSource = "verified replay";
            delete state.screenshotError;
          });
        } catch (error) {
          if (!browser.isConnected()) throw error;
          state.screenshotError = error.message.split("\n")[0];
        }
      }
      await writeFile(join(dest, "coverage.tmp"), JSON.stringify(report));
      await rename(join(dest, "coverage.tmp"), join(dest, "coverage.json"));
      return;
    }
    if (done && !extend) return;
    if (extend && !resumeExtension) {
      report = done;
      const current = process.env.REVIEW_FAILURES_ONLY === "1" ? [] : done.excluded.filter(
        (x) =>
          x.reason.startsWith("per-route action budget") ||
          (x.reason.startsWith("exploration depth") &&
            x.chain.length <= maxDepth) ||
          (x.reason === "requires personal/authentication data" &&
            JSON.parse(x.key)[5] === "email"),
      );
      const retries =
        process.env.REVIEW_RETRY_FAILED === "1"
          ? done.actions.filter((a) => a.status === "failed")
          : [];
      if (!current.length && !retries.length) return;
      if (retries.length) {
        report.previousFailures = [
          ...(report.previousFailures || []),
          ...retries,
        ];
        report.actions = done.actions.filter((a) => a.status !== "failed");
      }
      const seen = new Set(
        report.actions.map((x) => activationIdentity(x.key, name)),
      );
      const previouslyExcluded = new Set(current);
      report.excluded = done.excluded.filter(
        (ref) => !previouslyExcluded.has(ref),
      );
      for (const ref of [...retries, ...current]) {
        const identity = activationIdentity(ref.key, name);
        if (seen.has(identity)) {
          report.excluded.push({
            ...ref,
            reason:
              "equivalent role, name, action, href, input type and named surface",
          });
          continue;
        }
        seen.add(identity);
        work.push({ state: ref.state, key: ref.key, chain: ref.chain });
      }
      for (const key of seen) scheduled.add(key);
      for (const state of done.states) snapshots.set(signature(state), state);
      for (const path of done.unconfigured) unhandled.add(path);
      seq = report.states.length;
    }
    if (ck && (!extend || resumeExtension)) {
      report = ck.report;
      for (const action of report.actions) scheduled.add(activationIdentity(action.key, name));
      for (const ref of ck.work) {
        const identity = activationIdentity(ref.key, name);
        if (scheduled.has(identity)) {
          report.excluded.push({ ...ref, reason: "equivalent previously exercised or queued picker value or control" });
        } else {
          scheduled.add(identity);
          work.push(ref);
        }
      }
      for (const v of ck.unhandled) unhandled.add(v);
      for (const state of report.states) snapshots.set(signature(state), state);
      seq = report.states.length;
    }
  }
  async function checkpoint() {
    await writeFile(
      join(dest, "checkpoint.tmp"),
      JSON.stringify({
        report,
        work,
        phase: process.env.REVIEW_EXTEND === "1" ? "extend" : "initial",
        depth: maxDepth,
        limit: maxActions,
        scheduled: [...scheduled],
        unhandled: [...unhandled],
      }),
    );
    await rename(join(dest, "checkpoint.tmp"), join(dest, "checkpoint.json"));
  }
  function enqueue(snapshot, chain, previousKeys = new Set()) {
    const seen = new Set();
    for (const c of snapshot.controls) {
      if (previousKeys.has(c.key)) continue;
      if (seen.has(c.key)) continue;
      seen.add(c.key);
      const ref = { state: snapshot.id, key: c.key, chain: [...chain, c.key] };
      const why = exclusion(c);
      if (why) {
        report.excluded.push({ ...ref, reason: why });
        continue;
      }
      // Shared application chrome gets one complete exercise per viewport.
      if (plan && !chain.length && !plan.root.includes(c.key)) continue;
      if (!plan && c.chrome && name !== "home" && chain.length === 0) {
        report.excluded.push({
          ...ref,
          reason: "site chrome; representative on home",
        });
        continue;
      }
      if (chain.length >= maxDepth) {
        report.excluded.push({
          ...ref,
          reason: "exploration depth " + maxDepth,
        });
        continue;
      }
      const identity = activationIdentity(c.key, name);
      if (scheduled.has(identity)) {
        report.excluded.push({
          ...ref,
          reason:
            "equivalent role, name, action, href, input type and named surface",
        });
        continue;
      }
      scheduled.add(identity);
      work.push(ref);
    }
  }
  async function screenshot(page, state) {
    const bytes = await page.screenshot({
      animations: "disabled",
      timeout: 6000,
    });
    const digest = hash(bytes);
    state.screenshot = digest.slice(0, 16) + ".png";
    if (!checkpoints.has(digest)) {
      await writeFile(join(dest, state.screenshot), bytes);
      checkpoints.add(digest);
    }
  }
  async function readState(page) {
    const result = await page.evaluate(inventoryControls);
    if (report.stateIdentity === "controls-and-visible-content-v2") {
      const rendered = await page.evaluate(() => [
        document.body.innerText,
        /^#[a-z][\w-]*$/i.test(location.hash) ? location.hash : "",
        [...document.querySelectorAll("input,textarea,select")]
          .filter((el) => el.checkVisibility())
          .map((el) => [
            el.type,
            el.type === "password" ? Boolean(el.value) : el.value,
            el.checked,
          ]),
      ]);
      result.contentDigest = hash(JSON.stringify(rendered));
    }
    return result;
  }
  async function snap(page, chain) {
    const s = await readState(page);
    const id = signature(s);
    if (snapshots.has(id)) return snapshots.get(id);
    s.id = "s" + String(seq++).padStart(4, "0");
    s.chain = chain;
    await screenshot(page, s);
    snapshots.set(id, s);
    report.states.push(s);
    return s;
  }
  async function waitForNamedControl(page, key) {
    if (process.env.REVIEW_WAIT_FOR_LABEL !== "1") return;
    const [, role, label] = JSON.parse(key);
    if (["button", "link", "tab", "checkbox", "menuitem"].includes(role))
      await page.getByRole(role, { name: label, exact: true }).first()
        .waitFor({ state: "visible", timeout: 2500 }).catch(() => {});
  }
  async function visit(chain, run) {
    const context = await browser.newContext({
      viewport: { width, height: width < 768 ? 844 : 900 },
      locale: "en-US",
      timezoneId: "America/New_York",
      hasTouch: width < 768,
      serviceWorkers: "block",
      reducedMotion: "reduce",
      colorScheme: "light",
      acceptDownloads: false,
    });
    try {
      await isolate(context, origin, name, "en", unhandled);
      const page = await context.newPage();
      if (name === "diagnostics" && process.env.REVIEW_HOLD_DIAGNOSTIC_RESPONSE === "1") {
        // Exercise cancellation while an isolated browser probe is genuinely pending.
        await page.route(origin + "/api/diagnostics/context", async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 4000));
          await route.fallback().catch(() => {});
        });
      }
      const requests = [];
      page.on("request", (r) => {
        const u = new URL(r.url());
        if (u.origin === origin && u.pathname.startsWith("/api/"))
          requests.push([r.method(), u.pathname]);
      });
      page.on("pageerror", (err) => report.errors.push(err.message));
      page.on("dialog", (dialog) => dialog.dismiss().catch(() => {}));
      await page.clock.setFixedTime(new Date(date));
      await page.goto(origin + path, { waitUntil: "load", timeout: 20000 });
      await page.locator("main").first().waitFor({ timeout: 5000 });
      if (["transfer-receive", "transfer-claimed"].includes(name)) {
        await page
          .getByRole("button", { name: /Receive favorites|接收收藏/ })
          .click({ timeout: 2000 });
      }
      if (expected)
        await page
          .getByText(expected, { exact: false })
          .filter({ visible: true })
          .first()
          .waitFor({ timeout: 2500 })
          .catch(() => {
            if (!report.errors.includes("missing route fixture sentinel"))
              report.errors.push("missing route fixture sentinel");
          });
      await frame(page);
      let last;
      for (const key of chain) {
        await waitForNamedControl(page, key);
        const s = await page.evaluate(inventoryControls),
          control = s.controls.find((c) => c.key === key);
        if (!control) throw Error("Control unavailable when replaying " + key);
        try {
          last = await activate(page, control);
        } catch (error) {
          throw new Error("Replay step " + key + "\n" + error.message, { cause: error });
        }
        await frame(page);
      }
      return await run(page, requests, last);
    } finally {
      await context.close();
    }
  }
  try {
    await waitWhilePaused();
    if (process.env.REVIEW_CHAINS) {
      const recipes = JSON.parse(await readFile(process.env.REVIEW_CHAINS, "utf8"));
      const receipts = [];
      for (const chain of recipes[name + "-" + width] || []) {
        const receipt = { chain, revision: report.revision, width, fixtureHash, browser: browser.version() };
        try {
          await visit(chain.slice(0, -1), async (page) => {
            await waitForNamedControl(page, chain.at(-1));
            const observed = await page.evaluate(inventoryControls);
            receipt.availableControls = observed.controls.map(({ key, disabled, inert }) => ({ key, disabled, inert }));
            const wanted = JSON.parse(chain.at(-1));
            let target = observed.controls.find((c) => c.key === chain.at(-1));
            if (!target) {
              const matches = observed.controls.filter((c) => {
                const actual = JSON.parse(c.key);
                return [1, 2, 3, 4, 5].every((i) => actual[i] === wanted[i]) && !c.inert && !c.disabled;
              });
              if (matches.length === 1) {
                target = matches[0];
                receipt.changedSurface = { before: chain.at(-1), after: target.key };
              }
            }
            if (!target) {
              receipt.before = {};
              await screenshot(page, receipt.before);
              throw Error("Target missing in replayed state");
            }
            const locator = page.locator('[data-review-control="' + target.index + '"]');
            await locator.scrollIntoViewIfNeeded();
            receipt.before = {};
            await screenshot(page, receipt.before);
            receipt.hit = await locator.evaluate((el) => {
              const box = el.getBoundingClientRect();
              const x = box.x + box.width / 2, y = box.y + box.height / 2;
              const top = document.elementFromPoint(x, y);
              return { x, y, inside: el.contains(top), topTag: top?.tagName, topClass: top?.getAttribute("class") };
            });
            receipt.action = await activate(page, target);
            await frame(page);
            receipt.after = {};
            await screenshot(page, receipt.after);
            receipt.afterControls = (await page.evaluate(inventoryControls)).controls.map((c) => c.key);
            receipt.openDisclosures = await page.locator("details[open] > summary").allTextContents();
            receipt.focus = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 220));
          });
        } catch (error) {
          receipt.error = error.message;
        }
        receipts.push(receipt);
      }
      await writeFile(join(dest, "results.json"), JSON.stringify(receipts, null, 2));
      console.log(name, width, receipts.length, "directed chains,", receipts.filter((r) => r.error).length, "failed");
      return;
    }
    if (!report.states.length)
      await visit([], async (page) => enqueue(await snap(page, []), []));
    while (work.length && report.actions.length < maxActions) {
      await waitWhilePaused();
      const ref = work.shift();
      try {
        const parent = report.states.find((s) => s.id === ref.state);
        await visit(ref.chain.slice(0, -1), async (page, requests) => {
          const current = await page.evaluate(inventoryControls),
            target = current.controls.find((c) => c.key === ref.key);
          if (!target) throw Error("Missing target on replay");
          const before = await page.locator("body").innerText(),
            n = requests.length;
          const interaction = await activate(page, target);
          await frame(page);
          const next = await snap(page, ref.chain);
          const changed =
            next.id !== parent.id ||
            (await page.locator("body").innerText()) !== before;
          report.actions.push({
            ...ref,
            ...interaction,
            after: next.id,
            requests: requests.slice(n),
            status: changed
              ? "observed change"
              : "activated; no state change observed",
          });
          if (
            next.url === current.url ||
            next.url.split("?")[0] === current.url.split("?")[0]
          )
            enqueue(
              next,
              ref.chain,
              new Set(current.controls.map((c) => c.key)),
            );
        });
      } catch (e) {
        if (!browser.isConnected()) {
          work.unshift(ref);
          await checkpoint();
          throw e;
        }
        report.actions.push({
          ...ref,
          status: "failed",
          error: e.message.split("\n")[0],
          diagnostics: e.message.split("\n").slice(1, 26).join("\n"),
        });
      }
      if (report.actions.length % 10 === 0) await checkpoint();
      if (report.actions.length % 20 === 0)
        await writeFile(
          join(dest, "progress.json"),
          JSON.stringify({
            actions: report.actions.length,
            queued: work.length,
            states: seq,
          }),
        );
    }
    report.excluded.push(
      ...work.map((x) => ({
        ...x,
        reason: "per-route action budget " + maxActions,
      })),
    );
  } catch (e) {
    if (!browser.isConnected()) throw e;
    report.errors.push(e.message);
  }
  report.unconfigured = [...unhandled];
  await writeFile(join(dest, "coverage.json"), JSON.stringify(report));
  console.log(
    name,
    width,
    report.states.length,
    report.actions.length,
    report.excluded.length,
  );
}
try {
  await Promise.all(
    Array.from(
      { length: Number(process.env.REVIEW_WORKERS || 2) },
      async () => {
        while (queue.length) await job(queue.shift());
      },
    ),
  );
} finally {
  await browser.close();
}
