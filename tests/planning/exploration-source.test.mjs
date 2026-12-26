import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  extractDirectory,
  extractField,
  extractCriteriaFields,
  extractExamples,
  extractSurvey,
  extractTimeline,
  sync,
} from "../../scripts/planning/exploration.mjs";
const timeline = [
  "<p>Summer term does <strong>not</strong> count against the timeline.</p>",
  "<table><caption>EXP Timeline by student type</caption><thead><tr><th>Student type</th><th>EXP timeline</th></tr></thead>",
  "<tbody><tr><td>Regional campus change, transfer or major change students</td><td>2 semesters</td></tr>",
  "<tr><td>New first-semester freshmen</td><td>5 semesters</td></tr>",
  "<tr><td>New first-semester freshmen honors students or student-athletes</td><td>3 semesters</td></tr></tbody></table>",
].join("");
const directory = [
  "<h4>Option 1: University Exploration</h4>",
  '<a href="http&#58;//exploration.osu.edu/">University Exploration</a>',
  '<a href="/majors-and-academics/majors/detail/252">University Exploration – Undecided/Exploring</a>',
  ...[334, 336, 335, 333, 258, 257].map(
    (id) =>
      '<li><a href="http&#58;//undergrad.osu.edu/majors-and-academics/majors/detail/' +
      id +
      '">Path &amp; ' +
      id +
      "</a></li>",
  ),
  "<h4>Option 2: Undecided majors within a college or school</h4>",
  '<a href="/majors-and-academics/majors/detail/247">Business Administration, Undecided</a>',
].join("");

function detail(id, extra = "") {
  const general = id === "252";
  const heading = general
    ? "Undecided/Exploring"
    : "Path &amp; " + id + " Exploration";
  const body = general
    ? "<h4>General Exploration</h4>"
    : "<p>Sample majors:</p><ul><li>First &amp; Second</li><li>History</li>" +
      extra +
      "</ul>";
  return (
    "<h1>University Exploration – " +
    heading +
    "</h1><p>Program: University Exploration</p>" +
    body +
    "<h2>Curriculum</h2><ul><li>Excluded</li></ul>"
  );
}

const courses = {
  "new-first-year-students":
    "<h1>New first year students</h1><h3>EXP 1122.07 survey course</h3><p>All Ohio State students take a survey course in their first term as a Buckeye.</p><p>EXP 1122.07 is a 2 credit hour class.</p>",
  "new-transfer-students":
    "<h1>New transfer students</h1><h3>EXP 1133.04 survey course</h3><p>All Ohio State students take a survey course in their first term as a Buckeye.</p><p>EXP 1133.04 is a 1 credit-hour asynchronous online class.</p>",
  "new-campus-change-students":
    "<h1>New campus change students</h1><h3>EXP 2100 option</h3><p>EXP 2100 is an optional 1 credit-hour class for campus change students.</p>",
};
test("campus-change orientation is optional and cannot become the required external transfer survey", () => {
  const html = courses["new-campus-change-students"];
  const change = extractSurvey(html, "campusChange");
  assert.equal(change.course, "EXP 2100");
  assert.equal(change.optional, true);
  assert.equal(change.credits, 1);
  assert.throws(() => extractSurvey(html, "transfer"));
  assert.throws(() =>
    extractSurvey(html.replace("an optional", "a required"), "campusChange"),
  );
  assert.throws(() =>
    extractSurvey(html.replace("2100 option", "2200 option"), "campusChange"),
  );
  const first = extractSurvey(courses["new-first-year-students"], "firstYear");
  assert.equal(first.optional, false);
  assert.equal(first.credits, 2);
  assert.equal(first.course, "EXP 1122.07");
  assert.equal(
    extractSurvey(courses["new-transfer-students"], "transfer").course,
    "EXP 1133.04",
  );
});

test("the EXP timeline follows student identities, not row positions or a frozen four-term default", () => {
  assert.deepEqual(extractTimeline(timeline), {
    firstYear: 5,
    honorsOrAthlete: 3,
    change: 2,
    summerCounts: false,
  });
  for (const invalid of [
    timeline.replace("does <strong>not</strong>", "does"),
    timeline + "<p>Summer term counts against the timeline.</p>",
    timeline + "<ul><li>Summer now counts toward the timeline.</li></ul>",
    timeline.replace("or student-athletes", ""),
    timeline.replace("5 semesters", "0 semesters"),
    timeline.replace("2 semesters", "2 years"),
    timeline.replace(
      "</tbody>",
      "<tr><td>New first-semester freshmen</td><td>4 semesters</td></tr></tbody>",
    ),
  ])
    assert.throws(() => extractTimeline(invalid));
});

test("only EXP entries have reviewed plan IDs, independent of list order or college undecided programs", () => {
  const tracks = extractDirectory(directory);
  assert.equal(tracks.length, 7);
  assert.deepEqual(
    tracks.find((t) => t.code === "SCITEC-PRE"),
    {
      code: "SCITEC-PRE",
      name: "Path & 334",
      url: "https://undergrad.osu.edu/majors-and-academics/majors/detail/334",
    },
  );
  const scitec = tracks.find((t) => t.code === "SCITEC-PRE");
  assert.deepEqual(extractExamples(detail("334"), scitec), [
    "First & Second",
    "History",
  ]);
  assert.deepEqual(
    extractExamples(
      detail("252"),
      tracks.find((t) => t.code === "EXPLORING"),
    ),
    [],
  );
  assert.throws(() => extractExamples(detail("335"), scitec));
  assert.throws(() =>
    extractExamples(detail("334").replace("Sample majors:", "Minors"), scitec),
  );
  assert.throws(() =>
    extractExamples(detail("334", "<li>History</li>"), scitec),
  );
  for (const invalid of [
    directory.replace("detail/334", "detail/333"),
    directory.replace("detail/334", "detail/999"),
    directory.replace("detail/334", "detail/334?op=replace"),
    directory.replace("undergrad.osu.edu", "undergrad.osu.edu.invalid"),
    directory.replace("Option 2", "Option 3"),
    directory.replace("Path &amp; 334", "Path &amp; 335"),
    directory + directory,
  ])
    assert.throws(() => extractDirectory(invalid));
});

const areas = [
  "Arts, innovation and creativity",
  "Behavior, culture and context",
  "Education and public service",
  "Health professions",
  "Management and industry",
  "Science, technology and the environment",
];
const areaPath = (name) =>
  name.toLowerCase().replaceAll(",", "").replaceAll(" ", "-");
const link = (id, name) =>
  '<li><a href="https://undergrad.osu.edu/majors-and-academics/majors/detail/' +
  id +
  '">' +
  name +
  "</a></li>";
const focusPage = (area) =>
  "<h1>" +
  area +
  "</h1><h2>" +
  area +
  " majors</h2><ul>" +
  link(329, "Data Analytics") +
  link(329, "Data Analytics") +
  '<li><a href="https://undergrad.osu.edu.invalid/majors-and-academics/majors/detail/88">Business - Information Systems</a></li>' +
  "</ul><h3>Computing-related minors:</h3><ul>" +
  link(1, "Business - Accounting") +
  "</ul><h2>Other minors</h2>" +
  link(116, "Nursing");
const criteria =
  "<h2>Side nav bar</h2><h1>Majors by criteria to enter</h1><h2>Application required</h2>" +
  areas
    .map(
      (area) =>
        "<h3>" +
        area.replace(", technology and the ", ", technology and ") +
        " majors with applications</h3><ul>" +
        link(88, "Business - Information Systems") +
        "</ul>",
    )
    .join("") +
  "<h2>Side nav bar</h2><ul>" +
  link(116, "Nursing") +
  "</ul>";

test("EXP focus areas use reviewed Admission IDs with explicit boundaries, never minors, nav links or lookalike hosts", () => {
  assert.deepEqual(extractField(focusPage(areas[5]), "SCITEC-PRE"), [
    "DATA-BS",
  ]);
  assert.deepEqual(
    extractField(
      focusPage(areas[4]).replace(
        link(329, "Data Analytics"),
        link(330, "Business - Economics"),
      ),
      "MIEXPL-PRE",
    ),
    ["DATA-BS", "ECONBUS-BS"],
  );
  assert.throws(() => extractField(focusPage(areas[0]), "SCITEC-PRE"));
  assert.throws(() =>
    extractField(
      focusPage(areas[5]).replace("Other minors", "More information"),
      "SCITEC-PRE",
    ),
  );
  assert.throws(() =>
    extractField(
      focusPage(areas[0]).replaceAll("detail/329", "detail/12345"),
      "AID-PRE",
    ),
  );
  assert.throws(() =>
    extractField(
      focusPage(areas[0]).replaceAll("Data Analytics", "Nursing"),
      "AID-PRE",
    ),
  );
  assert.deepEqual(extractCriteriaFields(criteria).get("HLTHPR-PRE"), [
    "INFOSYS-BS",
  ]);
  assert.throws(() =>
    extractCriteriaFields(
      criteria.replace("Health professions majors", "Unreviewed majors"),
    ),
  );
});

test("certificates and unrelated sidebars cannot silently create degree associations", () => {
  const extras =
    "<h2>Certificates and clubs</h2><ul>" + link(116, "Nursing") + "</ul>";
  const topic = focusPage(areas[5]).replace(
    "<h2>Other minors",
    extras + "<h2>Other minors",
  );
  assert.deepEqual(extractField(topic, "SCITEC-PRE"), ["DATA-BS"]);
  assert.throws(() =>
    extractCriteriaFields(
      criteria.replaceAll(
        "majors with applications",
        "majors with minor options",
      ),
    ),
  );
  assert.throws(() =>
    extractCriteriaFields(
      criteria.replace("Application required", "Graduate students only"),
    ),
  );
  const limited =
    "<h2>Majors in the College of Engineering</h2><h3>Limited space programs</h3><ul><li>Mechanical Engineering</li></ul>";
  assert.deepEqual(
    extractField(
      topic.replace("<h2>Other minors", limited + "<h2>Other minors"),
      "SCITEC-PRE",
    ),
    ["DATA-BS", "MECHENG-BS"],
  );
  assert.deepEqual(
    extractField(
      focusPage(areas[0]).replace(
        "<h2>Other minors",
        limited + "<h2>Other minors",
      ),
      "AID-PRE",
    ),
    ["DATA-BS"],
  );
});

test("read-only checks, scope changes and incomplete source responses never replace the last reviewed EXP snapshot", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "osu-exp-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const target = pathToFileURL(join(dir, "snapshot.json"));
  let extra = "";
  const load = async (url) => {
    if (url.endsWith("/majors-by-criteria-to-enter/")) return criteria;
    const area = areas.find((a) => url.endsWith("/" + areaPath(a) + "/"));
    if (area) return focusPage(area);
    return url.endsWith("/undecided")
      ? directory
      : url.endsWith("/exp-timeline/")
        ? timeline
        : (courses[url.split("/").at(-2)] ??
          detail(url.split("/").at(-1), extra));
  };
  await assert.rejects(sync({ target, load }), /changed/i);
  assert.deepEqual(await readdir(dir), []);
  await sync({ target, load, write: true });
  await sync({ target, load });
  const original = await readFile(target, "utf8");
  extra = "<li>Public Affairs</li>";
  await assert.rejects(sync({ target, load }), /changed/i);
  assert.equal(await readFile(target, "utf8"), original);
  await sync({ target, load, write: true });
  const saved = await readFile(target, "utf8");
  assert.equal(JSON.parse(saved).fields.length, 6);
  await assert.rejects(
    sync({
      target,
      write: true,
      load: async (url) =>
        (await load(url)).replaceAll(
          link(329, "Data Analytics"),
          link(116, "Nursing"),
        ),
    }),
    /missing/i,
  );
  assert.equal(await readFile(target, "utf8"), saved);
  assert.ok(
    JSON.parse(saved)
      .tracks.find((t) => t.code === "SCITEC-PRE")
      .examples.includes("Public Affairs"),
  );
  extra = "";
  await assert.rejects(sync({ target, load, write: true }), /missing/i);
  await assert.rejects(
    sync({
      target,
      load: async (url) =>
        url.endsWith("334") ? "<h1>Not found</h1>" : load(url),
      write: true,
    }),
  );
  assert.equal(await readFile(target, "utf8"), saved);
  extra = "<li>Public Affairs</li><li>Finance</li>";
  await assert.rejects(
    sync({
      target,
      write: true,
      load: async (url) => {
        if (url.endsWith("334")) await writeFile(target, original);
        return load(url);
      },
    }),
    /changed during refresh/i,
  );
  assert.equal(await readFile(target, "utf8"), original);
  assert.deepEqual(await readdir(dir), ["snapshot.json"]);
});
