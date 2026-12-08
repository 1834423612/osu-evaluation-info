import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { DEFAULT_ACADEMIC_GLOSSARY } from "../../src/lib/translation/glossary.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const base = process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000";
const output = process.env.TRANSLATION_TEST_OUTPUT ?? "/tmp";
await mkdir(output, { recursive: true });
const course = {
  id: "translation-fixture",
  courseId: "001234",
  subject: "PSYCH",
  subjectName: "Psychology",
  catalogNumber: "1100",
  title: "Introduction to Psychology",
  description:
    [
      "Explore how psychologists study attention, learning, and memory.",
      "Weekly lab sessions examine research methods and the interpretation of evidence.",
      "The professor offers extra credit during office hours.",
    ].join("\n"),
  creditsMin: 3,
  creditsMax: 3,
  campus: "Columbus",
  campusCode: "col",
  term: "Spring 2027",
  termCode: "1272",
  academicCareer: "Undergraduate",
  attributes: ["Level 1 CCP course"],
  sections: [
    {
      id: "fixture-section",
      classNumber: "12345",
      section: "0010",
      component: "LEC",
      instructionMode: "P",
      enrollmentStatus: "Open",
      enrollmentTotal: 10,
      waitlistTotal: 0,
      session: "Regular",
      sessionCode: "1",
      instructors: [],
      meetings: [],
    },
  ],
  sectionsPartial: false,
};
const syllabusEntry = {
  code: "glossary123",
  entityId: "8b896204-936a-41f3-8fc8-f0a0e63c7ee9",
  termId: "97895acd-b121-469b-a6bc-1bd0b9059f69",
  termName: "Spring 2027",
  termCode: "1272",
  subject: "PSYCH",
  catalogNumber: "1100",
  classNumber: "12345",
  sectionIdentifier: "0010",
  title: "Introduction to Psychology",
  subtitle: "",
  visibility: "general_public",
  hasUploads: false,
};
const syllabusDocument = {
  entry: syllabusEntry,
  snapshotId: "6edc5037-bd43-4e05-8f95-d08385a3976f",
  modifiedAt: "2026-11-01T10:00:00Z",
  components: [
    {
      id: "c69b8e20-e448-435d-bc41-64d5e0987c9e",
      type: "text",
      order: 0,
      locale: "en-US",
      html: "<h2>Grading</h2><p>Extra credit adds bonus points to your course grade.</p>",
    },
  ],
};
const catalog = {
  courses: [course],
  page: 1,
  nextCursor: null,
  hasMore: false,
  totalItems: 1,
  matchedSections: 1,
  totalCourses: 1,
  totalPages: 1,
  capped: false,
  filters: [],
  terms: [{ code: "1272", label: "Spring 2027" }],
  source: "fixture",
  fetchedAt: new Date().toISOString(),
  evaluationStatus: "unavailable",
};
try {
  for (const [width, language] of [
    [1440, "zh"],
    [390, "zh"],
    [320, "en"],
    [390, "en"],
    [1440, "en"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      locale: "zh-CN",
      hasTouch: width < 600,
      isMobile: width < 600,
    });
    await context.addInitScript((language) => {
      localStorage.setItem("course-atlas:locale:v1", language);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
      localStorage.setItem("course-atlas:translation-model:v1", "auto");
      delete window.Translator;
    }, language);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [],
      modes = [];
    let glossaryRevision = 0;
    const translatedTerm = () =>
      ["额外加分", "课程加分", "教学加分", "奖励加分"][glossaryRevision];
    const descriptionLines = () => [
      "了解心理学家如何研究注意力、学习和记忆。",
      "每周实验课介绍研究方法与证据解读。",
      "教授在答疑时间提供" + translatedTerm() + "机会。",
    ];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === new URL(base).origin
        ? route.continue()
        : route.abort(),
    );
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (path === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            development: false,
            accountId: null,
            expiresAt: null,
          },
        });
      if (path === "/api/catalog") return route.fulfill({ json: catalog });
      if (path === "/api/catalog/course")
        return route.fulfill({
          json: {
            course,
            sourceMode: "mirror",
            snapshotAt: "2026-11-01T00:00:00Z",
          },
        });
      if (path === "/api/catalog/facets")
        return route.fulfill({ json: { filters: [] } });
      if (path === "/api/rmp/summaries") {
        const { courses } = route.request().postDataJSON();
        return route.fulfill({
          json: {
            summaries: Object.fromEntries(
              courses.map(({ id }) => [
                id,
                {
                  status: "available",
                  identityBasis: "verified",
                  profileCount: 1,
                  tags: [{ tag: "extra credit", count: 3 }],
                  difficulty: 2,
                  quality: 4,
                  qualityCount: 3,
                  difficultyCount: 3,
                  difficultyPeriod: "recent",
                  reviewCount: 3,
                  matchedInstructorCount: 1,
                  requestedInstructorCount: 1,
                  recentSince: "2024-01-01",
                },
              ]),
            ),
          },
        });
      }
      if (path === "/api/translate/glossary")
        return route.fulfill({
          json: {
            ...DEFAULT_ACADEMIC_GLOSSARY,
            revision: glossaryRevision,
            version: `academic-v1:${glossaryRevision}`,
            entries: [{ en: "extra credit", zh: translatedTerm() }],
          },
        });
      if (path === "/api/syllabus") {
        const resource = new URL(route.request().url()).searchParams.get(
          "resource",
        );
        return route.fulfill({
          json: {
            source: "official-relay",
            fetchedAt: "2026-11-01T00:00:00Z",
            data:
              resource === "terms"
                ? []
                : resource === "entries"
                  ? [syllabusEntry]
                  : syllabusDocument,
          },
        });
      }
      if (path === "/api/syllabus/revisions")
        return route.fulfill({ json: { revisions: [], data: [] } });
      if (path === "/api/translate") {
        const { items, mode } = route.request().postDataJSON();
        modes.push(mode);
        return route.fulfill({
          json: {
            version: 1,
            results: items.map(({ id, target, text }) => ({
              id,
              target,
              status: "translated",
              provider: text === "extra credit" ? "bilibili-9b" : text === "Grading" ? "ollama" : "bilibili-35b",
              translation:
                text === "extra credit"
                  ? translatedTerm()
                  : text === course.description
                    ? descriptionLines().join("\\r\\n")
                    : `教授在答疑时间提供${translatedTerm()}机会。`,
              cache: glossaryRevision ? "hit" : "miss",
              durationMs: 1,
            })),
          },
        });
      }
      return route.fulfill({ json: {} });
    });
    await page.goto(base, { waitUntil: "networkidle" });
    const control = page.locator("[data-translation-settings]").first();
    await control.scrollIntoViewIfNeeded();
    if (width < 600) await control.tap();
    else await control.click();
    const descriptions = await page
      .locator("[data-translation-popover] [role=menuitemcheckbox]")
      .evaluateAll((rows) =>
        rows.map((row) => {
          const hint = row.nextElementSibling;
          const titleStyle = getComputedStyle(row);
          const hintStyle = getComputedStyle(hint);
          return {
            text: hint.textContent,
            titleSize: parseFloat(titleStyle.fontSize),
            titleColor: titleStyle.color,
            hintSize: parseFloat(hintStyle.fontSize),
            hintColor: hintStyle.color,
            leading: hintStyle.lineHeight,
            fits: hint.scrollWidth <= hint.clientWidth + 1,
          };
        }),
      );
    assert.equal(descriptions.length, 2);
    for (const hint of descriptions) {
      assert(
        hint.hintSize >= 12 &&
          hint.hintSize <= 13 &&
          hint.hintSize < hint.titleSize,
      );
      assert.equal(hint.leading, "18px");
      assert.notEqual(hint.hintColor, hint.titleColor);
      assert(hint.fits);
    }
    console.log(width, language, JSON.stringify(descriptions));
    await page.locator("[data-translation-popover]").screenshot({
      path: `${output}/translation-options-${width}-${language}.png`,
    });
    const modelTrigger = page.getByRole("menuitem", {
      name: /^(翻译模型|Translation model)/,
    });
    if (width >= 600) {
      await modelTrigger.focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() =>
        document.activeElement?.matches(
          '[data-translation-model][aria-checked="true"]',
        ),
      );
      await page.keyboard.press("ArrowLeft");
      assert.equal(await modelTrigger.getAttribute("aria-expanded"), "false");
      assert(
        await modelTrigger.evaluate((node) => document.activeElement === node),
      );
      await page.keyboard.press("Enter");
      await page.locator("[data-translation-model-menu]").waitFor();
      await page.keyboard.press("Escape");
      assert(
        await modelTrigger.evaluate((node) => document.activeElement === node),
      );
    }
    if (width < 600) await modelTrigger.tap();
    else await modelTrigger.click();
    const nine = page.locator('[data-translation-model="bilibili-9b"]');
    await nine.waitFor();
    assert.equal(
      await page.locator('[data-translation-model="bilibili-35b"]').count(),
      1,
    );
    const menu = page.locator("[data-translation-model-menu]");
    const menuIcons = new Map();
    for (const item of await menu.locator("[data-translation-model]").all()) {
      menuIcons.set(await item.getAttribute("data-translation-model"), await item.locator("svg").first().innerHTML());
    }
    assert.equal(menuIcons.size, 6);
    assert.equal(new Set(menuIcons.values()).size, 5, "only the two Bilibili models share a mark");
    assert.equal(await menu.getAttribute("role"), "menu");
    assert.equal(await modelTrigger.getAttribute("aria-haspopup"), "menu");
    assert.equal(await modelTrigger.getAttribute("aria-controls"), await menu.getAttribute("id"));
    const parentBounds = await modelTrigger.locator('xpath=ancestor::*[@role="menu"][1]').boundingBox();
    const bounds = await menu.boundingBox();
    if (width >= 600) assert(bounds.x >= parentBounds.x + parentBounds.width - 1 || bounds.x + bounds.width <= parentBounds.x + 1);
    for (const item of await menu.locator('[role^="menuitem"]:not([data-disabled])').all()) {
      await item.scrollIntoViewIfNeeded();
      assert(await item.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), `the nested menu receives input at ${await item.textContent()}`);
    }
    if (width < 600) {
      await menu.getByRole("menuitem", {name:language === "zh" ? "返回设置" : "Back to settings"}).tap();
      await menu.waitFor({state:"hidden"});
      await modelTrigger.tap();
      await menu.waitFor();
    }
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
    const overflow = await menu.evaluate(
      (element) => element.scrollWidth > element.clientWidth + 1,
    );
    assert.equal(overflow, false);
    await menu.evaluate(async (element) => {
      await Promise.all(
        element
          .getAnimations()
          .map((animation) => animation.finished.catch(() => undefined)),
      );
    });
    for (const option of [
      nine,
      page.locator('[data-translation-model="bilibili-35b"]'),
    ]) {
      const svg = option.locator("svg").first();
      assert.equal(
        await svg.locator("path").getAttribute("fill"),
        "currentColor",
      );
      assert.equal(
        await svg.evaluate((el) => getComputedStyle(el).color),
        "rgb(163, 47, 98)",
      );
      assert.equal(
        await option
          .locator("span")
          .filter({ hasText: /^Bilibili (翻译|Translation) API$/ })
          .last()
          .evaluate((el) => getComputedStyle(el).color),
        "rgb(163, 47, 98)",
      );
    }
    await page.screenshot({
      path: `${output}/bilibili-model-menu-${width}-${language}.png`,
    });
    await page.locator('[data-translation-model="google"]').click();
    await control.click();
    assert.equal(await modelTrigger.locator("svg").first().innerHTML(), menuIcons.get("google"));
    await modelTrigger.click();
    if (width < 600) await nine.tap();
    else await nine.click();
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("course-atlas:translation-model:v1"),
      ),
      "bilibili-9b",
    );
    await control.click();
    assert.equal(
      await modelTrigger
        .locator("svg")
        .first()
        .evaluate((el) => getComputedStyle(el).color),
      "rgb(163, 47, 98)",
    );
    await page.keyboard.press("Escape");
    await page.locator("[data-translation-action]").first().click();
    const provider = page
      .locator('[data-translation-provider="bilibili-35b"]')
      .first();
    await provider.waitFor();
    const providerName = language === "zh" ? "Bilibili 翻译 API" : "Bilibili Translation API";
    assert.equal(await provider.innerText(), providerName);
    assert.match(await provider.getAttribute("title"), /Index-Translate-35B-A3B/);
    const preview = page.locator("[data-preview]").first();
    const translated = preview.locator("[lang]");
    const toggle = preview.getByRole("button", { name: language === "zh" ? /^(展开|收起)简介$/ : /^Show (more|less)$/ });
    assert.equal(await translated.textContent(), descriptionLines().join("\n"));
    const clamp = (element) => element.evaluate((node) => getComputedStyle(node).webkitLineClamp);
    assert.equal(await clamp(translated), "1");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(await toggle.evaluate((node) => node.closest("[data-translation-copy]")), null);
    assert.equal(await clamp(translated), "none");
    assert(await translated.evaluate((n) => n.clientHeight >= parseFloat(getComputedStyle(n).lineHeight) * 3 - 1));
    await preview.screenshot({ path: `${output}/translation-expanded-${width}-${language}.png` });
    await toggle.click();
    await preview.locator("[data-translation-settings]").click();
    await page.locator('[data-analytics-action="translation_mode_replace"]').click();
    assert.equal(await clamp(translated), "2");
    await toggle.click();
    assert.equal(await clamp(translated), "none");
    await toggle.click();
    await preview.locator("[data-translation-visible]").click();
    assert.equal(await clamp(preview.locator("[data-translation-copy]")), "2");
    await toggle.click();
    assert.equal(await preview.locator("[data-translation-copy]").textContent(), course.description);
    await toggle.click();
    await preview.locator("[data-translation-action]").click();
    await translated.waitFor();
    assert.equal(await translated.textContent(), descriptionLines().join("\n"));
    assert.deepEqual(modes, ["bilibili-9b"], "cached re-show does not request another translation");
    if (language === "en") {
      await page.locator('[data-analytics-action="course_open"]').first().click();
      const detail = page.getByRole("dialog").locator(".full-description");
      const size = (locator) => locator.evaluate((el) => getComputedStyle(el).fontSize);
      const mobile = width <= 800;
      const tag = page.getByRole("dialog").getByRole("list", { name: "Course attributes" }).getByRole("listitem").first();
      const tagSize = await size(tag);
      const expectedCopy = mobile ? tagSize : "16px";
      const expectedLabel = mobile ? tagSize : "13px";
      const source = detail.locator("[data-translation-copy]:not([lang])");
      const action = detail.locator("[data-translation-action]");
      const actionLabel = action.locator("span");
      assert.equal(await size(source), expectedCopy);
      assert.equal(await size(actionLabel), expectedLabel);
      await action.click();
      const detailText = detail.locator("[lang]");
      await detailText.waitFor();
      assert.equal(await detailText.textContent(), descriptionLines().join("\n"));
      assert.equal(await clamp(detailText), "none");
      const providerLabel = detail.locator("[data-translation-provider] > span");
      const checkDetailType = async () => {
        assert.equal(await size(detailText), expectedCopy);
        assert.equal(await size(actionLabel), expectedLabel);
        assert.equal(await size(providerLabel), expectedLabel);
        assert(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      };
      await checkDetailType();
      await detail.locator("[data-translation-settings]").click();
      await page.locator('[data-analytics-action="translation_mode_bilingual"]').click();
      assert.equal(await size(source), expectedCopy);
      await checkDetailType();
      if (mobile) {
        await page.setViewportSize({ width: 700, height: 1000 });
        await checkDetailType();
        await page.setViewportSize({ width, height: 1000 });
      }
      assert.equal(await detail.getByRole("button", { name: "Show more" }).count(), 0);
      if (width === 320) {
        await page.route("**/api/catalog?*", (route) =>
          route.fulfill({ json: { ...catalog, courses: [{ ...course, description: "Short." }] } }),
        );
        await page.goto(base, { waitUntil: "networkidle" });
        await preview.getByText("Short.", { exact: true }).waitFor();
        assert.equal(await toggle.count(), 0, "short previews need no expansion action");
      }
      assert.deepEqual(errors, []);
      await context.close();
      continue;
    }
    assert.deepEqual(modes, ["bilibili-9b"]);
    const cloud = page.locator("[data-rmp-cloud]").first();
    const cloudButton = cloud.locator("[data-rmp-cloud-translate]");
    await cloudButton.click();
    await cloud
      .locator("[data-cloud-word]")
      .filter({ hasText: "额外加分" })
      .waitFor();
    const cloudSource = cloud.locator('[data-translation-provider="bilibili-9b"]');
    assert.equal(await cloudSource.innerText(), providerName);
    assert.match(await cloudSource.getAttribute("title"), /Index-Translate-9B/);
    // The same mounted control must retranslate after an operator updates terminology.
    glossaryRevision = 1;
    await cloudButton.click();
    await cloudButton.click();
    await cloud
      .locator("[data-cloud-word]")
      .filter({ hasText: "课程加分" })
      .waitFor();
    await page.locator("[data-translation-action]").first().click();
    await page.locator("[data-translation-action]").first().click();
    await translated.filter({ hasText: "教授在答疑时间提供课程加分机会。" }).waitFor();
    assert.equal(await translated.textContent(), descriptionLines().join("\n"));
    assert.deepEqual(modes, [
      "bilibili-9b",
      "bilibili-9b",
      "bilibili-9b",
      "bilibili-9b",
    ]);
    await page.locator("[data-translation-action]").first().click();
    await page.locator("[data-translation-action]").first().click();
    await page.locator("[data-translation-visible]").first().waitFor();
    assert.equal(
      modes.length,
      4,
      "unchanged glossary reuses the displayed result",
    );
    if (language === "zh") {
      await page
        .getByRole("button", { name: "教学大纲", exact: true })
        .first()
        .click();
      const highlights = page.getByRole("region", { name: "大纲速览" });
      const sectionButton = highlights.getByRole("button", {
        name: "翻译此分区",
        exact: true,
      });
      await sectionButton.click();
      await highlights
        .getByText("教授在答疑时间提供课程加分机会。", { exact: true })
        .first()
        .waitFor();
      assert.equal(await highlights.locator('[data-translation-provider="bilibili-35b"]').innerText(), providerName);
      assert.equal(await highlights.locator('[data-translation-provider="ollama"]').innerText(), "kjch ai service");
      glossaryRevision = 2;
      await highlights
        .getByRole("button", { name: "查看原文", exact: true })
        .click();
      await highlights
        .getByRole("button", { name: "查看译文", exact: true })
        .click();
      await highlights
        .getByText("教授在答疑时间提供教学加分机会。", { exact: true })
        .first()
        .waitFor();
      await page
        .getByRole("button", { name: "展开大纲翻译", exact: true })
        .click();
      const fullButton = page.getByRole("button", {
        name: "翻译全文",
        exact: true,
      });
      const modelSelect = page.getByRole("combobox", { name: /^翻译服务/ });
      for (const [model, icon] of menuIcons) {
        await modelSelect.click();
        const option = page.locator(`[data-choice-value="${model}"]`);
        const optionIcons = await option.locator("svg").evaluateAll((nodes) =>
          nodes.filter((node) => !node.closest("[data-slot=select-item-indicator]")).map((node) => node.innerHTML),
        );
        assert.deepEqual(optionIcons, [icon], `the syllabus option displays the ${model} icon`);
        if (model === "chrome") {
          assert.equal(await option.getAttribute("aria-disabled"), "true", "this browser has no Translator API");
          await page.keyboard.press("Escape");
          continue;
        }
        await option.click();
        assert.equal(await modelSelect.locator("svg").first().innerHTML(), icon, `selected ${model} icon`);
      }
      await modelSelect.click();
      await page.getByRole("option", { name: "Bilibili 翻译 API · Index-Translate · 9B", exact: true }).click();
      const fullDocumentStart = modes.length;
      await fullButton.click();
      const frame = page.frameLocator("[data-syllabus-viewer] iframe");
      await frame
        .getByText("教授在答疑时间提供教学加分机会。", { exact: true })
        .first()
        .waitFor();
      const documentControls = fullButton.locator("xpath=ancestor::section[1]");
      const documentSource = documentControls.locator('[data-translation-provider="bilibili-35b"]');
      assert.equal(await documentControls.locator('[data-translation-provider="ollama"]').innerText(), "kjch ai service");
      assert.equal(await documentSource.innerText(), providerName);
      assert.equal(await documentSource.locator("svg").innerHTML(), menuIcons.get("bilibili-35b"));
      assert.equal(await documentControls.locator('[data-translation-provider="ollama"] svg').innerHTML(), menuIcons.get("ollama"));
      assert.match(await documentSource.getAttribute("title"), /Index-Translate-35B-A3B/);
      const requestsBeforeReplay = modes.length;
      await documentControls.getByRole("button", { name: "查看原文", exact: true }).click();
      await fullButton.click();
      await documentSource.waitFor();
      assert.equal(await documentControls.locator('[data-translation-provider="ollama"]').innerText(), "kjch ai service");
      assert.equal(modes.length, requestsBeforeReplay, "cached document retains its actual providers");
      glossaryRevision = 3;
      await fullButton.click();
      await frame
        .getByText("教授在答疑时间提供奖励加分机会。", { exact: true })
        .first()
        .waitFor();
      assert.ok(
        modes.length > fullDocumentStart,
        "document translation reaches the chosen provider",
      );
      assert.ok(
        modes.slice(fullDocumentStart).every((mode) => mode === "bilibili-9b"),
        JSON.stringify(modes.slice(fullDocumentStart)),
      );
      console.log(
        "PASS syllabus sections and document regenerate after live glossary changes without a reload or model change",
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: both models fit; 9B preference persists; actual 35B failover source is visible`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
