import assert from "node:assert/strict";
import { syntheticPdf } from "./synthetic-pdf.mjs";
import { course as catalogCourse } from "../user-data/fixtures.mjs";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  serializePlan,
} from "../../src/lib/planning/model.ts";

async function checkPendingAssignment(page, plan) {
  const alternative = {
    id: "other-workspace",
    title: "Second plan",
    plan: emptyPlan(),
  };
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: PLAN_STORAGE_KEY,
    value: serializePlan({ ...plan, scenarios: [alternative] }),
  });
  await page.reload();
  await page.getByText("Saved on this device", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  const panel = page.getByRole("region", {
    name: "Degree requirements",
    exact: true,
  });
  await panel.getByRole("searchbox").fill("MATH1151");

  const release = Promise.withResolvers();
  const settled = Promise.withResolvers();
  const url = /\/api\/catalog\/course\?.*$/;
  const hold = async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get("subject") !== "MATH" || query.get("catalog") !== "1151")
      return route.fallback();
    await release.promise;
    try {
      await route.fulfill({
        json: {
          course: {
            ...catalogCourse,
            termCode: query.get("term"),
            campusCode: query.get("campus").toUpperCase(),
            creditsMin: 5,
            creditsMax: 5,
          },
        },
      });
    } finally {
      settled.resolve();
    }
  };
  await page.route(url, hold);
  try {
    const lookup = page.waitForRequest((request) => {
      const { pathname, searchParams } = new URL(request.url());
      return (
        pathname === "/api/catalog/course" &&
        searchParams.get("subject") === "MATH" &&
        searchParams.get("catalog") === "1151"
      );
    });
    await Promise.all([
      lookup,
      panel.getByRole("button", { name: /^Add MATH 1151 / }).click(),
    ]);
    await page
      .getByRole("combobox", { name: "Choose planning workspace" })
      .click();
    await page
      .getByRole("option", { name: alternative.title, exact: true })
      .click();

    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        if (this.name === "second-plan.pdf") {
          await new Promise((resolve) => {
            window.resumeImport = resolve;
          });
        }
        return read.call(this);
      };
    });
    await page.locator('input[type="file"][accept*="pdf"]').setInputFiles({
      name: "second-plan.pdf",
      mimeType: "application/pdf",
      buffer: syntheticPdf(),
    });
    await page.waitForFunction(() => typeof window.resumeImport === "function");
    release.resolve();
    await settled.promise;
    await page.evaluate(() => window.resumeImport());
    await page
      .getByText("1 reports imported. Your plan is ready.", { exact: true })
      .waitFor({ timeout: 90000 });
    const saved = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PLAN_STORAGE_KEY,
    );
    const second = saved.scenarios.find(
      (row) => row.id === alternative.id,
    ).plan;
    assert.ok(second.documents.length > 0);
    for (const workspace of [saved, second]) {
      assert.equal(
        workspace.allocations.some(
          (row) => row.requirementId === "calculus-planned",
        ),
        false,
      );
      assert.equal(
        workspace.semesters.some((semester) =>
          semester.courses.some(
            (course) => course.subject === "MATH" && course.number === "1151",
          ),
        ),
        false,
      );
    }
  } finally {
    release.resolve();
    await page.unroute(url, hold);
  }
}

export async function checkRequirementTree(
  page,
  evidenceDir = "/tmp/planning-evidence",
) {
  const screenshotStyle =
    "nextjs-portal, [data-debug-tools], [data-language-notice] {visibility:hidden !important}";
  async function capturePanel(panel, name) {
    // Capture the component in document coordinates without scrolling it under the sticky toolbar.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.mouse.move(0, 0);
    const clip = await panel.boundingBox();
    assert.ok(clip);
    await page.screenshot({
      path: `${evidenceDir}/${name}.png`,
      fullPage: true,
      clip,
      style: screenshotStyle,
    });
  }
  await page.route("**/api/catalog/course?**", (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get("subject") !== "MATH" || query.get("catalog") !== "1151")
      return route.fallback();
    return route.fulfill({
      json: {
        course: {
          ...catalogCourse,
          termCode: query.get("term"),
          campusCode: query.get("campus").toUpperCase(),
          creditsMin: 5,
          creditsMax: 5,
        },
      },
    });
  });
  const plan = emptyPlan();
  for (const mode of ["planned", "official"]) {
    const documentId = "audit-" + mode;
    const programId = "science-" + mode;
    plan.documents.push({
      id: documentId,
      source: "expanded-audit",
      auditMode: mode,
      pdfOrigin: "export",
      catalogTerm: null,
    });
    plan.programs.push({
      id: programId,
      documentId,
      title:
        mode === "planned" ? "Computer Science - CSE" : "Mathematics - MATH",
      code: mode === "planned" ? "CSE" : "MATH",
      declaration: "declared",
      appliedVersion: "AU2026",
      catalogTerm: "Autumn2026",
      remainingCredits: null,
    });
    const rule = (id, parentId, title, kind, status, alternatives = []) => ({
      id: id + "-" + mode,
      parentId: parentId && parentId + "-" + mode,
      programId,
      documentId,
      title,
      kind,
      reportedStatus: status,
      alternatives,
      page: 1,
      minimumCredits: null,
      minimumCourses: null,
    });
    plan.requirements.push(
      rule("core", null, "Core studies", "all", "remaining"),
      rule("math", "core", "Mathematics sequence", "any", "remaining"),
      rule("calculus", "math", "Calculus", "courses", "remaining", [
        { subject: "MATH", number: "1151" },
      ]),
      rule("writing", "core", "Writing", "courses", "completed"),
    );
  }
  plan.programs.push({
    ...plan.programs[0],
    id: "statistics-planned",
    title: "Statistics - STAT",
    code: "STAT",
  });
  plan.requirements.push({
    ...plan.requirements[2],
    programId: "statistics-planned",
    id: "statistics-core",
    parentId: null,
    title: "Statistics core",
    alternatives: [{ subject: "STAT", number: "3201" }],
  });
  await checkPendingAssignment(page, plan);
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: PLAN_STORAGE_KEY,
    value: serializePlan(plan),
  });
  await page.reload();
  await page.getByText("Saved on this device", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  const panel = page
    .getByRole("region", { name: "Degree requirements" })
    .and(page.locator("section:not([data-compact])"));
  await panel
    .getByRole("heading", { name: "Computer Science", exact: true })
    .waitFor();
  await capturePanel(panel, "requirements-desktop-en");
  const programs = panel.getByRole("combobox", { name: /^Program/ });
  await programs.click();
  await page
    .getByRole("option", { name: "Statistics - STAT", exact: true })
    .click();
  await panel.getByRole("button", { name: /^Statistics core/ }).waitFor();
  await programs.click();
  await page
    .getByRole("option", { name: "Computer Science - CSE", exact: true })
    .click();
  const root = panel.getByRole("button", { name: /^Core studies/ });
  const math = panel.getByRole("button", { name: /^Mathematics sequence/ });
  const calculus = panel.getByRole("button", { name: /^Calculus/ });
  const marker = root.locator(':scope > [data-status="remaining"]');
  assert.equal(
    await marker.evaluate((el) => getComputedStyle(el).borderTopColor),
    "rgb(165, 62, 70)",
  );
  assert.equal(
    await root.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(244, 246, 242)",
  );
  await panel.getByRole("button", { name: "Collapse all" }).click();
  await root.focus();
  await root.press("ArrowRight");
  await root.press("ArrowRight");
  assert.equal(
    await math.evaluate((node) => node === document.activeElement),
    true,
  );
  await math.press("ArrowRight");
  await math.press("ArrowRight");
  assert.equal(
    await calculus.evaluate((node) => node === document.activeElement),
    true,
  );
  const search = panel.getByRole("searchbox", {
    name: "Find a requirement or course",
  });
  await search.fill("math1151");
  await panel.getByRole("button", { name: "MATH 1151", exact: true }).waitFor();
  assert.equal(await root.getAttribute("aria-expanded"), "true");
  assert.equal(
    await panel.getByRole("button", { name: /^Writing/ }).count(),
    0,
  );
  await search.fill("no such subject");
  await panel.getByText("No matching requirements").waitFor();
  await panel.getByRole("button", { name: "Show all requirements" }).click();
  await panel.getByRole("button", { name: "Completed 1" }).click();
  const writing = panel.getByRole("button", { name: /^Writing/ });
  await writing.waitFor();
  if ((await writing.getAttribute("aria-expanded")) === "false")
    await writing.press("ArrowRight");
  const writingPanel = page.locator(
    '[id="' + (await writing.getAttribute("aria-controls")) + '"]',
  );
  await writingPanel.locator("summary").waitFor();
  await writing.press("ArrowRight");
  assert.ok(
    await writingPanel.evaluate((node) =>
      node.contains(document.activeElement),
    ),
  );
  assert.equal(await calculus.count(), 0);
  await panel.getByRole("button", { name: "Official", exact: true }).click();
  await panel
    .getByRole("heading", { name: "Mathematics", exact: true })
    .waitFor();
  assert.equal(await search.inputValue(), "");
  await page.setViewportSize({ width: 320, height: 900 });
  await panel.getByRole("button", { name: /Status breakdown/ }).click();
  await panel.getByRole("button", { name: "Remaining 1" }).click();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  // Choose a non-default destination before inspecting the course. The
  // action, inspector and persisted allocation must all use the same pair.
  const destination = page.getByRole("group", { name: "Course destination" });
  const semester = destination.getByRole("combobox", {
    name: "Target semester",
  });
  const originalTerm = (await semester.innerText()).trim();
  await semester.click();
  const next = page
    .locator('[role="option"][data-choice-value][data-state="unchecked"]')
    .first();
  const expectedTerm = await next.getAttribute("data-choice-value");
  assert.match(expectedTerm, /^(Spring|Summer|Autumn)20\d{2}$/);
  const semesterLabel = expectedTerm.replace(/20\d{2}$/, " $&");
  assert.notEqual(semesterLabel, originalTerm);
  await next.click();
  assert.equal((await semester.innerText()).trim(), semesterLabel);
  const campus = destination.getByRole("combobox", { name: "Target campus" });
  await campus.click();
  await page.locator('[role="option"][data-choice-value="MNS"]').click();
  assert.match(await campus.innerText(), /Mansfield/);
  const target = semesterLabel + " · MNS";
  await search.fill("ＭＡＴＨ１１５１");
  const addLabel = await panel
    .getByRole("button", { name: /^Add MATH 1151 / })
    .getAttribute("aria-label");
  assert.equal(addLabel, "Add MATH 1151 " + target);

  await panel.getByRole("button", { name: "MATH 1151", exact: true }).click();
  const inspector = page.getByRole("dialog");
  await inspector.getByText("MATH 1151 · " + target, { exact: true }).waitFor();
  await inspector
    .getByRole("button", { name: /Add to selected semester/ })
    .click();
  await page.waitForFunction(
    ({ key, expectedTerm }) => {
      const saved = JSON.parse(localStorage.getItem(key));
      const allocation = saved.allocations.find(
        (item) => item.requirementId === "calculus-official" && item.confirmed,
      );
      return (
        allocation &&
        saved.schedule.campuses?.[expectedTerm] === "MNS" &&
        saved.semesters.some(
          (semester) =>
            semester.term?.replace(/ /g, "") === expectedTerm &&
            semester.courses.some(
              (course) =>
                course.id === allocation.courseId &&
                course.subject === "MATH" &&
                course.number === "1151",
            ),
        )
      );
    },
    { key: PLAN_STORAGE_KEY, expectedTerm },
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await panel.getByRole("button", { name: "Official", exact: true }).click();
  await search.fill("MATH1151");
  await panel.getByText(/In plan · /).waitFor();
  assert.match(await calculus.innerText(), /BDP Remaining/);
  assert.equal(
    await panel.getByRole("button", { name: /^Add MATH 1151/ }).count(),
    0,
  );
  const placement = await page.evaluate((key) => {
    const plan = JSON.parse(localStorage.getItem(key));
    const semester = plan.semesters.find((s) =>
      s.courses.some((c) => c.subject === "MATH"),
    );
    const id = semester.courses.find((c) => c.subject === "MATH").id;
    const group = plan.schedule.groups.find(
      (g) => g.requirementId === "calculus-official",
    );
    return { term: semester.term, id, credits: group.credits[id] };
  }, PLAN_STORAGE_KEY);
  assert.equal(placement.credits, 5);
  await panel.getByRole("button", { name: "Planned", exact: true }).click();
  await search.fill("math1151");
  await panel
    .getByRole("button", { name: /^Assign to requirement MATH 1151/ })
    .click();
  await page.waitForFunction(
    ({ key, id, term }) => {
      const plan = JSON.parse(localStorage.getItem(key));
      const rows = plan.semesters.flatMap((s) =>
        s.courses
          .filter((c) => c.subject === "MATH")
          .map((c) => ({ id: c.id, term: s.term })),
      );
      return (
        rows.length === 1 &&
        rows[0].id === id &&
        rows[0].term === term &&
        plan.allocations.some(
          (a) =>
            a.courseId === id &&
            a.requirementId === "calculus-planned" &&
            a.confirmed,
        )
      );
    },
    { key: PLAN_STORAGE_KEY, ...placement },
  );
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await panel.getByRole("button", { name: "Official", exact: true }).click();
  await page
    .getByRole("button", { name: "Switch to Chinese", exact: true })
    .click();
  await page.setViewportSize({ width: 320, height: 900 });
  const chinese = page.getByRole("region", { name: "学业要求", exact: true });
  await chinese.getByRole("searchbox", { name: "查找要求或课程" }).fill("");
  await chinese.getByRole("button", { name: /状态分布/ }).click();
  await chinese.getByRole("button", { name: "待完成 1" }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await capturePanel(chinese, "requirements-mobile-zh");
  // An audit can list an alternative with a title without placing it on the student's plan.
  const degree = emptyPlan();
  degree.documents.push(plan.documents[0]);
  degree.programs.push({
    ...plan.programs[0],
    title: "Information Systems - BSBUSADM - INFOSYS-BS",
  });
  const degreeRule = (
    id,
    parentId,
    title,
    status,
    courses = [],
    kind = "courses",
  ) => ({
    ...plan.requirements[0],
    id,
    parentId,
    title,
    reportedStatus: status,
    kind,
    minimumCourses: kind === "courses" && courses.length === 1 ? 1 : null,
    alternatives: courses.map(([subject, number]) => ({ subject, number })),
  });
  const record = (
    subject,
    number,
    title,
    status,
    evidenceRole = "observation",
  ) => ({
    id: (subject + number).toLowerCase().replaceAll(".", "-"),
    subject,
    number,
    title,
    status,
    evidenceRole,
    kind: "course",
    credits: 3,
    page: 1,
  });
  degree.semesters.push(
    {
      term: "Autumn2026",
      reportedCredits: null,
      courses: [
        record("MATH", "1131", "Calculus for Business", "in-progress"),
        record("MATH", "1151", "Calculus", "unknown", "option"),
      ],
    },
    {
      term: null,
      reportedCredits: null,
      creditOrigin: "transfer",
      courses: [
        record("ECON", "2001.01", "Principles of Microeconomics", "completed"),
      ],
    },
    {
      term: "Autumn2027",
      reportedCredits: null,
      courses: [record("ACCTMIS", "2200", "Financial Accounting", "planned")],
    },
    {
      term: "Spring2027",
      reportedCredits: null,
      courses: [
        record(
          "CSE",
          "2111",
          "Modeling and Problem Solving with Spreadsheets and Databases",
          "planned",
        ),
      ],
    },
  );
  degree.requirements.push(
    degreeRule(
      "foundation",
      null,
      "Business Foundation Courses",
      "remaining",
      [],
      "all",
    ),
    degreeRule(
      "calculus-choice",
      "foundation",
      "MATH 1131 or 1151 Calculus",
      "in-progress",
      [
        ["MATH", "1131"],
        ["MATH", "1151"],
      ],
      "any",
    ),
    degreeRule(
      "microecon",
      "foundation",
      "ECON 2001.01 Principles of Microeconomics",
      "completed",
      [["ECON", "2001.01"]],
    ),
    degreeRule(
      "accounting",
      "foundation",
      "ACCTMIS 2200 Financial Accounting",
      "planned",
      [["ACCTMIS", "2200"]],
    ),
    degreeRule("stats", "foundation", "STAT 1430 Statistics", "remaining", [
      ["STAT", "1430"],
    ]),
    degreeRule(
      "sheets",
      "foundation",
      "CSE 2111 Modeling and Problem Solving with Spreadsheets and Databases",
      "remaining",
      [["CSE", "2111"]],
    ),
    degreeRule(
      "writing-choice",
      "foundation",
      "Advanced Writing Literacy",
      "planned",
      [],
      "any",
    ),
    degreeRule(
      "writing-group",
      "foundation",
      "Writing and Information Literacy",
      "completed",
      [],
      "any",
    ),
    degreeRule("core", null, "Major Core", "remaining", [], "all"),
    degreeRule(
      "business",
      "core",
      "Business Skills & Environment",
      "remaining",
      [],
      "courses",
    ),
    degreeRule("survey", null, "University Survey", "remaining", [], "all"),
    degreeRule("grad", null, "Graduation Requirements", "remaining", [], "all"),
  );
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: PLAN_STORAGE_KEY,
    value: serializePlan(degree),
  });
  await page.reload();
  const progress = page.getByRole("button", {
    name: /^(Progress|进度|学业进度)$/,
  });
  await progress.click();
  const toChinese = page.getByRole("button", {
    name: "Switch to Chinese",
    exact: true,
  });
  if (await toChinese.isVisible()) await toChinese.click();
  const business = page.getByRole("region", { name: "学业要求", exact: true });
  await business
    .getByRole("button", { name: /^Business Foundation Courses/ })
    .waitFor();
  const outline = business.getByRole("list", { name: "学位要求目录" });
  const candidate = outline.getByRole("button", {
    name: "MATH 1151",
    exact: true,
  });
  assert.match(await candidate.innerText(), /Calculus/);
  const statusColors = {
    "calculus-choice": "rgb(146, 88, 35)",
    microecon: "rgb(51, 114, 83)",
    accounting: "rgb(62, 90, 172)",
  };
  for (const [id, color] of Object.entries(statusColors)) {
    const mark = outline.locator(`[data-rule-id="${id}"] > [data-status]`);
    assert.equal(
      await mark.evaluate((el) => getComputedStyle(el).backgroundColor),
      color,
    );
  }
  assert.match(
    await outline.locator('[data-rule-id="microecon"]').innerText(),
    /转学学分/,
  );
  assert.match(
    await outline.locator('[data-rule-id="sheets"]').innerText(),
    /BDP 待完成/,
  );
  await outline.getByRole("button", { name: /^Major Core/ }).click();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    const layout = await outline.evaluate((el) => {
      const row = el.querySelector('[data-rule-id="microecon"]');
      const badge = row.querySelector("strong");
      const placed = row.querySelector(
        '[data-status="completed"]:not(:first-child)',
      );
      const b = badge.getBoundingClientRect(),
        p = placed.getBoundingClientRect();
      const overflow = [...el.querySelectorAll("button, summary")]
        .filter((node) => node.getClientRects().length)
        .some(
          (node) =>
            node.getBoundingClientRect().right >
            el.getBoundingClientRect().right + 1,
        );
      return {
        overflow,
        sameLine: Math.abs(b.y - p.y) < 8,
        documentOverflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert.equal(
      layout.overflow || layout.documentOverflow,
      false,
      `overflow at ${width}px`,
    );
    if (width === 1440) assert.equal(layout.sameLine, true);
    await capturePanel(outline, "business-tree-" + width);
  }
}
