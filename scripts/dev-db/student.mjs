import { randomUUID } from "node:crypto";
import { getDatabasePool } from "../../src/lib/db.ts";
import { normalizeOfficialCourse } from "../../src/lib/catalog/official-client.ts";
import { instructorKey } from "../../src/lib/catalog/saved-instructor.ts";
import { publishCalendar } from "../../src/lib/calendar/sharing.ts";
import { saveDiagnosticReport } from "../../src/lib/diagnostics/reports.ts";
import { writePlanningBackup } from "../../src/lib/planning/cloud.ts";
import { planShareSnapshot } from "../../src/lib/planning/share-snapshot.ts";
import { publishPlanningShare } from "../../src/lib/planning/sharing.ts";
import { itemKey, snapshotSchema } from "../../src/lib/saved/exchange.ts";
import { rmpFavorite } from "../../src/lib/saved/rmp-profile.ts";
import { syncItemKey } from "../../src/lib/sync/items.ts";
import { userDataTable } from "../../src/lib/user-data/namespace.ts";
import { createPageLink } from "../../src/lib/user-data/page-links.ts";
import {
  createShare,
  recordShareEvent,
} from "../../src/lib/user-data/sharing.ts";
import { exchangeSync } from "../../src/lib/user-data/sync.ts";
import { recordProductEvents } from "../../src/lib/user-data/telemetry.ts";
import {
  createTransfer,
  requestTransfer,
} from "../../src/lib/user-data/transfers.ts";
import { validateSandbox } from "./environment.mjs";
import { fixtureRecorder } from "./publication.mjs";
import { recordShareIntent } from "../../src/lib/user-data/share-intent.ts";
import { buildPlan, seedPlanning, planningDemo } from "./student-planning.mjs";
import { sampleId } from "./environment.mjs";

const accounts = ["Alex", "Jordan", "Sam"].map((name) => {
  const accountId = sampleId(name.toLowerCase());
  const id = "u:" + accountId;
  return {
    name,
    id,
    accountId,
    owners: [id],
    byline: name === "Sam" ? "夏禾" : name,
  };
});

async function readCourses(db) {
  const { rows } = await db.query(`
    SELECT a.term_code,c.data AS course,jsonb_agg(s.data ORDER BY s.class_number) AS sections
    FROM osu_catalog.term_archives a
    JOIN osu_catalog.course_snapshots c ON c.term_code=a.term_code AND c.last_seen_run=a.run_id
    JOIN osu_catalog.section_snapshots s ON s.last_seen_run=a.run_id AND s.term_code=c.term_code
      AND s.campus_code=c.campus_code AND s.course_id=c.course_id
    WHERE a.term_code IN ('1262','1264','1268','1272')
    GROUP BY a.term_code,c.data ORDER BY a.term_code,c.data->>'subject',c.data->>'catalogNumber'`);
  return rows.map((row) => normalizeOfficialCourse(row, row.term_code));
}

async function favorites(db, courses, account) {
  const items = [];
  const instructors = new Map();
  for (const course of courses) {
    const {
      id,
      subject,
      catalogNumber,
      title,
      campus,
      campusCode,
      courseId,
      term,
      termCode,
      creditsMin,
      creditsMax,
    } = course;
    const label = subject + " " + catalogNumber;
    const section = course.sections[0];
    const common = {
      campusCode,
      officialCourseId: courseId,
      term,
      termCode,
      creditsMin,
      creditsMax,
    };
    items.push(
      { kind: "course", payload: course },
      {
        kind: "section",
        payload: {
          ...common,
          id: id + ":" + section.classNumber,
          courseId: id,
          courseLabel: label,
          courseTitle: title,
          campus,
          section,
        },
      },
    );
    for (const person of section.instructors) {
      const key = instructorKey(person.email || person.name);
      if (!instructors.has(key))
        instructors.set(key, { ...person, id: key, courses: [] });
      instructors.get(key).courses.push({ ...common, id, label, title });
    }
    const result = await db.query(
      `SELECT e.data, v.snapshot_id FROM osu_syllabus.entries e
      JOIN osu_syllabus.document_versions v ON e.code=v.code
      WHERE e.class_number=$1 AND e.term_code=$2 ORDER BY v.checked_at DESC LIMIT 1`,
      [section.classNumber, termCode],
    );
    if (result.rows.length) {
      const { data: entry, snapshot_id: snapshotId } = result.rows[0];
      const latest = { snapshotId, modifiedAt: null };
      const savedAt = new Date().toISOString();
      items.push({
        kind: "syllabus",
        payload: {
          id: entry.code,
          entry,
          course,
          section,
          savedAt,
          checkedAt: savedAt,
          latest,
          acknowledged: items.length === 2 ? null : latest,
        },
      });
    }
  }
  for (const payload of instructors.values())
    items.push({ kind: "instructor", payload });
  const profiles =
    await db.query(`SELECT p.legacy_id::text AS id,concat_ws(' ',p.first_name,p.last_name) AS name,
    m.name_dot_number AS username,p.department,p.avg_rating::float8 AS quality,p.avg_difficulty::float8 AS difficulty,
    p.num_ratings AS "storedReviewCount" FROM osu_rmp.professor p LEFT JOIN osu_rmp.professor_identity_map m
    ON p.legacy_id=m.professor_id AND m.state='accepted' WHERE p.legacy_id IN (123,124) ORDER BY p.legacy_id`);
  for (const row of profiles.rows)
    items.push({
      kind: "instructor",
      payload: rmpFavorite({ ...row, campuses: ["COL"] }),
    });
  const snapshot = snapshotSchema.parse({
    version: 1,
    title: account.byline + " · Semester shortlist",
    author: { nickname: account.byline },
    createdAt: new Date().toISOString(),
    items,
  });
  const courseItems = snapshot.items.filter((i) =>
    ["course", "section"].includes(i.kind),
  );
  const resources = snapshot.items.filter((i) =>
    ["instructor", "syllabus"].includes(i.kind),
  );
  const folders = [
    {
      id: randomUUID(),
      name: "Semester shortlist",
      icon: "lucide:book-open",
      tags: [...new Set(courses.map((c) => c.term))],
      members: courseItems.slice(0, -2).map(itemKey),
    },
    {
      id: randomUUID(),
      name: "先修与实验 · 备选",
      icon: "lucide:book-open",
      tags: ["Labs"],
      members: courseItems.slice(-4, -1).map(itemKey),
    },
    {
      id: randomUUID(),
      name: "教师与大纲",
      icon: "lucide:folder-heart",
      tags: ["Office hours", "Syllabi"],
      members: resources.map(itemKey),
    },
  ];
  const all = [
    ...snapshot.items,
    ...folders.map((payload) => ({ kind: "collection", payload })),
  ];
  const state = await exchangeSync(account.accountId, {
    cursor: 0,
    operations: all.map((item) => ({
      id: randomUUID(),
      base: 0,
      key: syncItemKey(item),
      item,
    })),
  });
  if (state.receipts.some((r) => r.status !== "applied"))
    throw Error("Unexpected seed sync conflict");
  return { snapshot, resources, folders };
}

async function seedWorkspace(db, account, subjects, extras, days, courses) {
  const { id, accountId, name, byline } = account;
  const { snapshot, resources, folders } = await favorites(
    db,
    [...subjects, ...extras],
    account,
  );
  let serial = 0;
  const audit = () => fixtureRecorder(accountId, serial++);
  const intent = (resource, resourceId, channel = "copy-link", intentProof) =>
    recordShareIntent(
      account,
      { resource, id: resourceId, channel, intentProof },
      audit(),
    );
  const shared = await createShare(
    account,
    {
      snapshot: { ...snapshot, collections: folders },
      visibility: "public",
      expiresIn: 0,
    },
    audit(),
  );
  await intent("share", shared.id);
  const viewer = accounts.find((other) => other.id !== id);
  await recordShareIntent(
    viewer,
    { resource: "share", id: shared.id, channel: "import-request" },
    fixtureRecorder(viewer.accountId, serial++),
  );
  for (const action of ["preview", "open", "import"])
    await recordShareEvent(
      shared.id,
      action,
      viewer.id,
      action === "open"
        ? viewer.id + ":" + Math.floor(Date.now() / 86400000)
        : viewer.id,
      action === "import" ? 2 : 0,
      "browser",
      fixtureRecorder(viewer.accountId, serial++),
    );
  await createShare(
    account,
    {
      snapshot: {
        ...snapshot,
        title: byline + " · Course materials",
        items: resources,
      },
      visibility: "link",
      expiresIn: 604800,
    },
    audit(),
  );
  const course = subjects[0];
  const page = await createPageLink(
    account,
    {
      href: "/?course=" + course.id,
      title: course.title,
      course,
    },
    audit(),
  );
  await intent("page", page.id, "system-share");
  await createPageLink(
    account,
    { href: "/rmp/123", title: "Alex Riverstone" },
    audit(),
  );
  const transfer = await createTransfer(
    account,
    {
      requestId: randomUUID(),
      snapshot: { ...snapshot, collections: folders },
      expiresIn: 604800,
    },
    audit(),
  );
  await intent("transfer", transfer.id, "show-link");
  if (account === accounts[0])
    await requestTransfer(
      viewer,
      { code: transfer.code },
      fixtureRecorder(viewer.accountId, serial++),
    );

  const plan = await planningDemo(
    db,
    name,
    buildPlan(name, subjects, days),
    courses,
  );
  await writePlanningBackup(accountId, 0, plan);
  const publishedPlan = await publishPlanningShare(
    accountId,
    {
      snapshot: planShareSnapshot(plan, byline + " · First year", [
        "Autumn2026",
        "Spring2027",
      ]),
      expiresIn: 0,
    },
    audit(),
  );
  await intent("plan", publishedPlan.id);
  for (const ids of [["autumn"], ["combined"]]) {
    const link = await publishCalendar(
      accountId,
      {
        calendarIds: ids,
        categories: ["assignment", "class", "event", "exam", "holiday"],
        nickname: name === "Sam" ? "" : byline,
        expiresIn: ids[0] === "combined" ? 604800 : 0,
      },
      audit(),
    );
    await intent(
      "calendar",
      link.id,
      ids[0] === "combined" ? "subscribe" : "copy-link",
      link.intentProof,
    );
  }
}

async function seedActivity() {
  const pool = getDatabasePool();
  for (const [language, viewport, agent, term, status, duration] of [
    ["en-US", "large", "Desktop", "MATH 1151", "matches", 163],
    ["zh-CN", "small", "Phone", "CSE 2221", "matches", 850],
    ["en-US", "medium", "Tablet", "PSYCH 9999", "no_matches", 1620],
  ]) {
    const device = randomUUID(),
      capturedAt = new Date().toISOString();
    const headers = new Headers({
      "user-agent": "WahO demo " + agent,
      "accept-language": language,
    });
    const [width, height, platform, last] = {
      small: [390, 844, "iOS", 10],
      medium: [820, 1180, "Android", 11],
      large: [1440, 900, "Windows", 12],
    }[viewport];
    const events = [
      { type: "page_view" },
      { type: "search", term },
      {
        type: "search_result",
        term,
        status,
        duration,
        count: status === "matches" ? 2 : 0,
      },
      { type: "page_view", path: "/rmp" },
    ];
    if (status === "matches")
      events.push({ type: "course_open" }, { type: "favorite_add" });
    await recordProductEvents(
      headers,
      {
        device,
        session: randomUUID(),
        language,
        languages: [language],
        timeZone: "America/New_York",
        viewport,
        context: {
          platform,
          screen: {
            width,
            height,
            ratio: viewport === "large" ? 1 : 2,
            depth: 24,
          },
          viewport: { width, height },
          touch: viewport === "large" ? 0 : 5,
          cores: 8,
          cookies: true,
          online: true,
          reducedMotion: viewport === "medium",
          colorScheme: viewport === "large" ? "dark" : "light",
          // TEST-NET-1 values represent synthetic clients, no IP lookup is performed.
          network: {
            ip: "192.0.2." + last,
            source: "geojs",
            country: "US",
            region: "Ohio",
            city: "Columbus",
          },
        },
        events: events.map((event) => ({
          id: randomUUID(),
          capturedAt,
          path: "/",
          ...event,
        })),
      },
      pool,
    );
    await saveDiagnosticReport(
      {
        version: 1,
        id: randomUUID(),
        capturedAt,
        consent: "selected-report-v1",
        results: [
          {
            id: "browser",
            status: "available",
            value: agent,
            source: "browser",
            duration: 3,
          },
          {
            id: "locale",
            status: "available",
            value: language,
            source: "browser",
            duration: 1,
          },
          {
            id: "geoloc",
            status: viewport === "large" ? "unsupported" : "denied",
            source: "browser",
            duration: 16,
          },
          {
            id: "h_ua",
            status: "available",
            source: "server",
            value: headers.get("user-agent"),
            duration: 2,
          },
        ],
      },
      device,
      headers,
      pool,
    );
  }
}

export async function seed(db) {
  validateSandbox(process.env);
  const courses = await readCourses(db);
  const days = await seedPlanning(db, courses);
  for (const { id, accountId } of accounts)
    await db.query(
      `INSERT INTO ${userDataTable("principal")}(id,account_id) VALUES($1,$2) ON CONFLICT(id) DO NOTHING`,
      [id, accountId],
    );
  const index = new Map(courses.map((c) => [c.id, c]));
  const course = (subject, term = "1268", campus = "COL") => {
    const id = [term, subject.replace(" ", "-"), campus].join("-");
    const row = index.get(id);
    if (!row?.sections.length) throw Error("Missing demo course " + id);
    return row;
  };
  const selections = [
    {
      core: ["MATH 1151", "CSE 2221", "PSYCH 1100"],
      extra: [
        course("CSE 2231", "1272"),
        course("PSYCH 1100", "1272", "MNS"),
        course("STAT 3470", "1272"),
      ],
    },
    {
      core: ["CSE 2221", "PSYCH 1100", "MATH 1151"],
      extra: [
        course("CSE 2321", "1272"),
        course("ENGLISH 1110.01", "1262"),
        course("ACCTMIS 2200", "1272"),
        course("BUSOBA 2320", "1272"),
        course("ECON 2001.01", "1272"),
      ],
    },
    {
      core: ["MATH 1151", "PSYCH 1100", "CSE 2221"],
      extra: [course("MATH 1152", "1272"), course("MUSIC 2252", "1272")],
    },
  ];
  for (const [index, { core, extra }] of selections.entries()) {
    await seedWorkspace(
      db,
      accounts[index],
      core.map((label) => course(label)),
      extra,
      days,
      courses,
    );
  }
  await seedActivity();
}
