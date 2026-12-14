// Explicitly opt in on a disposable DEV database only. Never log pairing data.
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3317";
if (process.env.TRANSFER_SANDBOX_WRITE !== "1" || process.argv[2] !== origin)
  throw Error(
    "Requires TRANSFER_SANDBOX_WRITE=1 and the isolated DEV origin on 3317",
  );
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-proxy-server"],
});
const btn = (scope, name) =>
  scope.getByRole("button", { name, exact: typeof name === "string" });
const samples = new Map(),
  writes = [];
let stage = "begin",
  external = 0,
  errors = 0,
  transferId;
function check(label) {
  stage = label;
}
const courses = ["MATH 1151", "CSE 2221", "PSYCH 1100"];
const courseId = (label) => "1262-" + label.replace(" ", "-") + "-COL";
async function tools(page) {
  const panel = page.locator("[data-debug-tools]");
  await panel.waitFor();
  const badge = panel.getByText("Local · sample database", { exact: true });
  if (!(await badge.isVisible())) await panel.locator("button").first().click();
  await badge.waitFor();
  return panel;
}
async function actor(name, width) {
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width, height: 880 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await context.routeWebSocket(/^(?!ws:\/\/127\.0\.0\.1:3317\/)/, (socket) =>
    socket.close(),
  );
  await context.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (
      url.origin !== origin ||
      ["/api/translate", "/api/instructors/photo"].includes(url.pathname)
    ) {
      external++;
      return route.abort();
    }
    if (req.method() === "POST" && url.pathname.startsWith("/api/transfers")) {
      const body = req.postDataJSON(),
        headers = req.headers(),
        action = body.action ?? (body.code ? "request" : "create");
      const isSender = name === "Alex";
      const allowed =
        samples.size === 2 &&
        headers["x-waho-publication-scope"] === "u:" + samples.get(name) &&
        !headers["x-waho-geo"] &&
        (action === "create"
          ? isSender &&
            !writes.length &&
            url.pathname === "/api/transfers" &&
            body.snapshot?.items.length === 2 &&
            courses
              .slice(0, 2)
              .every((label) =>
                body.snapshot.items.some(
                  (i) =>
                    i.kind === "course" && i.payload.id === courseId(label),
                ),
              )
          : action === "request"
            ? !isSender &&
              transferId &&
              url.pathname === "/api/transfers/request"
            : transferId &&
              url.pathname === "/api/transfers/" + transferId &&
              (isSender
                ? action === "approve"
                : ["status", "claim", "ack"].includes(action)));
      if (!allowed) {
        errors++;
        return route.abort();
      }
      if (action !== "status") writes.push(action);
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    localStorage.setItem("course-atlas:locale:v1", "en");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", () => errors++);
  check("open DEV for " + name);
  await page.goto(origin + "/transfer");
  const panel = await tools(page);
  check("sign in " + name);
  const [result] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === origin + "/api/debug/sandbox" &&
        r.request().method() === "POST",
    ),
    btn(panel, new RegExp(name)).click(),
  ]);
  assert.equal(result.status(), 200);
  await page.waitForLoadState("domcontentloaded");
  const response = await page.request.get(origin + "/api/auth/get-session", {
    maxRedirects: 0,
  });
  assert.equal(response.status(), 200);
  const { user } = await response.json(),
    id = name.toLowerCase();
  assert.ok(
    user.name === name &&
      user.email === "dev-" + id + "@example.invalid" &&
      new RegExp("^dev-" + id + "-[a-f0-9]{12}$").test(user.id),
  );
  samples.set(name, user.id);
  return page;
}
async function favorite(page, label) {
  await page.goto(
    origin + "/?q=" + encodeURIComponent(label) + "&term=1262&campus=col",
  );
  const card = page.locator(".course-card").filter({ hasText: label }).first();
  const toggle = card.locator("button[data-analytics-action^=course_favorite]");
  await toggle.waitFor();
  if ((await toggle.getAttribute("aria-pressed")) !== "true") {
    await toggle.click();
    await card
      .locator(
        '[data-analytics-action="course_favorite_folders"][aria-pressed="true"]',
      )
      .waitFor();
  }
}
async function saved(page) {
  return page.evaluate(() => {
    const result = [];
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("course-atlas:saved-workspace:v1")) continue;
      const workspace = JSON.parse(localStorage.getItem(key));
      result.push(
        ...JSON.parse(workspace.records["course-atlas:saved:v1"] ?? "[]"),
      );
    }
    return result;
  });
}
try {
  const alex = await actor("Alex", 1280),
    jordan = await actor("Jordan", 390);
  assert.equal(
    samples.get("Alex").slice(-12),
    samples.get("Jordan").slice(-12),
  );
  console.log("Verified two independent DEV sample sessions");
  check("save two sender favorites");
  for (const label of courses.slice(0, 2)) await favorite(alex, label);
  check("save overlapping and unrelated receiver favorites");
  for (const label of courses.slice(1)) await favorite(jordan, label);
  const sent = await saved(alex);
  assert.ok(
    courses
      .slice(0, 2)
      .every((label) => sent.some((item) => item.id === courseId(label))),
  );
  const before = await saved(jordan);
  assert.ok(
    courses
      .slice(1)
      .every((label) => before.some((item) => item.id === courseId(label))),
  );
  check("open local practice guide");
  const panel = await tools(alex);
  await panel.getByText("Practice a device transfer", { exact: true }).click();
  const address = await panel
    .getByLabel("Receiver address · private window")
    .inputValue();
  assert.ok(address === origin + "/transfer");
  await btn(panel, "Open device transfers").click();
  await alex.waitForURL(address);
  await jordan.goto(address);
  const input = jordan.getByLabel("Pairing code", { exact: true });
  await input.waitFor();
  check("choose exactly two sender favorites");
  await btn(alex, "Transfer").click();
  const dialog = alex.getByRole("dialog", {
    name: "Transfer to another device",
  });
  await dialog.getByRole("checkbox", { name: "Select all" }).uncheck();
  for (const label of courses.slice(0, 2))
    await dialog
      .locator("li")
      .filter({ hasText: label })
      .filter({ hasText: /Course ·/ })
      .filter({ hasText: "Spring 2026" })
      .first()
      .getByRole("checkbox")
      .check();
  check("create the transfer");
  const [created] = await Promise.all([
    alex.waitForResponse(
      (r) =>
        r.url() === origin + "/api/transfers" &&
        r.request().method() === "POST",
    ),
    btn(dialog, "Create transfer").click(),
  ]);
  assert.equal(created.status(), 201);
  transferId = (await created.json()).id;
  assert.ok(/^[0-9a-f-]{36}$/.test(transferId));
  const code = await dialog
    .locator("p strong")
    .filter({ hasText: /^\d{6}$/ })
    .innerText();
  check("request and compare confirmation digits");
  await input.fill(code);
  await btn(jordan, "Request transfer").click();
  await jordan.waitForURL(address + "/" + transferId);
  const receive = btn(jordan, "Receive favorites");
  await receive.waitFor();
  assert.ok(await receive.isDisabled());
  const challenge = await jordan
    .locator("strong")
    .filter({ hasText: /^\d{6}$/ })
    .innerText();
  const approve = btn(dialog, "Approve this device");
  await approve.waitFor();
  assert.ok(
    (await approve.locator("..").locator("strong").innerText()) === challenge,
  );
  check("approve and receive");
  await approve.click();
  await receive.click();
  await jordan
    .getByText("Already in your favorites", { exact: true })
    .first()
    .waitFor();
  check("save selection and acknowledge");
  await btn(jordan, /^Save selected/).click();
  await jordan.getByText("Open saved favorites", { exact: true }).waitFor();
  await jordan.reload();
  const after = await saved(jordan);
  for (const original of before)
    assert.deepEqual(
      after.find((c) => c.id === original.id),
      original,
    );
  for (const label of courses)
    assert.equal(after.filter((c) => c.id === courseId(label)).length, 1);
  assert.equal(
    after.length,
    before.length + Number(!before.some((c) => c.id === courseId(courses[0]))),
  );
  assert.deepEqual(writes, ["create", "request", "approve", "claim", "ack"]);
  assert.equal(external, 0);
  assert.equal(errors, 0);
  console.log(
    "Pairing and save passed. Existing and overlapping favorites preserved after reload.",
  );
} catch {
  // Playwright failures can include inputs, links and tokens in their call log.
  throw Error(
    "DEV transfer practice failed at " +
      stage +
      " (write count " +
      writes.length +
      ", blocked " +
      external +
      ", errors " +
      errors +
      ")",
  );
} finally {
  await browser.close();
}
