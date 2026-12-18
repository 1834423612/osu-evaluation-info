import { validateSandbox } from "./environment.mjs";

// Supplement the existing Columbus batch. Checked against the 2026-12-14
// complete publication and 16 additional search examples checked on 2026-12-17.
// All 91 identities (term, campus, course, offering)
// have exact descriptions, titles, career, min/max units and GE/Civic tags.
// No other terms, retired definitions, sections or student data are imported.
const digest =
  "19fc3db5cb2ef9bab13fd68ca59696637335437beccceb67cf338a5c083f6066";
const psychology = ["PSYCH 2300", "PSYCH 3310", "PSYCH 3313", "PSYCH 3325"];
const searchExamples = [...psychology, "LING 3701", "PSYCH 1100H"];
const common = [
  "GENED 1201",
  "CIVICLL 2110",
  "CIVICLL 2120",
  "COMPSTD 1100",
  "HISTORY 3676",
  "KNHES 2995",
  "ANTHROP 2200",
];
const columbus = [...common, "GENED 2601.01", "GENED 4001", "CIVICLL 2000"];
const mansfield = [
  ...common,
  "EXP 1100.01",
  "EXP 1100.02",
  "MATH 1150",
  "PSYCH 1100",
  "ART 2100",
  "CHEM 1210",
  "INTSTDS 3450",
  "CSE 1222",
];

export async function campusRecords(db) {
  validateSandbox(process.env);
  if (process.env.WAHO_DEV_REFERENCE_MODE !== "archive")
    throw Error("Expected the local reference archive");
  const {
    rows: [batch],
  } = await db.query(
    `
WITH selected AS (
  SELECT 'MNS' AS campus, unnest($1::text[]) AS code
  UNION SELECT 'COL', unnest($2::text[])
  UNION SELECT 'MNS', catalog_code FROM osu_planning_reference_20261212.rule_course
  WHERE tree_id='30392.7ec80753e965df562316' AND role IN ('leaf','explicit_option') AND NOT excluded
), matched AS (
  SELECT o.term_code,o.campus_code,d.title,d.description,d.code,o.course_id,o.offering_number,
    d.credits_min::text lo,d.credits_max::text hi,d.attributes,d.definition_id
  FROM osu_planning_reference_20261212.course_definition d
  JOIN osu_planning_reference_20261212.course_offering o USING(definition_id)
  JOIN selected s ON (s.code,s.campus)=(d.code,o.campus_code)
  WHERE o.term_code IN ('1268','1272') AND d.status='A' AND d.career='Undergraduate' AND o.verification='exact_match'
), evidence AS (
  SELECT jsonb_agg(to_jsonb(q) ORDER BY q.term_code,q.campus_code COLLATE "C",q.code COLLATE "C",q.course_id,q.offering_number) items FROM matched q
)
SELECT items,encode(sha256(convert_to(items::text,'UTF8')),'hex') digest FROM evidence`,
    [
      [...mansfield, ...psychology],
      [...columbus, ...searchExamples],
    ],
  );
  if (batch?.digest !== digest || batch.items.length !== 91)
    throw Error("Unverified development campus batch");
  // Append search examples to preserve earlier synthetic class identifiers.
  return batch.items.sort(
    (a, b) =>
      Number(searchExamples.includes(a.code)) -
      Number(searchExamples.includes(b.code)),
  );
}

// The small synthetic edition has its own course ids and descriptions. Mirror
// the observed seasons so the same exercise can run without a local archive.
const courses = [
  ["PSYCH 2300", "Research Methods in Psychology", 3, "Prereq: 1100 or 1100H."],
  ["PSYCH 3310", "Sensation and Perception", 3, "Prereq: 1100 or 1100H."],
  [
    "PSYCH 3313",
    "Introduction to Behavioral Neuroscience",
    3,
    "Prereq: 1100 or 1100H.",
  ],
  [
    "PSYCH 3325",
    "Introduction to Social Psychology",
    3,
    "Prereq: 1100 or 1100H.",
  ],
  ["LING 3701", "Language and the Mind", 3, "Prereq: 2000 or Psych 1100."],
  [
    "PSYCH 1100H",
    "Introduction to Psychology",
    3,
    "Prereq: Honors standing. Not open to students with credit for 1100.",
  ],
  ["EXP 1100.01", "University Exploration Survey", 1],
  ["EXP 1100.02", "University Exploration Survey - Transfer", 1],
  ["GENED 1201", "GE Launch Seminar", 1],
  ["GENED 2601.01", "GE Connection Seminar", 1],
  ["GENED 4001", "GE Reflection Seminar", 1],
  ["CIVICLL 2000", "Can We Rule Ourselves?", 3],
  ["CIVICLL 2110", "American Creeds and Conflicts", 3],
  ["CIVICLL 2120", "American Civic Traditions", 3],
  ["COMPSTD 1100", "Intro to the Humanities: Cross-Cultural Perspectives", 3],
  ["HISTORY 3676", "Leadership in History", 3],
  ["INTSTDS 3450", "Human Rights: An Introduction", 3],
  ["KNHES 2995", "Food is Function, Movement is Medicine", 4],
  ["ACCTMIS 2300", "Introduction to Accounting II", 3, "Prereq: ACCTMIS 2200."],
  [
    "CSE 2111",
    "Modeling and Problem Solving with Spreadsheets and Databases",
    3,
  ],
  [
    "CSE 1222",
    "Introduction to Computer Programming in C++ for Engineers and Scientists",
    3,
  ],
  ["MATH 1131", "Calculus for Business", 5],
  ["ECON 2002.01", "Principles of Macroeconomics", 3],
];
const business = ["ACCTMIS 2300", "CSE 2111", "MATH 1131", "ECON 2002.01"];
const autumn = new Set([
  "EXP 1100.02",
  "ACCTMIS 2200",
  "MATH 1150",
  "ANTHROP 2200",
]);
const spring = new Set([
  "BUSOBA 2320",
  "ACCTMIS 2300",
  "CIVICLL 2120",
  "CSE 1222",
]);

export function syntheticCampusRows(offerings, term, departments) {
  const index = new Map(offerings.map((row) => [row[0] + " " + row[1], row]));
  for (const [code, name, hours, note] of courses) {
    const [subject, number] = code.split(" ");
    const title =
      code === "CIVICLL 2110" && term === "1272"
        ? "The American Experiment"
        : name;
    index.set(code, [
      subject,
      number,
      title,
      hours,
      departments.get(subject) ?? "DEV · " + subject,
      "DEV · " + (note ?? title),
    ]);
  }
  const regional = [
    ...mansfield,
    ...business,
    "MATH 1151",
    "ENGLISH 1110.01",
    "ECON 2001.01",
    "BUSOBA 2320",
    "ACCTMIS 2200",
  ];
  return [
    ...[...columbus, ...business].map((code) => ["COL", index.get(code)]),
    ...regional
      .filter((code) => !(term === "1268" ? spring : autumn).has(code))
      .map((code) => ["MNS", index.get(code)]),
    ...searchExamples.map((code) => ["COL", index.get(code)]),
    ...(term === "1268" ? psychology.slice(2) : psychology.slice(0, 2)).map(
      (code) => ["MNS", index.get(code)],
    ),
  ];
}

// Stagger the synthetic lectures so both terms can be tried in the simulator.
const blocks = new Map([
  ["EXP 1100.01", 0],
  ["CIVICLL 2120", 0],
  ["GENED 1201", 1],
  ["CSE 2111", 1],
  ["MATH 1131", 2],
  ["MATH 1150", 2],
  ["MATH 1151", 2],
  ["ENGLISH 1110.01", 3],
  ["ECON 2002.01", 3],
  ["ECON 2001.01", 4],
  ["CHEM 1210", 4],
  ["ART 2100", 5],
  ["COMPSTD 1100", 5],
]);
export function regionalMeeting(code) {
  const block = blocks.get(code);
  if (block === undefined) return {};
  const start = 8 + Math.floor(block / 2) * 2;
  const time = (hour) => String(hour).padStart(2, "0");
  const mw = block % 2 === 0;
  return {
    startTime: time(start) + ":00",
    endTime: time(start + 1) + ":20",
    monday: mw,
    wednesday: mw,
    tuesday: !mw,
    thursday: !mw,
  };
}
