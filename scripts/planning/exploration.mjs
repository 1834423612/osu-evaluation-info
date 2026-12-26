// Admissions describes the seven tracks. BDP stores their plan identifiers,
// sometimes with older wording. Only reviewed IDs bridge the two catalogs.
// Labels and sample subjects must never assign a degree or an admission status.
import { DomUtils, parseDocument } from "htmlparser2";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const urls = {
  timeline: "https://exploration.osu.edu/student-resources/exp-timeline/",
  undecided: "https://undergrad.osu.edu/majors-and-academics/undecided",
  codes: "https://degreeplanner.osu.edu/",
  criteria:
    "https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-by-criteria-to-enter/",
};
const file = new URL(
  "../../src/lib/planning/exploration-snapshot.json",
  import.meta.url,
);
const audiences = {
  firstYear: "New first year students",
  transfer: "New transfer students",
  campusChange: "New campus change students",
};
function audienceUrl(audience) {
  return (
    "https://exploration.osu.edu/new-to-exploration/" +
    audiences[audience].toLowerCase().replaceAll(" ", "-") +
    "/"
  );
}
// Undergraduate Admissions detail ID → verified UGRD plan code.
// The UEXP program IDs in BDP order below are 602, 73, 200, 512, 827, 1127, 1438.
const plans = new Map([
  ["252", "EXPLORING"],
  ["333", "AID-PRE"],
  ["336", "BCC-PRE"],
  ["335", "EDUPUB-PRE"],
  ["257", "HLTHPR-PRE"],
  ["258", "MIEXPL-PRE"],
  ["334", "SCITEC-PRE"],
]);
const types = new Map([
  ["New first-semester freshmen", "firstYear"],
  [
    "New first-semester freshmen honors students or student-athletes",
    "honorsOrAthlete",
  ],
  ["Regional campus change, transfer or major change students", "change"],
]);

const text = (node) => DomUtils.innerText(node).replace(/\s+/g, " ").trim();
const rows = (root, ...tags) =>
  DomUtils.findAll((n) => tags.includes(n.name), root.childNodes);

export function extractTimeline(html) {
  const root = parseDocument(html);
  const summers = rows(root, "p", "li")
    .flatMap((p) => text(p).split(/(?<=[.?!]) /))
    .filter((t) => /\bsummer\b/i.test(t));
  if (
    !summers.length ||
    summers.some(
      (t) => !/^Summer term does not count against the timeline\.$/i.test(t),
    )
  )
    throw new Error("Summer treatment changed");
  const tables = rows(root, "table").filter((table) =>
    rows(table, "caption").some(
      (c) => text(c) === "EXP Timeline by student type",
    ),
  );
  if (tables.length !== 1) throw new Error("Missing or ambiguous EXP timeline");
  const counts = new Map();
  for (const row of rows(tables[0], "tr")) {
    const fields = rows(row, "td").map(text);
    if (!fields.length && rows(row, "th").length) continue;
    const type = types.get(fields[0]);
    const n = fields[1]?.match(/^([1-9]) semesters?$/)?.[1];
    if (fields.length !== 2 || !type || !n || counts.has(type))
      throw new Error("Unexpected EXP timeline row");
    counts.set(type, Number(n));
  }
  if (counts.size !== types.size) throw new Error("Missing EXP student type");
  return {
    firstYear: counts.get("firstYear"),
    honorsOrAthlete: counts.get("honorsOrAthlete"),
    change: counts.get("change"),
    summerCounts: false,
  };
}

export function extractDirectory(html) {
  const entries = rows(parseDocument(html), "h4", "a");
  function boundary(title) {
    const matches = entries.filter((n) => n.name === "h4" && text(n) === title);
    if (matches.length !== 1)
      throw new Error("Missing or ambiguous EXP section: " + title);
    return entries.indexOf(matches[0]);
  }
  const start = boundary("Option 1: University Exploration");
  const end = boundary("Option 2: Undecided majors within a college or school");
  const tracks = new Map();
  const names = new Set();
  for (const anchor of entries.slice(start + 1, end)) {
    const url = new URL(anchor.attribs.href, urls.undecided);
    if (url.protocol === "http:") url.protocol = "https:";
    if (
      url.href === "https://exploration.osu.edu/" &&
      text(anchor) === "University Exploration"
    )
      continue;
    const id = url.href.match(
      /^https:\/\/undergrad\.osu\.edu\/majors-and-academics\/majors\/detail\/(\d+)$/,
    )?.[1];
    const code = plans.get(id);
    const name = text(anchor).replace(/^University Exploration [–-] /, "");
    if (
      anchor.name !== "a" ||
      !code ||
      !name ||
      name.length > 100 ||
      tracks.has(id) ||
      names.has(name)
    )
      throw new Error("Unexpected or duplicate EXP link");
    names.add(name);
    tracks.set(id, { code, name, url: url.href });
  }
  if (tracks.size !== plans.size) throw new Error("Missing EXP track");
  return Array.from(plans.keys(), (id) => tracks.get(id));
}

export function extractExamples(html, track) {
  const root = parseDocument(html);
  const general = track.code === "EXPLORING";
  const headings = rows(root, "h1");
  const title = track.name + (general ? "" : " Exploration");
  if (
    headings.length !== 1 ||
    text(headings[0]).replace(/^University Exploration [–-] /, "") !== title ||
    !rows(root, "p").some((p) => text(p) === "Program: University Exploration")
  )
    throw new Error("Wrong EXP detail page: " + track.code);
  const samples = rows(root, "p").filter((p) =>
    /^Sample majors:?$/i.test(text(p)),
  );
  if (
    general &&
    !samples.length &&
    rows(root, "h4").some((h) => text(h) === "General Exploration")
  )
    return [];
  const list = samples.length === 1 && DomUtils.nextElementSibling(samples[0]);
  if (!list || list.name !== "ul" || general)
    throw new Error("Missing or ambiguous sample list: " + track.code);
  const examples = rows(list, "li").map(text);
  if (
    !examples.length ||
    examples.length > 60 ||
    new Set(examples).size !== examples.length ||
    examples.some((s) => !s || s.length > 130)
  )
    throw new Error("Invalid EXP examples: " + track.code);
  return examples;
}

// A regional campus move is not an external transfer. Its optional course
// cannot stand in for either of the two first-term surveys or college entry.
export function extractSurvey(html, audience) {
  const root = parseDocument(html);
  const title = rows(root, "h1").map(text);
  const optional = audience === "campusChange";
  const headings = rows(root, "h3")
    .map(text)
    .filter((h) => /^EXP \d/.test(h));
  const course = headings[0]?.match(
    optional
      ? /^(EXP \d{4}(?:\.\d+)?) option$/
      : /^(EXP \d{4}(?:\.\d+)?) survey course$/,
  )?.[1];
  const paragraphs = rows(root, "p").map(text);
  const descriptions = paragraphs.filter((p) => p.startsWith(course + " is "));
  const credits = descriptions[0]?.match(
    optional
      ? / is an optional ([1-9]) credit[- ]hour class\b/
      : / is a ([1-9]) credit[- ]hour (?:asynchronous online )?class\b/,
  )?.[1];
  if (
    title.length !== 1 ||
    title[0] !== audiences[audience] ||
    headings.length !== 1 ||
    !course ||
    descriptions.length !== 1 ||
    !credits ||
    (!optional &&
      !paragraphs.some((p) =>
        p.includes(
          "All Ohio State students take a survey course in their first term",
        ),
      ))
  )
    throw new Error("Unexpected EXP course or audience: " + audience);
  return {
    course,
    credits: Number(credits),
    optional,
    url: audienceUrl(audience),
  };
}

// Reviewed UGRD crosswalk (BDP 20261212-r02). A department can offer several
// unrelated pathways. Require the exact Admissions link AND its list label.
// Blank entries are reviewed tracks without a one-to-one degree destination.
// Title-only matches would silently merge RN completion with traditional BSN,
// or Fisher Economics with Arts & Sciences Economics.
const majors = {
  "1:Business - Accounting": "ACCTING-BS",
  "2:Actuarial Science": "ACTSCI-BS",
  "4:African American and African Studies": "AFAMAST-BA",
  "5:Agribusiness and Applied Economics": "AGBUSAE-BS",
  "7:Agricultural Communication": "AGRCOMM-BS",
  "8:Agricultural Systems Management": "AGSYSMT-BS",
  "12:Animal Sciences": "ANIMSC-BS",
  "14:Anthropology": "ANTHROP-BA",
  "15:Arabic": "ARABIC-BA",
  "16:Architecture": "ARCH-BS",
  "16:Architecture premajor": "ARCH-BS",
  "17:Art (Bachelor of Arts)": "ART-BA",
  "17:Art": "ART-BFA",
  "17:Art premajor": "",
  "18:Art Education": "ARTEDU-BAE",
  "20:Astronomy and Astrophysics": "ASTRON-BS",
  "24:Biochemistry": "BIOCHEM-BA BIOCHEM-BS",
  "26:Biology": "BIOLOGY-BA BIOLOGY-BS",
  "29:Chemical Engineering": "CHEMENG-BS",
  "30:Chemistry": "CHEM-BA CHEM-BS",
  "31:Chinese": "CHINESE-BA",
  "33:City and Regional Planning": "CRPLAN-BS",
  "34:Civil Engineering": "CIVENG-BS",
  "35:Classics": "CLASSIC-BA",
  "36:Communication premajor": "COMM-BA",
  "36:Communication - Analysis and Engagement specialization": "",
  "36:Communication - Strategic Communication specialization": "",
  "36:Communication - Communication Technology specialization": "",
  "37:Comparative Studies": "COMPSTD-BA",
  "38:Computer and Information Sciences": "CPTRINF-BA CPTRINF-BS",
  "38:Computer & Information Sciences": "CPTRINF-BA CPTRINF-BS",
  "39:Computer Science and Engineering": "CSENG-BS",
  "39:Computer Science & Engineering": "CSENG-BS",
  "40:Construction Systems Management": "CONSYM-BSC",
  "41:Criminology and Criminal Justice Studies": "CRIMINO-BA",
  "43:Dance": "DANCE-BFA",
  "44:Dental Hygiene": "DENTHYG-BS",
  "47:Design": "VSLDSN-BSD",
  "49:Economics": "ECON-BA ECON-BS",
  "50:Electrical and Computer Engineering": "ECENG-BS",
  "51:Engineering Physics": "ENGPHYS-BS",
  "53:English": "ENGLISH-BA",
  "54:Entomology": "ENTMLGY-BS",
  "56:Environmental Engineering": "ENVENG-BS",
  "57:Environmental Policy and Decision Making": "ENVPDM-BS",
  "58:Environmental Science": "ENVSCI-BS",
  "59:Evolution and Ecology": "EVOLECO-BS",
  "60:Exercise Science Education": "EXERSCI-BS",
  "64:Film Studies": "FILMSTD-BA",
  "65:Business - Finance": "FINANCE-BS",
  "66:Food Business Management": "FDBUSMG-BS",
  "67:Food Science and Technology": "FDSCTE-BSF",
  "68:Agricultural Engineering": "FABENG-BS",
  "68:Biological Engineering": "FABENG-BS",
  "68:Ecological Engineering": "FABENG-BS",
  "68:Food Engineering": "FABENG-BS",
  "69:Forestry, Fisheries and Wildlife": "FFW-BS",
  "70:French": "FRENCH-BA",
  "71:Geography": "GEOG-BA GEOG-BS",
  "73:Earth Science": "EARTHSC-BA EARTHSC-BS",
  "75:German": "GERMAN-BA",
  "76:Health Information Management & Systems": "HIMS-BS",
  "78:Health Sciences": "HSPROG-BS",
  "80:History": "HISTORY-BA",
  "81:History of Art": "HISTART-BA",
  "82:Hospitality Management": "HSPMGT-BS",
  "83:Human Development and Family Science": "HUMDFS-BS",
  "84:Human Nutrition - Dietetics": "HUNUTR-BS",
  "84:Human Nutrition - Nutrition in Industry": "HUNUTR-BS",
  "84:Human Nutrition - Nutrition Sciences": "HUNUTR-BS",
  "85:Business - Human Resources": "HUMNRES-BS",
  "87:Industrial and Systems Engineering": "INDENG-BS",
  "88:Business - Information Systems": "INFOSYS-BS",
  "89:Business - International Business": "INTLBUS-BS",
  "90:International Studies": "INTSTD-BA INTSTD-BS",
  "90:International Studies - World Economy & Business specialization": "",
  "90:International Studies - Information Security": "",
  "90:International Studies premajor": "INTSTD-BA INTSTD-BS",
  "91:Islamic Studies": "ISLAMST-BA",
  "92:Italian": "ITALIAN-BA",
  "93:Japanese": "JAPANES-BA",
  "95:Journalism": "JOURNAL-BA",
  "96:Korean": "KOREAN-BA",
  "97:Landscape Architecture": "LARCH-BS",
  "97:Landscape Architecture premajor": "LARCH-BS",
  "99:Linguistics": "LINGUIS-BA",
  "100:Business - Logistics Management": "LOGMGMT-BS",
  "103:Business - Marketing": "MARKETG-BS",
  "104:Materials Science and Engineering": "MATSENG-BS",
  "106:Math - Financial track": "",
  "106:Mathematics": "MATH-BS",
  "109:Medical Laboratory Science": "MEDLBS-BS",
  "111:Microbiology": "MICRBIO-BS",
  "113:Modern Greek": "MDRNGRK-BA",
  "114:Molecular Genetics": "MOLGEN-BS",
  "116:Nursing": "NURSING-BS",
  "118:Business - Operations Management": "OPERMGT-BS",
  "119:Natural Resource Management": "NATRESM-BS",
  "122:Philosophy": "PHILOS-BA",
  "124:Physics": "PHYSICS-BS",
  "127:Political Science": "POLITSC-BS POLSCI-BA",
  "128:Portuguese": "",
  "136:Professional Golf Management": "PGM-BS",
  "137:Psychology": "PSYCH-BA PSYCH-BS",
  "139:Radiological Sciences and Therapy": "RADSCI-BS",
  "139:Radiologic Sciences and Therapy": "RADSCI-BS",
  "140:Business - Real Estate": "REALEST-BS",
  "141:Respiratory Therapy": "RESPTHR-BS",
  "143:Russian": "RUSSIAN-BA",
  "146:Social Work": "SOCWORK-BS",
  "147:Sociology": "SOCIOL-BA SOCIOL-BS",
  "148:Spanish": "SPANISH-BA",
  "149:Special Education": "SPECED-BS",
  "151:Speech and Hearing Science": "SPHHRNG-BA",
  "152:Sport Industry": "SPRTIND-BS",
  "156:Theatre": "THEATRE-BA",
  "158:Welding Engineering": "WELDENG-BS",
  "159:Women's, Gender and Sexuality Studies": "WGSST-BA",
  "160:World Literatures": "WRLDLIT-BA",
  "161:Zoology": "ZOOLOGY-BA ZOOLOGY-BS",
  "163:Music Education": "MUSEDU-BME",
  "166:Music, Bachelor's of Fine Arts": "",
  "170:Consumer and Family Financial Services": "FMRESM-BS",
  "171:Fashion and Retail Studies": "TXTLCLO-BS",
  "189:Aviation": "AVIATIO-BS",
  "192:Pharmaceutical Sciences": "PHARMSC-BS",
  "194:Geographic Information Science": "GEOGINF-BS",
  "195:Atmospheric Sciences": "ATMOSSC-BS",
  "196:Public Management, Leadership and Policy": "PUBMLP-BA",
  "200:Business - Business Management": "GENLBUS-BS",
  "241:RN-to-BSN completion program in Nursing": "RNNURS-BS",
  "262:Community Leadership": "COMLDR-BS",
  "263:Plant Pathology": "PLNTPTH-BS",
  "264:Romance Studies": "ROMCSTS-BA",
  "265:Horticulture and Crop Science": "HRTCROP-BS",
  "268:Integrated Language Arts/English Education": "LANGLED-BS",
  "269:Science and Mathematics Education": "STEMED-BS",
  "270:Teaching English to Speakers of Other Languages": "TESOLED-BS",
  "271:Neuroscience": "NEURO-BS",
  "277:Anthropological Sciences": "ANTHSCI-BS",
  "294:Public Health Sociology premajor": "PUBHLTH-BS",
  "294:Environmental Public Health": "PUBHLTE-BS",
  "294:Public Health Methods": "",
  "294:Public Health Sociology": "PUBHLTH-BS",
  "294:Environmental Public Health premajor": "PUBHLTE-BS",
  "294:Public Health premajor": "",
  "295:Arts Management": "ARTED-BAMA",
  "296:Culinary Science": "CULNSCI-BS",
  "297:Primary Education (K - grade 5)": "ECHLDED-BS",
  "297:Primary Education (K - grade 5) with Visual Impairment License":
    "VIEDU-BS",
  "298:Middle Childhood Education": "MCHLDED-BS",
  "299:Child and Youth Studies": "CHLDYST-BS",
  "300:Environment, Economy, Development and Sustainability": "EEDSUS-BSE",
  "301:Health Promotion, Nutrition and Exercise Science": "HPNES-BS",
  "302:Religious Studies": "RELSTDS-BA",
  "303:Agriscience Education": "ASE-BS",
  "309:Air Transportation premajor": "AIRTRAN-BA",
  "309:Professional Pilot track of Air Transportation major": "",
  "329:Data Analytics": "DATA-BS",
  "330:Business - Economics": "ECONBUS-BS",
  "331:World Politics": "WRLDPOL-BA",
  "337:Moving-Image Production": "MVNGIMG-BA",
  "338:Public Policy Analysis": "PUBPOAN-BS",
  "340:Italian Studies": "ITALSTD-BA",
  "341:Statistics": "STAT-BS",
  "342:Philosophy, Politics and Economics": "PHLPOEC-BA",
  "343:Medical Anthropology": "MEDANTH-BA MEDANTH-BS",
  "344:Business - Aviation Management": "AVIAMGT-BS",
  "346:Hebrew and Jewish Studies": "HBRJWST-BA",
  "347:Music, Bachelor's of Science": "MUSIC-BS",
  "348:Music (Bachelor of Arts)": "MUSIC-BA",
  "348:Music (audition + music theory placement test)": "",
  "349:Engineering Technology": "ENGTECH-BS",
  "351:French and Francophone Studies": "FRFRSTD-BA",
  "353:Integrated Social Studies": "ISS-BS",
  "367:Leadership": "LEADASC-BA",
  "372:American Sign Language: Applied Communication and Community Studies":
    "ASLACCS-BA",
};
const limited = new Map([
  ["Aerospace Engineering", "AEROENG-BS"],
  ["Biomedical Engineering", "BIOMEDE-BS"],
  ["Mechanical Engineering", "MECHENG-BS"],
]);
const areas = new Map([
  ["AID-PRE", "Arts, innovation and creativity"],
  ["BCC-PRE", "Behavior, culture and context"],
  ["EDUPUB-PRE", "Education and public service"],
  ["HLTHPR-PRE", "Health professions"],
  ["MIEXPL-PRE", "Management and industry"],
  ["SCITEC-PRE", "Science, technology and the environment"],
]);
const otherMajorHeadings = new Map([
  [
    "EDUPUB-PRE",
    [
      "Undergraduate majors with teaching licensure",
      "Public service, public interest and public education majors",
    ],
  ],
  [
    "HLTHPR-PRE",
    [
      "Health majors preparing students for licensure at the Bachelor's level",
      "Other health and wellness majors at Ohio State",
    ],
  ],
  [
    "MIEXPL-PRE",
    ["Business-related majors outside of the Fisher College of Business"],
  ],
  [
    "SCITEC-PRE",
    [
      "Majors in the College of Engineering",
      "Computing majors at Ohio State",
      "Science, technology and environment majors outside Engineering",
    ],
  ],
]);

function addMajor(found, node) {
  const title = text(node);
  if (!title || node.name !== "a") return;
  const href = node.attribs.href ?? "";
  if (
    href === "https://chasecenter.osu.edu/academics" &&
    title === "Civics, Law and Leadership"
  ) {
    found.add("CIVICLL-BA");
    return;
  }
  const id = href.match(
    /^https:\/\/undergrad\.osu\.edu\/majors-and-academics\/majors\/detail\/(\d+)$/,
  )?.[1];
  if (!id) return;
  const key = id + ":" + title;
  if (!Object.hasOwn(majors, key))
    throw new Error("Unreviewed EXP major link: " + key);
  if (majors[key]) for (const code of majors[key].split(" ")) found.add(code);
}
function areaRows(html, title) {
  const root = parseDocument(html);
  const headings = rows(root, "h1");
  if (headings.length !== 1 || !title || text(headings[0]) !== title)
    throw new Error("Unexpected EXP field page: " + title);
  const entries = rows(root, "h1", "h2", "h3", "li", "a");
  return entries.slice(entries.indexOf(headings[0]) + 1);
}

export function extractField(html, code) {
  const found = new Set();
  let include = false,
    section = "";
  for (const node of areaRows(html, areas.get(code))) {
    if (node.name === "h2") {
      const heading = text(node);
      if (/\bminors$/i.test(heading)) {
        if (!found.size) break;
        return [...found].sort();
      }
      include =
        heading === areas.get(code) + " majors" ||
        !!otherMajorHeadings.get(code)?.includes(heading);
      section = "";
    } else if (node.name === "h3") {
      section = text(node);
      if (/\bminors\b/i.test(section)) include = false;
    } else if (include) {
      // These three are unlinked list items on the engineering page only.
      if (
        node.name === "li" &&
        code === "SCITEC-PRE" &&
        section === "Limited space programs" &&
        limited.has(text(node))
      )
        found.add(limited.get(text(node)));
      else addMajor(found, node);
    }
  }
  throw new Error("Missing EXP majors or minors boundary: " + code);
}

// The second OSU directory cross-lists majors omitted from the individual
// focus pages. Keep its provenance separate, including distinct source URLs.
export function extractCriteriaFields(html) {
  const keys = new Map(
    Array.from(areas, ([code, name]) => [
      name.replaceAll(",", "").replace(" and the ", " and "),
      code,
    ]),
  );
  const result = new Map();
  let group;
  let suffix;
  for (const row of areaRows(html, "Majors by criteria to enter")) {
    if (row.name === "h2") {
      const title = text(row);
      if (title === "Side nav bar") break;
      const gpa = /^([0-4]\.\d) Ohio State GPA required$/.exec(title);
      if (gpa) suffix = " with " + gpa[1] + " GPA minimum";
      else if (title === "Application required")
        suffix = " majors with applications";
      else if (title === "No GPA requirement")
        suffix = " with no GPA requirement";
      else throw new Error("Unknown EXP criterion: " + title);
      group = null;
    } else if (row.name === "h3") {
      if (!suffix || !text(row).endsWith(suffix))
        throw new Error("Unexpected EXP criterion heading: " + text(row));
      const name = text(row).slice(0, -suffix.length).replaceAll(",", "");
      const code = keys.get(name);
      if (!code) throw new Error("Unknown EXP field: " + name);
      if (!result.has(code)) result.set(code, new Set());
      group = result.get(code);
    } else if (group) addMajor(group, row);
  }
  if (
    result.size !== areas.size ||
    Array.from(result.values()).some((group) => !group.size)
  )
    throw new Error("Missing EXP field");
  return new Map(
    Array.from(result, ([code, group]) => [code, [...group].sort()]),
  );
}

async function collectFields(load) {
  const criteria = extractCriteriaFields(await load(urls.criteria));
  const fields = [];
  for (const [code, title] of areas) {
    const slug = title.toLowerCase().replaceAll(",", "").replaceAll(" ", "-");
    const url =
      "https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-and-minors-by-area-of-focus/" +
      slug +
      "/";
    const listed = extractField(await load(url), code);
    fields.push({
      code,
      url,
      listed,
      criteria: criteria.get(code).filter((c) => !listed.includes(c)),
    });
  }
  return fields;
}

async function download(url) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("text/html")
  )
    throw new Error("Unexpected OSU response for " + url);
  let size = 0;
  const parts = [];
  for await (const part of response.body) {
    size += part.length;
    if (size > 2_000_000) throw new Error("Oversized OSU response for " + url);
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

function readSnapshot(target) {
  return readFile(target, "utf8").catch((e) => {
    if (e.code !== "ENOENT") throw e;
    return null;
  });
}

export async function sync({
  target = file,
  load = download,
  write = false,
} = {}) {
  const previous = await readSnapshot(target);
  const [timeline, directory] = await Promise.all([
    load(urls.timeline),
    load(urls.undecided),
  ]);
  const next = {
    urls,
    timeline: extractTimeline(timeline),
    tracks: [],
    survey: {},
    fields: await collectFields(load),
  };
  for (const audience of Object.keys(audiences)) {
    next.survey[audience] = extractSurvey(
      await load(audienceUrl(audience)),
      audience,
    );
  }
  if (
    new Set(Object.values(next.survey).map((s) => s.course)).size !==
    Object.keys(audiences).length
  )
    throw new Error("Ambiguous EXP course assignments");
  for (const track of extractDirectory(directory)) {
    next.tracks.push({
      ...track,
      examples: extractExamples(await load(track.url), track),
    });
  }
  if (previous !== null) {
    const prior = JSON.parse(previous);
    for (const old of prior.fields ?? []) {
      const found = next.fields.find((f) => f.code === old.code);
      if (
        !found ||
        found.url !== old.url ||
        old.listed.some((c) => !found.listed.includes(c)) ||
        old.criteria.some(
          (c) => !found.criteria.includes(c) && !found.listed.includes(c),
        )
      )
        throw new Error("Missing or reassigned EXP field data: " + old.code);
    }
    for (const old of prior.tracks) {
      const found = next.tracks.find((t) => t.code === old.code);
      if (
        !found ||
        old.url !== found.url ||
        old.name !== found.name ||
        old.examples.some((s) => !found.examples.includes(s))
      )
        throw new Error("Missing or reassigned EXP data: " + old.code);
    }
    if (JSON.stringify(prior) === JSON.stringify(next)) return next;
  }
  if (!write)
    throw new Error("EXP data changed. Review OSU pages before --write.");
  const temp = new URL(target.href + "." + process.pid + ".tmp");
  await writeFile(temp, JSON.stringify(next, null, 2) + "\n", { flag: "wx" });
  try {
    if (previous !== (await readSnapshot(target)))
      throw new Error("EXP snapshot changed during refresh");
    await rename(temp, target);
  } finally {
    await unlink(temp).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
  }
  return next;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== "--write"))
    throw new Error("Expected only optional --write");
  const { timeline, tracks, fields } = await sync({
    write: args[0] === "--write",
  });
  console.log(
    tracks.length,
    "EXP tracks,",
    tracks.flatMap((t) => t.examples).length,
    "sample labels,",
    new Set(fields.flatMap((f) => [...f.listed, ...f.criteria])).size,
    "listed program codes",
    timeline,
  );
}
