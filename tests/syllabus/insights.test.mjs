import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { extractSyllabusSchedule } from "../../src/lib/syllabus/insights.ts";

test("turns source week paragraphs into complete timeline entries and preserves legends", () => {
  const text =
    "Syllabus - Course Schedule\n* TIA is TechIn Action\nWeek 1- TIA Chapter 1 (Technology In a Changing Word)\nWeek 2 - TIA Chapter 2 (Looking at Computers: Understanding the Parts)\nWeek 3 - Go! PowerPoint Chapter 1";
  const result = extractSyllabusSchedule({
    title: "Course Schedule",
    text,
    html: `<h2>Syllabus - Course Schedule</h2>${text
      .split("\n")
      .slice(1)
      .map((p) => `<p>${p}</p>`)
      .join("")}`,
  });
  assert.equal(result.items.length, 3);
  assert.equal(result.note, "* TIA is TechIn Action");
  assert.equal(result.items[1].weekStart, 2);
  assert.equal(
    result.items[1].topic,
    "TIA Chapter 2 (Looking at Computers: Understanding the Parts)",
  );
});
test("keeps table ranges, overlapping weeks and original order while dropping empty rows", () => {
  const html =
    "<h2>Syllabus - Course Schedule</h2><table><tr><td>Week</td><td>Topic</td></tr><tr><td>11-12</td><td>Language</td></tr><tr><td>12</td><td>Exhibitions</td></tr><tr><td>13–16</td><td>Final project</td></tr><tr><td><br></td><td><br></td></tr></table>";
  const { items } = extractSyllabusSchedule({
    title: "Course Schedule",
    html,
    text: "",
  });
  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((item) => [item.weekStart, item.weekEnd]),
    [
      [11, 12],
      [12, 12],
      [13, 16],
    ],
  );
});
test("retains dated schedules without inventing week numbers and leaves unstructured prose intact", () => {
  const html =
    "<table><tr><th>Date</th><th>Topic</th></tr><tr><td>Aug 26</td><td>Introduction &amp; questions</td></tr></table>";
  const { items } = extractSyllabusSchedule({
    title: "Calendar",
    html,
    text: "",
  });
  assert.equal(items[0].weekStart, null);
  assert.equal(items[0].topic, "Introduction & questions");
  assert.equal(
    extractSyllabusSchedule({
      title: "Schedule",
      html: "<p>The schedule will be announced.</p>",
      text: "The schedule will be announced.",
    }).items.length,
    0,
  );
});

test("HISTORY 2231 keeps weekly topics separate from dated reading lists and all source links", () => {
  const html = readFileSync(
    new URL("./history-schedule.fixture.html", import.meta.url),
    "utf8",
  );
  const { items } = extractSyllabusSchedule({
    title: "Course Schedule",
    html,
    text: "",
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].topic, "Introduction, Geography, and Sources");
  assert.equal(items[0].sessions.length, 2);
  assert.equal(items[0].sessions[0].label, "August 25th");
  assert.equal(
    items[0].sessions[0].blocks[0].parts[0].text,
    "No assigned readings",
  );
  assert.equal(items[0].sessions[1].label, "August 27th");
  assert.equal(items[0].sessions[1].blocks.length, 3);
  assert(
    items[0].sessions[1].blocks[0].parts[0].text.includes(
      "https://sourcebooks.fordham.edu/source/leo4-ind850.asp",
    ),
  );
  assert.equal(items[1].sessions[0].label, "September 1st");
  assert.equal(items[1].sessions[1].label, "September 3rd");
  assert(!items[0].topic.includes("August"));
});
test("date paragraphs and line breaks keep dates without invented weeks or swallowed linked readings", () => {
  const html =
    '<h2>Schedule</h2><p>Tue, Aug. 25: Introduction<br>Read the <a href="https://example.edu/reading">assigned chapter</a></p><p>27 August: Discussion</p><p>09/01: Quiz</p>';
  const { items } = extractSyllabusSchedule({
    title: "Schedule",
    html,
    text: "",
  });
  assert.deepEqual(
    items.map((item) => item.label),
    ["Tue, Aug. 25", "27 August", "09/01"],
  );
  assert(items.every((item) => item.weekStart === null));
  assert.equal(
    items[0].blocks[0].parts.find((part) => part.href)?.href,
    "https://example.edu/reading",
  );
  assert.equal(items[0].topic, "Introduction");
});
test("dates in readings are not interpreted as sessions and an empty weekly title retains its dates", () => {
  const html =
    "<p>Week 8:</p><p>October 13th: Mid-Term Exam.</p><ul><li>A history of May 18, 1096</li></ul><p>October 15th: Autumn Break, NO CLASS</p>";
  const { items } = extractSyllabusSchedule({
    title: "Schedule",
    html,
    text: "",
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].topic, "");
  assert.equal(items[0].sessions.length, 2);
  assert.equal(items[0].sessions[0].blocks.length, 2);
});

test("list-based schedules and topic links remain structured", () => {
  const { items } = extractSyllabusSchedule({
    title: "Schedule",
    text: "",
    html: '<ul><li>Week 1: Intro <a href="https://osu.edu/reading">reading</a></li><li>August 25: Discussion</li><li>Week 2: Questions</li></ul>',
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].sessions[0].label, "August 25");
  assert.equal(
    items[0].topicParts.find((part) => part.href)?.href,
    "https://osu.edu/reading",
  );
});

test("serialized week paragraphs, W ranges, modules and explicitly headed bare weeks do not merge", () => {
  const parse = (html) =>
    extractSyllabusSchedule({ title: "Schedule", html, text: "" }).items;
  const inline = parse(
    "<p>weeks 1-2 scientific revolution; week 3 chemistry/geology; week 4 biology</p>",
  );
  assert.equal(inline.length, 3);
  assert.equal(inline[0].topic, "scientific revolution");
  assert.equal(inline[2].weekStart, 4);
  assert.deepEqual(
    parse("<p>W1-2 Tuning our Attention</p><p>W3-4 Tuning into Others</p>").map(
      (i) => i.weekEnd,
    ),
    [2, 4],
  );
  const modules = parse(
    "<p>Module 00: Introductions</p><p>Module 1: Theories</p>",
  );
  assert.equal(modules.length, 2);
  assert(modules.every((i) => i.weekStart === null));
  assert.equal(modules[0].topic, "Introductions");
  const bare = parse(
    "<p>Week and topic</p><p>1-2 development of work plan</p><p>3-13 regular meetings</p>",
  );
  assert.equal(bare.length, 2);
  assert.equal(bare[1].weekEnd, 13);
  const dates = parse(
    "<p>August 26. E100. Intro</p><p>September 2. E100. PM Week</p>",
  );
  assert.equal(dates.length, 2);
  assert.equal(dates[0].topic, "E100. Intro");
});

const sourceSchedule = (html) =>
  extractSyllabusSchedule({ title: "Course Schedule", html, text: "" }).items;

test("keeps the archive's week lists and ranges distinct in both languages", async () => {
  const { formatScheduleLabel } =
    await import("../../src/lib/syllabus/insights.ts");
  for (const [heading, english, chinese] of [
    ["Week 1 & 2", "Weeks 1 and 2", "第 1、2 周"],
    ["Week 9 & 11", "Weeks 9 and 11", "第 9、11 周"],
    ["Weeks 11, 12, & 13", "Weeks 11, 12 and 13", "第 11、12、13 周"],
    ["Weeks 2, 6 and 7", "Weeks 2, 6 and 7", "第 2、6、7 周"],
    ["Weeks 4–5, 8–9", "Weeks 4–5 and 8–9", "第 4–5、8–9 周"],
    ["Weeks 8 – 13, and 15", "Weeks 8–13 and 15", "第 8–13、15 周"],
    ["Week1/Week2", "Weeks 1 and 2", "第 1、2 周"],
    ["Weeks 1 + 2", "Weeks 1 and 2", "第 1、2 周"],
    ["Week # 4", "Week 4", "第 4 周"],
    ["Week: THREE", "Week 3", "第 3 周"],
    ["Week XIV", "Week 14", "第 14 周"],
    ["Weeks Three to Eleven", "Weeks 3–11", "第 3–11 周"],
    ["(Week 4)", "Week 4", "第 4 周"],
    ["Topics for Week 5", "Week 5", "第 5 周"],
    ["First week", "Week 1", "第 1 周"],
    ["Week 4 ~ Week 10", "Weeks 4–10", "第 4–10 周"],
    ["Week 12/13", "Weeks 12 and 13", "第 12、13 周"],
    ["• Week 4", "Week 4", "第 4 周"],
    ["第2至4周", "Weeks 2–4", "第 2–4 周"],
  ]) {
    const [item, ...additional] = sourceSchedule(
      "<p>" +
        heading +
        " - <a href='https://example.edu/topic'>Discussion</a></p>",
    );
    assert.equal(item?.topic, "Discussion", heading);
    assert.equal(additional.length, 0, heading);
    assert.equal(
      item.topicParts.find((p) => p.href)?.text,
      "Discussion",
      heading,
    );
    assert.equal(formatScheduleLabel(item, "en"), english, heading);
    assert.equal(formatScheduleLabel(item, "zh"), chinese, heading);
  }
});

test("preserves dates, decimals and qualified labels and reads bare weeks only with column evidence", async () => {
  const { formatScheduleLabel } =
    await import("../../src/lib/syllabus/insights.ts");
  const [w1, w2, w3] = sourceSchedule(
    "<p>Week 1 - 8/25 to 8/30</p><p>Week 2, 9/3: Exam</p><p>Week 3 & 4 - Lab</p>",
  );
  assert.deepEqual(
    [w1.weekEnd, w1.topic, w2.weekEnd, w2.topic],
    [1, "8/25 to 8/30", 2, "9/3: Exam"],
  );
  assert.equal(formatScheduleLabel(w3, "zh"), "第 3、4 周");
  const table = (head, label) =>
    sourceSchedule(
      "<table><tr><th>" +
        head +
        "</th><th>Topic</th></tr><tr><td>" +
        label +
        "</td><td>Readings</td></tr></table>",
    ).at(-1);
  assert.equal(
    formatScheduleLabel(table("Week(s)", "13 & 15"), "zh"),
    "第 13、15 周",
  );
  assert.equal(
    formatScheduleLabel(table("Week", "Week 3 (9/7–9/13)"), "zh"),
    "第 3 周 (9/7–9/13)",
  );
  for (const label of ["8/25", "W 8/26", "WEEK 1.1"])
    assert.equal(formatScheduleLabel(table("Date", label), "zh"), label);
  assert.equal(table("Class", "2 and 4").weekStart, null);
  assert.equal(
    sourceSchedule("<p>What we will do in week 4 depends on the weather.</p>")
      .length,
    0,
  );
});

test("restores single-column table rows and bare-week outlines without discarding readings or links", () => {
  const items = sourceSchedule(
    '<h2>Schedule</h2><table><tr><td>Week One</td></tr><tr><td><a href="https://example.edu/read">Reading</a></td></tr><tr><td>Week Two</td></tr></table>',
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].blocks[0].parts[0].href, "https://example.edu/read");
  const outline = sourceSchedule(
    "<p>Week(s) Topics</p><p>1-2 Intro</p><p>3 to 5 Project</p>",
  );
  assert.deepEqual(
    outline.map((i) => [i.weekStart, i.weekEnd, i.topic]),
    [
      [1, 2, "Intro"],
      [3, 5, "Project"],
    ],
  );
});

test("reads explicitly repeated trailing week labels and leaves references in prose alone", async () => {
  const { formatScheduleLabel } =
    await import("../../src/lib/syllabus/insights.ts");
  const items = sourceSchedule(
    "<p>Chapter 1: <a href='https://example.edu/intro'>Introduction</a> Week 1</p><p>Chapter 2: Methods Week 2</p>",
  );
  assert.deepEqual(
    items.map((i) => [formatScheduleLabel(i, "zh"), i.topic]),
    [
      ["第 1 周", "Chapter 1: Introduction"],
      ["第 2 周", "Chapter 2: Methods"],
    ],
  );
  assert.equal(items[0].topicParts.find((p) => p.href)?.text, "Introduction");
  assert.equal(
    sourceSchedule(
      "<p>Review material before Week 4</p><p>Work is due in Week 6</p>",
    ).length,
    0,
  );
});

test("keeps date-led weeks, dotted subweek identifiers and teaching days in the source's own units", () => {
  const items = sourceSchedule(
    "<p>Week of August 24: Field work</p><p>Week of August 31: Debrief</p>",
  );
  assert.deepEqual(
    items.map((i) => [i.label, i.weekStart, i.topic]),
    [
      ["Week of August 24", null, "Field work"],
      ["Week of August 31", null, "Debrief"],
    ],
  );
  const dated = sourceSchedule("<p>W 8/26: Welcome</p><p>W 9/2: Review</p>");
  assert.deepEqual(
    dated.map((i) => i.label),
    ["W 8/26", "W 9/2"],
  );
  const units = sourceSchedule(
    "<p>Week 1.1: Intro</p><p>Week 1.2: More</p><p>Days 3 and 4: Practice</p><p>Unit IV: Closing</p>",
  );
  assert.deepEqual(
    units.map((i) => [i.label, i.topic, i.weekStart]),
    [
      ["Week 1.1", "Intro", null],
      ["Week 1.2", "More", null],
      ["Days 3 and 4", "Practice", null],
      ["Unit IV", "Closing", null],
    ],
  );
});

test("uses each table's own header when class numbers and week numbers coexist", async () => {
  const { formatScheduleLabel } =
    await import("../../src/lib/syllabus/insights.ts");
  const items = sourceSchedule(
    "<table><tr><td>Fall schedule</td><td></td></tr><tr><td>Week</td><td>Topic</td></tr><tr><td>4 and 6</td><td>Lab</td></tr></table><table><tr><td>Class</td><td>Topic</td></tr><tr><td>2</td><td>Studio</td></tr></table>",
  );
  assert.equal(
    formatScheduleLabel(
      items.find((i) => i.topic === "Lab"),
      "zh",
    ),
    "第 4、6 周",
  );
  assert.equal(
    formatScheduleLabel(
      items.find((i) => i.topic === "Studio"),
      "zh",
    ),
    "2",
  );
});

test("handles the archive's glued headings, explicit week zero and open-ended or suffixed source labels", async () => {
  const { formatScheduleLabel } =
    await import("../../src/lib/syllabus/insights.ts");
  for (const [line, label, topic] of [
    ["Week 1Inequalities", "第 1 周", "Inequalities"],
    ["WK14Nov 23-27", "第 14 周", "Nov 23-27"],
    ["WK1_Intro", "第 1 周", "Intro"],
    ["Week 00 - Auditions", "第 0 周", "Auditions"],
    ["Weeks 5+: project execution", "第 5 周起", "project execution"],
    ["Weeks 13-15+: Presentations", "Weeks 13-15+", "Presentations"],
    ["Week 8f: Special Topic", "Week 8f", "Special Topic"],
    ["Week 16/Finals Week: Wrap-up", "Week 16/Finals Week", "Wrap-up"],
    [
      "Week of August 24th-28th: Field work",
      "Week of August 24th-28th",
      "Field work",
    ],
  ]) {
    const [item] = sourceSchedule("<p>" + line + "</p>");
    assert.ok(item, line);
    assert.equal(formatScheduleLabel(item, "zh"), label, line);
    assert.equal(item.topic, topic, line);
  }
  const date = sourceSchedule(
    "<table><tr><td>Week/Date</td><td>Topic</td></tr><tr><td>27 August</td><td>Meet</td></tr></table>",
  )[0];
  assert.equal(formatScheduleLabel(date, "zh"), "27 August");
});
