import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import * as lookup from "../../src/lib/course-conversions/search.ts";

const course = (subject, number, title) => ({ subject, number, title });
const oldArts = course("ArtsCol", "350", "Financial Accounting");
const make = (group, page, quarter, semester, note = "") => ({
  group,
  page,
  quarter,
  semester,
  note,
  relation: "listed",
  raw: note || "Listed in the original guide.",
});
const rows = [
  make(
    "a",
    3,
    oldArts,
    course("ACCAD", "3350", "Hist of Animation"),
    "Consult an advisor for the combined courses.",
  ),
  make(
    "a",
    3,
    course("ArtsCol", "629", "Art Studies"),
    course("ACCAD", "3350", "Hist of Animation"),
    "Consult an advisor for the combined courses.",
  ),
  make("b", 15, oldArts, course("BUS", "3390", "Financial Accounting")),
  make(
    "c",
    18,
    course("Biology", "113", "The Life Sciences"),
    course("BIOLOGY", "1113", "Biological Sciences"),
  ),
  make(
    "d",
    23,
    course("ART", "101", "Drawing"),
    course("ART", "1001", "Drawing Fundamentals"),
  ),
  make(
    "e",
    53,
    null,
    course("MATH", "1777", "Advanced Mathematics"),
    "No quarter equivalent.",
  ),
  make(
    "f",
    171,
    course("CSE", "101.01H", "Computer Systems"),
    course("CSE", "1101", "Systems"),
  ),
  make(
    "g",
    172,
    course("Chem", "113", "Chemistry for Artists"),
    null,
    "Contact department.",
  ),
  make(
    "h",
    173,
    course("ArtsSci", "100", "College Survey"),
    course("ARTSSCI", "1100", "College Survey"),
  ),
];
rows.push({
  ...make(
    "dance",
    110,
    course("Dance", "689", "Technique"),
    course("DANCE", "4500", "Technique"),
    "Give credit for Dance 489, not 689.",
  ),
  noteReferences: [course("Dance", "489", ""), course("Dance", "689", "")],
});
test("identifiers found only in a printed conversion note remain note references", () => {
  const result = find("Dance 489");
  assert.equal(result.match, "approximate");
  const item = result.items[0];
  assert.equal(item.matchedSide, "note");
  assert.equal(item.quarter, null);
  assert.equal(item.noteReference.number, "489");
  assert.equal(item.rows[0].quarter.number, "689");
  assert.equal(item.rows[0].semester.number, "4500");
  assert.deepEqual(item.pages, [110]);
  assert.match(item.rows[0].note, /not 689/);
});
const subjects = [
  { code: "CSE", title: "Computer Science and Engineering" },
  { code: "CHEM", title: "Chemistry" },
  { code: "ARTSSCI", title: "Arts and Sciences" },
];
const index = () => lookup.createGuideIndex(rows, subjects);
const find = (q, opts = {}) =>
  lookup.searchGuide(index(), { q, page: 1, pageSize: 10, ...opts });
test("ambiguous results identify matched guide entries or equally ranked titles across pages", () => {
  const extra = make(
    "another",
    180,
    course("ART", "331", "Financial Accounting"),
    course("ART", "101", "Studio Art"),
  );
  const withSecondCourse = lookup.createGuideIndex([...rows, extra], subjects);
  assert.equal(
    lookup.searchGuide(withSecondCourse, { q: "ART 101", page: 1, pageSize: 1 })
      .ambiguity,
    "entries",
  );
  assert.equal(
    lookup.searchGuide(withSecondCourse, {
      q: "Financial Accounting",
      pageSize: 1,
      page: 2,
    }).ambiguity,
    "title",
  );
  assert.equal(find("Dance 489").ambiguity, undefined);
});
test("exact quarter queries retain every target, sibling, note and PDF page before pagination", () => {
  const result = find("artscol350", { pageSize: 1 });
  assert.equal(result.match, "exact");
  assert.equal(result.total, 1);
  assert.deepEqual(result.items[0].pages, [3, 15]);
  assert.equal(result.items[0].status, "multiple");
  assert.deepEqual(result.items[0].rows, rows.slice(0, 3));
  assert.deepEqual(find("College of the Arts 350").items[0].quarter, oldArts);
  assert.equal(find("Arts and Sciences 350").total, 0);
  assert.equal(
    find("Arts and Sciences College 350").items.some(
      (i) => i.quarter?.subject === "ArtsCol",
    ),
    false,
  );
});
test("course numbers keep their suffixes and a different subject never substitutes for a known one", () => {
  assert.equal(find("Biolgy 113").match, "approximate");
  assert.equal(find("Computer Scence 101.01H").items[0].quarter.subject, "CSE");
  for (const q of [
    "CSE 101",
    "CSE 101.01",
    "Art 350",
    "Biology 114",
    "Biology Chemistry 113",
    "113",
    "x",
    "z 113",
    "Bio 113-114",
  ])
    assert.equal(find(q).total, 0, q);
  assert.equal(find("113").match, "insufficient");
  assert.equal(find("Chem 113").items[0].status, "incomplete");
  assert.equal(find("MATH1777").items[0].quarter, null);
  assert.equal(find("MATH1777").items[0].rows[0].raw, "No quarter equivalent.");
});
test("title search tolerates omitted or extra words and a typo, preserving an uncertain label", () => {
  for (const q of [
    "Financial Accounting",
    "financial advanced accounting",
    "Financal Accounting",
    "Accounting",
  ]) {
    assert.ok(
      find(q).items.some((i) => i.quarter?.subject === "ArtsCol"),
      q,
    );
  }
  assert.notEqual(find("Financal Accounting").match, "exact");
  assert.deepEqual(find("History Unrelated").items, []);
});
test("input and pages are bounded and pages beyond the matches retain the exact total", () => {
  const parse = (query) => lookup.parseGuideQuery(new URLSearchParams(query));
  assert.deepEqual(parse("q=Accounting&limit=2&page=3"), {
    q: "Accounting",
    page: 3,
    pageSize: 2,
  });
  for (const q of [
    "q=A&page=0",
    "q=A&pageSize=101",
    "q=A&limit=3&pageSize=5",
    "q=" + "x".repeat(151),
  ])
    assert.throws(() => parse(q));
  assert.equal(find("ArtsCol 350", { page: 2 }).total, 1);
  assert.deepEqual(find("ArtsCol 350", { page: 2 }).items, []);
});

test("honors prefixes and suffixes stay in their printed positions", () => {
  const guide = lookup.createGuideIndex([
    make(
      "one",
      1,
      course("Arabic", "H241", "Honors A"),
      course("ARABIC", "3400", "Honors A"),
    ),
    make(
      "two",
      2,
      course("Arabic", "241H", "Honors B"),
      course("ARABIC", "3401", "Honors B"),
    ),
    make(
      "three",
      3,
      course("English", "241", "Survey"),
      course("ENGLISH", "3402", "Survey"),
    ),
  ]);
  for (const [q, number] of [
    ["Arabic H241", "H241"],
    ["ARABICH241", "H241"],
    ["ARABIC241H", "241H"],
    ["ENGLISH241", "241"],
  ]) {
    const r = lookup.searchGuide(guide, { q, page: 1, pageSize: 5 });
    assert.equal(r.total, 1, q);
    assert.equal(r.items[0].quarter.number, number, q);
  }
  assert.equal(find("BIO113").items[0].match, "approximate");
  assert.equal(find("BIO1131").total, 0);
});
test("title candidates retain their individual match quality", () => {
  const c = lookup.createGuideIndex([
    make(
      "e",
      1,
      course("Art", "210", "Financial Accounting"),
      course("ART", "1234", "FA"),
    ),
    make(
      "f",
      2,
      course("Art", "211", "Advanced Financial Accounting"),
      course("ART", "1235", "FA2"),
    ),
  ]);
  const r = lookup.searchGuide(c, {
    q: "Financial Accounting",
    page: 1,
    pageSize: 5,
  });
  assert.deepEqual(
    r.items.map((i) => [i.quarter.number, i.match]),
    [
      ["210", "exact"],
      ["211", "approximate"],
    ],
  );
});
test("invalid public request never needs the archived dataset", async () => {
  const { GET } = await import("../../src/app/api/course-conversions/route.ts");
  const invalid = await GET(
    new Request("https://example.test/api/course-conversions?q=x&limit=999"),
  );
  assert.equal(invalid.status, 400);
});
test(
  "complete saved guide reproduces historical numbers, title candidates and referenced notes",
  { skip: !process.env.CONVERSION_GUIDE_TEST_DIR },
  async () => {
    const { openOfflineGuide } =
      await import("../../src/lib/course-conversions/guide.server.ts");
    const search = await openOfflineGuide(
      process.env.CONVERSION_GUIDE_TEST_DIR,
      process.cwd(),
    );
    const get = (q) => search({ q, page: 1, pageSize: 20 });
    const bio = await get("BIO113");
    assert.equal(bio.match, "approximate");
    assert.equal(bio.items[0].match, "approximate");
    assert.ok(
      bio.items[0].rows.some(
        (r) => r.page === 50 && r.semester?.number === "1113",
      ),
    );
    assert.equal(
      (await get("BIO1131")).items.some((i) =>
        i.rows.some((r) => r.semester?.number === "1113"),
      ),
      false,
    );
    const honors = await get("Arabic H241"),
      compact = await get("ARABICH241"),
      suffix = await get("Arabic 241H");
    assert.ok(honors.items.some((i) => i.quarter?.number === "H241"));
    assert.deepEqual(compact.items, honors.items);
    assert.ok(suffix.items.every((i) => i.quarter?.number !== "H241"));
    const title = await get("Financial Accounting 1");
    assert.ok(
      title.items.some(
        (i) => i.match === "exact" && i.quarter?.number === "521",
      ),
    );
    assert.ok(
      title.items.every(
        (i) =>
          i.match !== "exact" ||
          [i.quarter?.title, i.semester?.title].includes(
            "Financial Accounting 1",
          ),
      ),
    );
    const notes = await get("Dance 489");
    assert.ok(
      notes.items.some(
        (i) =>
          i.matchedSide === "note" &&
          i.match === "note" &&
          i.rows.some((r) => r.page === 110 && r.semester.number === "4500"),
      ),
    );
    assert.equal(notes.source.pageCount, 405);
    const { queryCourseConversions } =
      await import("../../src/lib/course-conversions/guide.server.ts");
    assert.deepEqual(
      (await queryCourseConversions({ q: "", page: 1, pageSize: 20 })).source,
      notes.source,
    );
  },
);

test("offline CLI works outside the checkout and rejects a corrupted archive", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "osu-course-guide-query-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const data = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  await writeFile(join(dir, "quarter-semester.jsonl"), data);
  await writeFile(
    join(dir, "manifest.json"),
    JSON.stringify({
      schemaVersion: 1,
      title: "Fixture",
      sourceUrl: "https://example.test/guide.pdf",
      rowCount: rows.length,
      groupCount: new Set(rows.map((r) => r.group)).size,
      datasetSha256: createHash("sha256").update(data).digest("hex"),
    }),
  );
  const script = fileURLToPath(
    new URL("../../scripts/rmp/query-course-conversions.mjs", import.meta.url),
  );
  const cli = () =>
    promisify(execFile)(
      process.execPath,
      [script, "BIO113", "--data-dir", dir],
      { cwd: dir },
    );
  const result = JSON.parse((await cli()).stdout);
  assert.equal(result.items[0].quarter.subject, "Biology");
  assert.equal(result.source.title, "Fixture");
  await writeFile(join(dir, "quarter-semester.jsonl"), data + "\n");
  await assert.rejects(cli(), /checksum/);
});

test("unbounded parameter variations fail before lookup and insufficient queries need no archive", async () => {
  const { GET } = await import("../../src/app/api/course-conversions/route.ts");
  for (const search of [
    "q=Bio&q=Math",
    "q=Bio&extra=1",
    "q=Biology&page=1&page=2",
    "q=Bio&pageSize=20&limit=20",
  ]) {
    const res = await GET(
      new Request("https://example.test/api/course-conversions?" + search),
    );
    assert.equal(res.status, 400, search);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
  for (const q of ["", "  ", "113", "x"]) {
    const res = await GET(
      new Request(
        "https://example.test/api/course-conversions?" +
          new URLSearchParams({ q }),
      ),
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.match, "insufficient");
    assert.equal(body.source.pageCount, 405);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
});
test("positive queries negotiate a matching ETag and only canonical published terms enter the shared cache", async () => {
  const { createGuideHttpHandler } =
    await import("../../src/lib/course-conversions/query-http.ts");
  const request = (path, headers) =>
    new Request("https://example.test/api/course-conversions?" + path, {
      headers,
    });
  let loads = 0;
  const guideHttpResponse = createGuideHttpHandler(async (input) => {
    loads++;
    return { ...find(input.q, input), source: { title: "Fixture" } };
  });
  const url = "q=ArtsCol350";
  const first = await guideHttpResponse(request(url));
  assert.equal(first.status, 200);
  assert.match(first.headers.get("cache-control"), /s-maxage/);
  const tag = first.headers.get("etag");
  assert.ok(tag);
  const cached = await guideHttpResponse(
    request(url, { "If-None-Match": tag }),
  );
  assert.equal(cached.status, 304);
  assert.equal(await cached.text(), "");
  assert.equal(
    loads,
    1,
    "conditional hits reuse the verified tag without recreating the query or JSON",
  );
  const head = await guideHttpResponse(
    new Request("https://example.test/api/course-conversions?" + url, {
      method: "HEAD",
    }),
  );
  assert.equal(head.headers.get("etag"), tag);
  assert.equal(await head.text(), "");
  assert.equal(loads, 1);
  for (const path of [
    "q=ArTsCol350",
    "q=ArtsCol%33%35%30",
    "q=Biolgy+113",
    "q=BIO113",
    "q=Financial+advanced+accounting",
  ]) {
    const res = await guideHttpResponse(request(path));
    assert.equal(res.status, 200);
    assert.doesNotMatch(
      res.headers.get("cache-control"),
      /s-maxage|public/,
      path,
    );
  }
  const miss = await guideHttpResponse(request("q=ZZZ9999"));
  assert.equal(miss.headers.get("cache-control"), "no-store");
});

test("indexed title lookup preserves two edit matches across fragment boundaries", () => {
  const titles = [
    "financial",
    "animation",
    "accounting",
    "statistics",
    "notation",
    "science",
    "arts",
    "animationist",
    "animation2",
  ];
  const guide = lookup.createGuideIndex(
    titles.map((title, i) =>
      make("term-" + i, i + 1, course("TEST", String(i + 100), title), null),
    ),
  );
  // Include two transpositions, two insertions/deletions and short words near the one-edit boundary.
  for (const [query, want] of [
    ["ifnancila", "financial"],
    ["animaoitn", "animation"],
    ["acocunting", "accounting"],
    ["satatistic", "statistics"],
    ["noation", "notation"],
    ["sciance", "science"],
    ["arxs", "arts"],
  ]) {
    const res = lookup.searchGuide(guide, { q: query, page: 1, pageSize: 20 });
    assert.ok(
      res.items.some((i) => i.quarter.title === want),
      query,
    );
  }
});
