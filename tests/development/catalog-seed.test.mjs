import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { mansfieldScenario } from "../../scripts/dev-db/scenarios.mjs";
import {
  simulateSchedule,
  defaultSimulationPreferences,
} from "../../src/lib/planning/simulation.ts";
import { seed } from "../../scripts/dev-db/catalog.mjs";
import { sampleEdition } from "../../scripts/dev-db/catalog-conversions.mjs";
import {
  isDevSandbox,
  isLivePreview,
} from "../../src/lib/development/sandbox.ts";
import { sandboxAvailability } from "../../src/lib/development/availability.ts";
import { hydrateSearchPage } from "../../src/lib/search/catalog-source.ts";
import { loadPreparedCorpus } from "../../src/lib/search/prepared-corpus.ts";
import { searchCorpus } from "../../src/lib/search/results.ts";
import { createCatalogTransport } from "../../src/lib/catalog/browser-transport.ts";
import { createSyllabusClient } from "../../src/lib/syllabus/client.ts";
import { syllabusHistoricalReferences } from "../../src/lib/syllabus/history.ts";

test("the read-only preview uses normal endpoint discovery instead of the local database", async () => {
  const prior = process.env;
  const previousWindow = global.window;
  try {
    process.env = {
      ...prior,
      NODE_ENV: "development",
      NEXT_PUBLIC_WAHO_SANDBOX: "1",
      NEXT_PUBLIC_WAHO_PREVIEW_PORT: "45321",
    };
    assert.equal(isLivePreview(), false);
    global.window = { location: { port: "3000" } };
    assert.equal(isDevSandbox(), true);
    window.location.port = "45321";
    assert.equal(isLivePreview(), true);
    assert.equal(isDevSandbox(), false);
    const seen = [];
    const catalog = createCatalogTransport(async (url) => {
      seen.push(String(url));
      return new Response(null, { status: 503 });
    });
    await assert.rejects(
      catalog.request(
        "/api/catalog/availability?courseId=1234&courseOfferingNumber=1&classSection=001&sessionCode=1&termCode=1268",
      ),
    );
    assert.deepEqual(seen, ["/api/catalog/availability"]);
    process.env.NODE_ENV = "production";
    assert.equal(isLivePreview(), false);
    assert.equal(isDevSandbox(), false);
  } finally {
    process.env = prior;
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});

test("local mode requires both the development runtime and the explicit build flag", () => {
  const prior = process.env;
  try {
    process.env = {
      ...prior,
      NODE_ENV: "production",
      NEXT_PUBLIC_WAHO_SANDBOX: "1",
    };
    assert.equal(isDevSandbox(), false);
    process.env.NODE_ENV = "development";
    delete process.env.NEXT_PUBLIC_WAHO_SANDBOX;
    assert.equal(isDevSandbox(), false);
    process.env.NEXT_PUBLIC_WAHO_SANDBOX = "1";
    assert.equal(isDevSandbox(), true);
  } finally {
    process.env = prior;
  }
});

test("local catalog seeds real publications, filters, course changes, seats and matching syllabus revisions", async () => {
  // Use pg's bytea representation when exercising archive and download readers.
  const db = new PGlite({
    parsers: { 17: (value) => Buffer.from(value.slice(2), "hex") },
  });
  const env = process.env,
    prior = global.osuEvaluationPool;
  try {
    process.env = {
      ...env,
      NODE_ENV: "development",
      NEXT_PUBLIC_WAHO_SANDBOX: "1",
      DATABASE_URL: "memory",
    };
    global.osuEvaluationPool = db;
    await seed(db);
    const { rows: terms } = await db.query(
      "SELECT term_code AS code,label,run_id FROM osu_catalog.term_archives",
    );
    assert.equal(terms.length, 4);
    for (const { code, run_id } of terms) {
      const corpus = await loadPreparedCorpus(db, { term: code, run: run_id });
      assert.ok(corpus.courses.size > 24);
      const browse = searchCorpus(corpus, { q: "", term: code, limit: 12 });
      assert.ok(browse.hasMore);
      assert.equal(
        searchCorpus(corpus, { term: code, q: "PSYCH 1100", campus: "mns" })
          .courses[0].campusCode,
        "MNS",
      );
      const math = searchCorpus(corpus, {
        term: code,
        q: "MATH 1151",
        filters: { "instruction-mode": "p" },
      }).courses[0];
      assert.equal(math.sections.length, 1);
      assert.equal(math.sections[0].classNumber, "12345");
      const regional = [...corpus.courses.values()].filter(
        (c) => c.campusCode === "MNS",
      );
      const exercise = mansfieldScenario(false).semesters.find(
        (s) => s.code === code,
      );
      if (!exercise) {
        // A synthetic schedule is never backfilled into an older term.
        assert.deepEqual(regional.map((c) => c.subject).sort(), [
          "BUSOBA",
          "PSYCH",
        ]);
        continue;
      }
      const byPrerequisite = (campus) =>
        searchCorpus(corpus, { term: code, q: 'prereq:"PSYCH 1100"', campus })
          .courses.map((c) => c.subject + " " + c.catalogNumber)
          .sort();
      const numbers = new Set();
      for (const [campus, name] of Object.entries({
        COL: "Columbus",
        LMA: "Lima",
        MNS: "Mansfield",
        MRN: "Marion",
        NWK: "Newark",
        WST: "Wooster",
      })) {
        const result = searchCorpus(corpus, {
          term: code,
          q: "PSYCH 1100",
          campus: campus.toLowerCase(),
        });
        const match = result.courses.find(
          (c) => c.subject === "PSYCH" && c.catalogNumber === "1100",
        );
        assert.equal(match?.campusCode, campus);
        assert.equal(match.campus, name);
        assert.ok(match.sections.length);
        for (const s of match.sections) {
          assert.ok(!numbers.has(s.classNumber));
          numbers.add(s.classNumber);
        }
      }
      assert.deepEqual(
        byPrerequisite("mns"),
        code === "1268"
          ? ["PSYCH 3313", "PSYCH 3325"]
          : ["PSYCH 2300", "PSYCH 3310"],
      );
      assert.deepEqual(byPrerequisite("col"), [
        "LING 3701",
        "PSYCH 2300",
        "PSYCH 3310",
        "PSYCH 3313",
        "PSYCH 3325",
      ]);
      const classes = exercise.labels.map((label) => {
        const course = regional.find(
          (c) => c.subject + " " + c.catalogNumber === label,
        );
        assert.ok(course, label);
        return course;
      });
      await hydrateSearchPage(db, corpus, { courses: classes });
      const simulation = simulateSchedule(
        classes,
        {},
        defaultSimulationPreferences,
      );
      assert.deepEqual(simulation.conflicts, []);
      assert.deepEqual(simulation.unknown, []);
      assert.deepEqual(simulation.unavailable, []);
      assert.equal(simulation.choices.length, classes.length);
      assert.equal(
        classes.reduce((sum, c) => sum + c.creditsMin, 0),
        code === "1268" ? 16 : 6,
      );
    }
    assert.ok(
      +(await db.query("SELECT count(*) FROM osu_catalog.course_changes"))
        .rows[0].count >= 3,
    );
    const { syllabusTerms, syllabusEntries, syllabusDocument } =
      await import("../../src/lib/syllabus/service.ts");
    const query = { termCode: "1268", subject: "MATH", catalogNumber: "1151" };
    const history = await syllabusHistoricalReferences({
      ...query,
      campusCode: "COL",
      classNumber: "12345",
    });
    assert.ok(history.data.some((item) => item.sameInstructor));
    const calls = [];
    const local = async (url) => {
      calls.push(url);
      if (url.startsWith("/api/syllabus?resource=terms"))
        return Response.json(await syllabusTerms());
      if (url.startsWith("/api/syllabus?resource=entries"))
        return Response.json(await syllabusEntries(query));
      if (url.startsWith("/api/syllabus?resource=document"))
        return Response.json(await syllabusDocument("example123"));
      if (url.startsWith("/api/catalog/course?"))
        return Response.json({ course: null });
      if (url.startsWith("/api/catalog/search?"))
        return Response.json({ courses: [], filters: [] });
      if (url.startsWith("/api/catalog/availability?"))
        return sandboxAvailability(
          new URL(url, "http://localhost").searchParams,
        );
      throw Error("Unexpected external request");
    };
    const syllabus = createSyllabusClient(local);
    // Two Columbus sections, plus Mansfield, Lima, Marion and Newark.
    // Autumn Wooster has no verified MATH 1151 in the matching release.
    const classNumbers = (await syllabus.entries(query)).data.map(
      (s) => s.classNumber,
    );
    assert.deepEqual(classNumbers.sort(), [
      "12345",
      "12346",
      "12347",
      "12348",
      "12349",
      "12350",
    ]);
    assert.ok(
      (await syllabus.document("example123")).data.components.length >= 4,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM osu_syllabus.document_versions WHERE code='example123'",
        )
      ).rows[0].n,
      2,
    );
    const catalog = createCatalogTransport(local);
    await catalog.request("/api/catalog?term=1268");
    await catalog.request("/api/catalog/facets?term=1268");
    await catalog.request(
      "/api/catalog/course?subject=MATH&catalog=1151&term=1268",
    );
    const seatUrl =
      "/api/catalog/availability?courseId=1234&courseOfferingNumber=1&classSection=001&sessionCode=1&termCode=1268";
    const seats = async (url) =>
      (await (await catalog.request(url)).json()).availability;
    assert.equal((await seats(seatUrl)).isOpen, true);
    assert.equal((await seats(seatUrl.replace("001", "002"))).isOpen, false);
    assert.equal(await seats(seatUrl.replace("001", "003")), null);
    assert.ok(calls.every((url) => url.startsWith("/api/")));
    assert.ok(calls.some((url) => url.includes("mode=snapshot")));
    const { ACTIVE_CONVERSION_EDITION: edition } =
      await import("../../src/lib/course-conversions/edition.ts");
    const { pins } = sampleEdition();
    assert.equal(edition.datasetSha256, pins.datasetSha256);
    assert.equal(edition.manifestSha256, pins.manifestSha256);
    const { queryCourseConversions } =
      await import("../../src/lib/course-conversions/guide.server.ts");
    const result = await queryCourseConversions({
      q: "MATH 1151",
      page: 1,
      pageSize: 10,
    });
    assert.equal(result.match, "exact");
    assert.equal(result.source.rowCount, 14);
    const { GET } =
      await import("../../src/app/data/course-conversions/[file]/route.ts");
    const pdf = await GET(
      new Request("http://localhost" + result.source.sourceUrl),
      { params: Promise.resolve({ file: "source.pdf" }) },
    );
    assert.equal((await pdf.text()).slice(0, 5), "%PDF-");
  } finally {
    process.env = env;
    global.osuEvaluationPool = prior;
    await db.close();
  }
});
