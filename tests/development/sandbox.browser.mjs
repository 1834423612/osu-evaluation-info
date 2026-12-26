import assert from "node:assert/strict";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const origin = localOrigin(process.argv[2] ?? "http://127.0.0.1:3000");
// Chromium resolves the private test addresses to this machine. No packets
// go to any real LAN or tailnet peer and the HTTP origin remains non-secure.
const aliases = ["100.106.78.98", "192.168.25.11"];
const browser = await chromium.launch({
  args: [
    "--no-proxy-server",
    "--host-resolver-rules=" +
      aliases.map((name) => "MAP " + name + " 127.0.0.1").join(","),
  ],
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 845 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Exercise local services with a stub for the remote side of the switch.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (
      url.pathname.startsWith("/api/") &&
      ![
        "/api/debug/source",
        "/api/auth/get-session",
        "/api/debug/session",
        "/api/account/access",
      ].includes(url.pathname)
    )
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.continue();
  });
  // Prime a route handler before the first HMR subscription. After a dev
  // server restart, a stale chunk list used to trigger a full reload loop.
  assert.equal(
    (await page.request.get(origin + "/api/build-info")).status(),
    200,
  );
  for (const route of ["community", "feedback", "history", "users"]) {
    assert.equal(
      (await page.request.get(origin + "/api/admin/" + route)).status(),
      403,
      "a guest must not inherit the local administrator role for " + route,
    );
  }
  const documents = [];
  const track = (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(request.url());
    }
  };
  page.on("request", track);
  await page.goto(origin + "/rmp/123", { waitUntil: "commit" });
  await page.waitForTimeout(2200);
  page.off("request", track);
  assert.equal(
    documents.length,
    1,
    "Unexpected full reloads in the idle dev tab: " + documents.length,
  );
  await page
    .getByText(/Alex Riverstone/)
    .first()
    .waitFor();
  const controls = page.locator("[data-debug-tools]");
  const toggle = controls.locator("button").first();
  const sample = controls.getByRole("button", { name: /Alex/ });
  if (!(await sample.isVisible())) await toggle.click();
  await sample.waitFor();
  await sample.focus();
  await page.keyboard.press("Escape");
  await page
    .locator('[data-debug-tools] button[aria-expanded="false"]')
    .first()
    .waitFor();
  assert.equal(
    await toggle.evaluate((node) => document.activeElement === node),
    true,
    "the collapsed tool returns focus to the navigation",
  );
  await toggle.click();
  // Simulate an exhausted test login allowance without spending credentials.
  await page.route(
    origin + "/api/debug/sandbox",
    (route) =>
      route.fulfill({
        status: 429,
        headers: { "retry-after": "2" },
        json: { ok: false },
      }),
    { times: 1 },
  );
  await sample.click();
  const delayed = controls
    .getByRole("status")
    .filter({ hasText: /Try again at|再试/ });
  await delayed.waitFor({ timeout: 3000 });
  assert(await sample.isDisabled());
  assert(
    await controls
      .getByRole("button", { name: /View live|看线上/ })
      .isEnabled(),
  );
  await delayed.waitFor({ state: "hidden", timeout: 5500 });
  assert(await sample.isEnabled());
  const result = page.waitForResponse(
    (r) => r.url() === origin + "/api/debug/sandbox",
  );
  await sample.click();
  assert.equal((await result).status(), 200);
  await page.waitForEvent("domcontentloaded");
  const get = async (path) => {
    const r = await page.request.get(origin + "/api/" + path);
    assert.equal(r.status(), 200, path);
    return r.json();
  };
  const user = (await get("auth/get-session")).user;
  assert.equal(user.name, "Alex");
  assert.match(user.id, /^dev-alex-[a-f0-9]{12}$/);
  assert.ok(
    (await get("catalog/search?q=MATH%201151&term=1268&campus=col")).courses
      .length,
  );
  assert.ok(
    (
      await get(
        "catalog/course?mode=snapshot&subject=MATH&catalog=1151&term=1268&campus=col",
      )
    ).course,
  );
  assert.ok((await get("syllabus?resource=document&code=example123")).data);
  assert.ok(
    (await get("evaluations?subject=MATH&catalog=1151&campus=COL")).metrics,
  );
  assert.ok((await get("rmp/professors/123")).reviews.length > 1);
  assert.ok((await get("planning/backup")).plan);
  assert.ok((await get("calendar/links")).links.length >= 2);
  assert.ok((await get("admin/users")).total >= 4);
  assert.equal((await get("admin/history")).ready, true);
  assert.ok((await get("popular")).items.length);
  const publicLists = await get("lists");
  assert.ok(publicLists.more && publicLists.lists.length > 1);
  const guide = await get("lists?id=12345678-1234-4234-8234-123456789abc");
  assert.ok(guide.content.groups.length >= 2);
  assert.ok(
    (await get("lists?scope=mine")).lists.some(
      (list) => list.visibility === "private",
    ),
  );
  assert.ok((await get("lists?scope=following")).lists.length > 1);
  const thread = await get("community?kind=rmp-review&id=12301&details=1");
  assert.equal(thread.access, "publish");
  assert.ok(thread.items.length > 1);
  assert.ok((await get("admin/feedback")).items.length >= 6);
  assert.ok((await get("admin/community")).items.length > 1);
  const live = controls.getByRole("button", { name: /View live|看线上/ });
  await toggle.waitFor();
  if (!(await live.isVisible())) await toggle.click();
  await live.click();
  await page.waitForURL((url) => url.origin !== origin);
  const back = controls.getByRole("button", { name: /Back to local|返回本地/ });
  await toggle.waitFor();
  if (!(await back.isVisible())) await toggle.click();
  await back.click();
  await page.waitForURL(origin + "/rmp/123");
  assert.equal((await get("auth/get-session")).user.id, user.id);
  await page.goto(origin + "/admin/users");
  await page
    .getByText(
      /修改仅作用于开发账号|changes apply only to development accounts/,
    )
    .waitFor();
  await page.goto(origin + "/admin/rmp");
  await page
    .getByText(/^(开发数据库|Development database)$/)
    .first()
    .waitFor();
  await page.goto(origin + "/?q=Drawing&term=1272&campus=col");
  await page.waitForFunction(() =>
    sessionStorage.getItem("course-atlas:last-search-id:v1"),
  );
  await page.goto(origin + "/history");
  const localHistory = () =>
    page.evaluate(() => [
      localStorage.getItem("course-atlas:history:v1"),
      localStorage.getItem("course-atlas:history-enabled:v1"),
      sessionStorage.getItem("course-atlas:last-search-id:v1"),
    ]);
  const initial = await localHistory();
  assert.match(initial[0], /Drawing/i);
  const demoHistory = controls.getByLabel(/Sample history|最近记录样例/);
  if (!(await demoHistory.isVisible())) await toggle.click();
  await demoHistory.check();
  await page
    .getByText(/Sample activity · resets on reload|样例记录 · 刷新重置/)
    .first()
    .waitFor();
  await demoHistory.focus();
  await page.keyboard.press("Escape");
  await demoHistory.waitFor({ state: "hidden" });
  await page
    .locator("main")
    .getByText(/CSE 2221 · Software I/)
    .first()
    .waitFor();
  await page.getByRole("button", { name: /^(History on|记录已开启)$/ }).click();
  await page
    .getByRole("button", { name: /^(History off|记录已关闭)$/ })
    .waitFor();
  assert.deepEqual(await localHistory(), initial);
  if (!(await demoHistory.isVisible())) await toggle.click();
  await demoHistory.uncheck();
  await page
    .getByText(/On this device · 90 days|保存在此设备 · 90 天/)
    .first()
    .waitFor();
  assert.deepEqual(await localHistory(), initial);
  await demoHistory.focus();
  await page.keyboard.press("Escape");
  await page.goto(origin + "/lists?create=1");
  const action = (name, scope = page) =>
    scope.getByRole("button", { name }).first();
  await action(/Add courses|添加课程/).click();
  const picker = page.getByRole("dialog").first();
  const initialCode = picker.getByRole("searchbox", {
    name: /Course code or topic|课程代码或主题/,
  });
  await initialCode.fill("MATH 1150");
  const prereq = picker.getByRole("button", {
    name: /^(Prerequisite|先修课程)$/,
  });
  assert.equal(await prereq.count(), 1);
  await prereq.click();
  await picker.locator('input[name="prereq"]').fill("MTAH1151");
  await picker.getByRole("option", { name: "MATH 1151", exact: true }).click();
  await action(/^(Apply filters|应用筛选)$/, picker).click();
  await picker.locator("[data-search-match]").first().waitFor();
  assert.equal(await initialCode.inputValue(), 'prereq:"MATH 1151"');
  await picker.getByText(/^(Saved items|我的收藏)$/).click();
  const folder = picker.getByLabel(/^(Saved folder|收藏夹)$/);
  await folder.click();
  await page.getByRole("option", { name: /先修与实验/ }).click();
  await picker.locator("li").nth(2).waitFor();
  assert.equal(await picker.locator("li").count(), 3);
  await action(/Add remaining|添加剩余/, picker).click();
  await folder.click();
  await page.getByRole("option", { name: /教师与大纲/ }).click();
  await picker
    .getByText(/No saved courses or sections here|这里没有已收藏的课程或班次/)
    .waitFor();
  await folder.click();
  await page.getByRole("option", { name: /Unfiled|未归类/ }).click();
  await picker.locator("li").first().waitFor();
  assert.equal(await picker.locator("li").count(), 1);
  await action(/^(Done|完成)$/, picker).click();
  assert.equal(await page.locator("textarea[maxlength='1000']").count(), 3);
  for (const name of aliases) {
    const remote = new URL(origin);
    remote.hostname = name;
    const phone = await browser.newPage({
      viewport: { width: 375, height: 810 },
      isMobile: true,
      hasTouch: true,
    });
    phone.on("pageerror", (e) => errors.push(e.message));
    await phone.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.hostname !== name) return r.abort();
      if (
        url.port !== remote.port &&
        url.pathname.startsWith("/api/") &&
        url.pathname !== "/api/debug/source"
      )
        return r.fulfill({ status: 403, json: {} });
      return r.continue();
    });
    await phone.goto(remote.origin + "/popular");
    const tools = phone.locator("[data-debug-tools]");
    const panel = tools.locator("button").first();
    async function tap(pattern) {
      const action = tools.getByRole("button", { name: pattern });
      await panel.waitFor();
      if (!(await action.isVisible())) await panel.tap();
      await action.tap({ timeout: 10000 });
    }
    const login = phone.waitForResponse(
      (r) => r.url() === remote.origin + "/api/debug/sandbox",
    );
    await tap(/Jordan/);
    assert.equal((await login).status(), 200);
    await phone.waitForEvent("domcontentloaded");
    const session = () =>
      phone.evaluate(
        async () =>
          (await (await fetch("/api/auth/get-session")).json()).user.name,
      );
    assert.equal(await session(), "Jordan");
    assert.equal(
      await phone.evaluate(
        async () => (await fetch("/api/admin/feedback")).status,
      ),
      403,
      "Jordan does not have the administrator role on " + name,
    );
    await panel.tap();
    await tools.getByRole("button", { name: /Jordan/ }).waitFor();
    await tools
      .locator('button[aria-current="true"]')
      .filter({ hasText: "Jordan" })
      .waitFor();
    assert(
      await tools.getByRole("button", { name: /Jordan/ }).isDisabled(),
      "the current user cannot create another session by tapping the same account",
    );
    assert.equal(
      await tools.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      true,
      "the sample picker fits the phone",
    );
    const previewResponse = phone.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().isNavigationRequest() &&
        url.hostname === name &&
        url.port !== remote.port
      );
    });
    await tap(/View live|看线上/);
    await phone.waitForURL(
      (url) => url.hostname === name && url.port !== remote.port,
    );
    if (process.env.DEV_TEST_LOOPBACK_ONLY === "1") {
      const response = await previewResponse;
      assert.equal(response.status(), 403);
      assert.deepEqual(await response.json(), { error: "preview_read_only" });
      await phone.goBack();
    } else {
      assert.equal((await previewResponse).status(), 200);
      await tap(/Back to local|返回本地/);
    }
    await phone.waitForURL(remote.origin + "/popular");
    assert.equal(await session(), "Jordan");
    await phone.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Local fixtures, real sign-in and read-only preview round trip passed",
  );
} finally {
  await browser.close();
}
