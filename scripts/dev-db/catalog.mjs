import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { writePage } from "../catalog/writer.mjs";
import { captureCourseChanges } from "../catalog/changes.mjs";
import { publishCatalogSnapshot } from "../catalog/snapshots.mjs";
import { prepareSearchArtifacts } from "../search/prepare.mjs";
import { saveDocument, savePage, saveTerms } from "../syllabus/store.mjs";
import { importEdition } from "../catalog/course-conversion-archive.mjs";
import {
  archiveCourses,
  campusFixtures,
  catalogRows,
  demoAttributes,
} from "./planning-catalog.mjs";
import { regionalMeeting } from "./planning-mansfield.mjs";
import { sampleEdition } from "./catalog-conversions.mjs";

const terms = [
  ["1262", "Spring 2026", "2026-01-12", "2026-04-27"],
  ["1264", "Summer 2026", "2026-05-12", "2026-07-31"],
  ["1268", "Autumn 2026", "2026-08-25", "2026-12-09"],
  ["1272", "Spring 2027", "2027-01-11", "2027-04-26"],
].map(([code, name, startsAt, endsAt]) => ({
  code,
  name,
  startsAt,
  endsAt,
  id: randomUUID(),
  published: true,
  status: code === "1272" ? "future" : code === "1268" ? "current" : "historic",
}));

const teachers = [
  ["Alex Riverstone", "riverstone.101"],
  ["Jamie Oakvale", "oakvale.102"],
  ["Morgan Brookfield", "brookfield.103"],
  ["Taylor Stonebranch", "stonebranch.104"],
];

// Keep the first three course and section identifiers stable across semesters.
// More than one results page, including decimal numbers, repeats and prerequisites.
const offerings = [
  [
    "MATH",
    "1151",
    "Calculus I",
    5,
    "Mathematics",
    "Limits, differentiation, integration and applications. Prereq: MATH 1150.",
  ],
  [
    "CSE",
    "2221",
    "Software I: Software Components",
    4,
    "Computer Science and Engineering",
    "Object-oriented programming in Java, interfaces and software testing. Prereq: CSE 1223.",
  ],
  [
    "PSYCH",
    "1100",
    "Introduction to Psychology",
    3,
    "Psychology",
    "How perception, learning, memory and social interaction shape behavior.",
  ],
  [
    "CHEM",
    "1210",
    "General Chemistry I",
    5,
    "Chemistry",
    "Atomic structure, reactions, quantitative analysis and laboratory practice.",
  ],
  [
    "ENGLISH",
    "1110.01",
    "First-Year English Composition",
    3,
    "English",
    "Writing workshops, academic research and peer review.",
  ],
  [
    "CSE",
    "2231",
    "Software II: Software Development and Design",
    4,
    "Computer Science and Engineering",
    "Design patterns, recursive data structures and team projects. Prereq: CSE 2221.",
  ],
  [
    "CSE",
    "1223",
    "Introduction to Computer Programming in Java",
    3,
    "Computer Science and Engineering",
    "Build and debug small Java programs using loops, arrays and methods.",
  ],
  [
    "MATH",
    "1152",
    "Calculus II",
    5,
    "Mathematics",
    "Sequences, infinite series, integration techniques and applications. Prereq: MATH 1151.",
  ],
  [
    "STAT",
    "3470",
    "Introduction to Probability and Statistics for Engineers",
    3,
    "Statistics",
    "Probability distributions, sampling and statistical estimation.",
  ],
  [
    "MATH",
    "1150",
    "Precalculus",
    5,
    "Mathematics",
    "Functions, trigonometry and polynomial models.",
  ],
  [
    "MATH",
    "1172",
    "Engineering Mathematics A",
    5,
    "Mathematics",
    "Integration, vectors and multivariable functions. Prereq: MATH 1151.",
  ],
  [
    "CSE",
    "2321",
    "Foundations I: Discrete Structures",
    3,
    "Computer Science and Engineering",
    "Logic, proofs, sets, relations and algorithm analysis.",
  ],
  [
    "CSE",
    "2421",
    "Systems I: Introduction to Low-Level Programming and Computer Organization",
    4,
    "Computer Science and Engineering",
    "Memory, computer hardware, assembly and C programming.",
  ],
  [
    "BIOLOGY",
    "1113",
    "Biological Sciences: Energy Transfer and Development",
    4,
    "Biology",
    "Cell biology, energy and genetics with laboratory meetings.",
  ],
  [
    "PHYSICS",
    "1250",
    "Physics I: Mechanics, Thermal Physics, Waves",
    5,
    "Physics",
    "Calculus-based mechanics and heat with lab and recitation.",
  ],
  [
    "ACCTMIS",
    "2200",
    "Introduction to Accounting I",
    3,
    "Accounting and Management Information Systems",
    "Balance sheets, financial statements and transaction records.",
  ],
  [
    "BUSOBA",
    "2320",
    "Business Statistics",
    3,
    "Operations and Business Analytics",
    "Statistical software, linear models and business decisions.",
  ],
  [
    "ECON",
    "2001.01",
    "Principles of Microeconomics",
    3,
    "Economics",
    "Household decisions, pricing and competitive markets.",
  ],
  [
    "HISTORY",
    "1151",
    "American History to 1877",
    3,
    "History",
    "Read primary sources and write historical arguments.",
  ],
  [
    "ART",
    "2100",
    "Beginning Drawing",
    3,
    "Art",
    "Line, value and composition in a studio setting.",
  ],
  [
    "MUSIC",
    "2252",
    "History of Rock and Roll",
    3,
    "Music",
    "Listening, musical analysis and cultural context.",
  ],
  [
    "DESIGN",
    "2110",
    "Design Fundamentals",
    3,
    "Design",
    "Visual communication, typography and iterative critique.",
  ],
  [
    "GEOG",
    "1900",
    "Extreme Weather and Climate",
    3,
    "Geography",
    "Study severe weather, risk and atmospheric observations.",
  ],
  [
    "ENR",
    "2100",
    "Introduction to Environmental Science",
    3,
    "Environment and Natural Resources",
    "Field notes, ecosystems and environmental policy.",
  ],
  [
    "CSE",
    "6331",
    "Algorithms",
    3,
    "Computer Science and Engineering",
    "Graduate seminar on graph algorithms and computational complexity.",
  ],
  [
    "MATH",
    "4998",
    "Undergraduate Research",
    1,
    "Mathematics",
    "Individual study with a faculty mentor. Variable credit.",
  ],
  [
    "ANTHROP",
    "2200",
    "Introduction to Physical Anthropology",
    4,
    "Anthropology",
    "Human variation, adaptation, evolution and fossil evidence.",
  ],
];

function rows(term, previous, archive) {
  const courses = [],
    sections = [],
    seats = [];
  for (const [index, campuses] of catalogRows(
    offerings,
    archive,
    term.code,
  ).entries()) {
    if (previous && index === offerings.length - 1) continue;
    for (const [campusCode, entry] of campuses) {
      const [
        subject,
        catalogNumber,
        title,
        units,
        subjectDesc,
        description,
        match,
      ] = entry;
      const regional = campusCode !== "COL";
      const { name: campus, slot: campusSlot } = campusFixtures[campusCode];
      const graduate = catalogNumber.startsWith("6");
      const engineering = subject === "CSE";
      const legacy = index === 2 || index === 16;
      const courseId =
        match?.course_id ??
        String(
          (campusSlot > 2
            ? 1000000 * campusSlot + 1234
            : regional && !legacy
              ? 701234
              : 1234) +
            index * 1000,
        );
      const offeringNumber = match?.offering_number ?? "1";
      const base = {
        term_code: term.code,
        course_id: courseId,
        offering_number: offeringNumber,
        campus_code: campusCode,
        subject,
        catalog_number: catalogNumber,
      };
      const data = {
        courseId,
        subject,
        catalogNumber,
        title,
        subjectDesc,
        description,
        term: term.name,
        termCode: term.code,
        campusCode,
        campus,
        offeringNumber,
        effectiveStatus: "A",
        minUnits: units,
        maxUnits: match
          ? Number(match.hi)
          : catalogNumber === "4998"
            ? 5
            : units,
        academicCareer: graduate ? "Graduate" : "Undergraduate",
        academicGroup: engineering ? "Engineering" : "Arts and Sciences",
        grading: "Graded A-E",
        catalogLevel: catalogNumber[0] + "000",
        courseAttributes:
          graduate || engineering
            ? []
            : [
                {
                  name: "GE",
                  value: "FOUNDATION",
                  description:
                    subject === "MATH"
                      ? "Mathematical and Quantitative Reasoning"
                      : units >= 4
                        ? "Natural Sciences"
                        : index % 2
                          ? "Writing and Information Literacy"
                          : "Social and Behavioral Sciences",
                },
              ],
      };
      if (match) data.courseAttributes = match.attributes;
      else if (!archive.size) {
        const tags = demoAttributes(subject + " " + catalogNumber);
        // New courses have only the listed tags. Do not label a Survey or
        // the launch seminar as a synthetic Foundation.
        if ((regional && !legacy) || index >= offerings.length)
          data.courseAttributes = tags;
        else data.courseAttributes.push(...tags);
      }
      courses.push({ ...base, title, description, data });
      for (const slot of regional ? [campusSlot] : index < 9 ? [0, 1] : [0]) {
        const classNumber = String(
          index < 3 ? 12345 + index * 10000 + slot : 40000 + index * 100 + slot,
        );
        const [displayName, login] =
          teachers[slot === 1 || (previous && index === 1) ? 3 : index % 3];
        const morning = slot !== 1,
          online = slot === 1 || index === 20;
        const second = slot === 1 && index % 2 === 1;
        const room = String(
          101 + index + slot + (previous && index === 0 ? 10 : 0),
        );
        const building =
          campusSlot > 2
            ? "DEV · " + campus
            : regional
              ? "Founders Hall"
              : engineering
                ? "Dreese Laboratories"
                : "University Hall";
        const firstDay = new Date(term.startsAt).valueOf(),
          lastDay = new Date(term.endsAt).valueOf();
        const startDate = second
          ? new Date((firstDay + lastDay) / 2).toISOString().slice(0, 10)
          : term.startsAt;
        const evening = index === 11;
        const meeting = {
          startDate,
          endDate: term.endsAt,
          startTime: evening ? "18:00" : morning ? "09:10" : "14:20",
          endTime: evening ? "19:20" : morning ? "10:05" : "15:40",
          monday: morning,
          wednesday: morning,
          friday: morning && units >= 4,
          tuesday: !morning,
          thursday: !morning,
          ...(regional && regionalMeeting(subject + " " + catalogNumber)),
          room: online ? "" : room,
          facilityDescription: online ? "Online" : building,
          facilityId: online ? "WEB" : "BLD" + room,
          instructors: [
            {
              displayName,
              email: login + "@osu.edu",
              role: "Primary Instructor",
            },
          ],
        };
        const section = {
          classNumber,
          courseId,
          courseOfferingNumber: offeringNumber,
          subject,
          catalogNumber,
          secCampus: campusCode,
          termCode: term.code,
          campus,
          section: "00" + (slot + 1),
          catalogLevel: data.catalogLevel,
          secAcademicGroup: engineering ? "ENG" : "ASC",
          career: graduate ? "GRAD" : "UGRD",
          sessionCode: second ? "7W2" : "1",
          sessionDescription: second
            ? "Second 7-week Session"
            : "Regular Academic Session",
          component: graduate
            ? "Seminar"
            : index === 19
              ? "Studio"
              : index === 25
                ? "Independent Study"
                : index === 3 && slot
                  ? "Laboratory"
                  : "Lecture",
          instructionMode: online
            ? "Distance Learning"
            : index === 16
              ? "Hybrid Delivery"
              : "In Person",
          meetings: [meeting],
          startDate,
          endDate: term.endsAt,
          status: "Active",
          attributes: [],
        };
        sections.push({ ...base, class_number: classNumber, data: section });
        const capacity = 30 + (index % 4) * 12;
        const availableSeats = slot === 1 ? 0 : (index + 1) % 10;
        seats.push({
          term: term.code,
          number: classNumber,
          payload: {
            isOpen: availableSeats > 0,
            enrollmentStatus: availableSeats ? "Open" : "Closed",
            enrollmentCapacity: capacity,
            enrollmentTotal: capacity - availableSeats,
            availableSeats,
            waitlistCapacity: 12,
            waitlistTotal: availableSeats ? 0 : (index % 5) + 1,
          },
        });
      }
    }
  }
  return { courses, sections, seats };
}

async function install(db) {
  const sql = async (file) => {
    const query = await readFile(
      new URL("../../db/" + file, import.meta.url),
      "utf8",
    );
    if (db.exec) await db.exec(query);
    else await db.query(query);
  };
  await sql("schemas/catalog.sql");
  await db.query(
    "CREATE TABLE osu_catalog.schema_versions(version integer PRIMARY KEY,applied_at timestamptz DEFAULT now() NOT NULL)",
  );
  await db.query("INSERT INTO osu_catalog.schema_versions(version) VALUES (1)");
  for (const schema of ["catalog", "syllabus"]) {
    const folder = "migrations/" + schema + "/";
    for (const file of (
      await readdir(new URL("../../db/" + folder, import.meta.url))
    )
      .filter((name) => /^\d+.*\.sql$/.test(name))
      .sort()) {
      await sql(folder + file);
      if (schema === "catalog")
        await db.query(
          "INSERT INTO osu_catalog.schema_versions(version) VALUES($1) ON CONFLICT DO NOTHING",
          [parseInt(file, 10)],
        );
    }
  }
  // Seat counts are volatile and must never enter an immutable catalog snapshot.
  await db.query(
    "CREATE TABLE osu_catalog.dev_availability(term_code text, class_number text, payload jsonb NOT NULL, PRIMARY KEY(term_code,class_number))",
  );
}

async function publish(db, term, previous, archive, current) {
  const batch = rows(term, previous, archive);
  // Single current release for both main semesters. The planner deliberately
  // ignores previous run ids when deciding if a course was offered.
  const courses = [...batch.courses, ...(current?.courses ?? [])];
  const sections = [...batch.sections, ...(current?.sections ?? [])];
  const seats = batch.seats;
  const run = randomUUID(),
    count = sections.length;
  await db.query(
    "INSERT INTO osu_catalog.sync_runs(id,status,terms,expected_sections) VALUES($1,'running',$2,$3)",
    [run, JSON.stringify(current ? ["1268", term.code] : [term.code]), count],
  );
  await db.query(
    "INSERT INTO osu_catalog.snapshot_versions(run_id) VALUES($1)",
    [run],
  );
  await db.query(
    "INSERT INTO osu_catalog.sync_partitions(run_id,partition_key,query,expected_sections) VALUES($1,'dev','{}',$2)",
    [run, count],
  );
  await writePage(db, run, { partition_key: "dev" }, 1, {
    courses,
    sections,
    sectionCount: count,
    totalPages: 1,
  });
  await publishCatalogSnapshot(db, run, count, count, {
    terms: ["1268", "1272"],
    checkedAt: new Date().toISOString(),
  });
  await captureCourseChanges(db, run, term.code);
  if (!previous)
    await db.query(
      "INSERT INTO osu_catalog.dev_availability SELECT term,number,payload FROM jsonb_to_recordset($1::jsonb) AS x(term text,number text,payload jsonb)",
      [JSON.stringify(seats)],
    );
  return batch;
}

export async function seed(db) {
  await install(db);
  const archive = await archiveCourses(db);
  const published = [];
  for (const term of terms) {
    if (term.code === "1268" || term.code === "1272")
      await publish(db, term, true, archive);
    published.push({
      term,
      ...(await publish(
        db,
        term,
        false,
        archive,
        term.code === "1272"
          ? published.find((t) => t.term.code === "1268")
          : undefined,
      )),
    });
  }
  await prepareSearchArtifacts(db);
  await syllabi(db, published);
  const { files, pins } = sampleEdition();
  await importEdition(db, files, pins);
}

async function syllabi(db, published) {
  const run = randomUUID();
  await saveTerms(db, terms);
  await db.query(
    "INSERT INTO osu_syllabus.sync_runs(id,status,terms) VALUES($1,'running',$2)",
    [run, JSON.stringify(terms)],
  );
  for (const { term, courses, sections } of published) {
    await db.query(
      "INSERT INTO osu_syllabus.sync_partitions(run_id,term_id) VALUES($1,$2)",
      [run, term.id],
    );
    const entries = sections.map(({ course_id, campus_code, data }) => {
      const course = courses.find(
        (c) => c.course_id === course_id && c.campus_code === campus_code,
      );
      const code =
        term.code === "1268" && data.classNumber === "12345"
          ? "example123"
          : term.code + data.classNumber;
      return {
        code,
        entityId: randomUUID(),
        termId: term.id,
        termCode: term.code,
        termName: term.name,
        subject: data.subject,
        catalogNumber: data.catalogNumber,
        classNumber: data.classNumber,
        sectionIdentifier: data.section,
        title: course.title,
        subtitle: course.description,
        visibility: "general_public",
        hasUploads: false,
      };
    });
    await savePage(db, run, term, 0, {
      entries,
      total: entries.length,
      pageSize: 50,
      hasMore: false,
    });
    for (const [index, entry] of entries.entries()) {
      const section = sections[index].data;
      const [teacher] = section.meetings[0].instructors;
      const components = [
        "<h2>" +
          entry.subject +
          " " +
          entry.catalogNumber +
          " · " +
          entry.title +
          "</h2><p>" +
          entry.subtitle +
          "</p>",
        "<h2>Instructor and office hours</h2><p>" +
          teacher.displayName +
          " · " +
          teacher.email +
          "</p><p>Office hours on Thursdays from 2 to 4 pm by appointment.</p>",
        "<h2>Required materials</h2><p>Readings and practice problems are provided in Carmen. Bring a notebook to each discussion.</p>",
        "<h2>Course schedule</h2><table><thead><tr><th>Week</th><th>Topic</th><th>Assignment</th></tr></thead><tbody><tr><td>1</td><td>Orientation and foundations</td><td>Diagnostic quiz</td></tr><tr><td>2</td><td>Case study</td><td>Problem set 1</td></tr><tr><td>3</td><td>Peer review</td><td>Draft report</td></tr></tbody></table>",
        "<h2>Grading</h2><ul><li>Weekly work 30%</li><li>Project 30%</li><li>Final exam 40%</li></ul>",
      ].map((html, order) => ({
        id: randomUUID(),
        type: "content",
        locale: "en-US",
        order,
        html,
      }));
      const document = {
        entry,
        components,
        snapshotId: randomUUID(),
        modifiedAt: term.startsAt + "T09:00:00Z",
      };
      await saveDocument(db, document);
      if (index < 3) {
        components[1].html = components[1].html.replace(
          "Thursdays",
          "Wednesdays",
        );
        components[4].html = components[4].html
          .replace("30%", "35%")
          .replace("40%", "35%");
        await saveDocument(db, {
          ...document,
          snapshotId: randomUUID(),
          modifiedAt: term.startsAt + "T17:30:00Z",
        });
      }
    }
  }
  await db.query(
    "UPDATE osu_syllabus.entry_observations SET document_status='saved' WHERE run_id=$1",
    [run],
  );
  await db.query(
    "UPDATE osu_syllabus.sync_runs SET status='complete',completed_at=now() WHERE id=$1",
    [run],
  );
}
