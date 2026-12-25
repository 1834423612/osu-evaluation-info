// Read-only by default. A reviewed update replaces the file only after
// every independent public page and the previous coverage have validated.
import { parseDocument, DomUtils } from "htmlparser2";
import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const target = new URL(
  "../../src/lib/planning/college-entry-snapshot.json",
  import.meta.url,
);
const urls = {
  colleges: "https://oaa.osu.edu/about-office/campuses-and-colleges",
  current:
    "https://exploration.osu.edu/student-resources/declaring-a-major-or-premajor/",
  transfer:
    "https://undergrad.osu.edu/apply/transfer/admission-criteria/enrollment-criteria",
  fisher: "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes",
  external: "https://fisher.osu.edu/undergraduate/admissions/future-students",
  campus: "https://campuschange.osu.edu/process.html",
  criteria:
    "https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-by-criteria-to-enter/",
};
const patterns = {
  session: /\b(?:Carmen|information session|online module|workshop)\b/i,
  application: /\b(?:application|apply|applications)\b/i,
  advising: /\b(?:advisor|advising|appointment|counselor)\b/i,
  portfolio: /\bportfolio/i,
  audition: /\baudition/i,
  interview: /\binterview/i,
  exam: /\bexam(?:ination)?s?\b/i,
  premajor: /\bpre[- ]?major/i,
  prerequisites: /\bprerequisite/i,
  gpa: /\bGPA\b/i,
};
function blocks(html) {
  return DomUtils.findAll(
    (n) =>
      ["h2", "h3", "li", "p"].includes(n.name) ||
      (n.name === "div" &&
        n.attribs.role === "region" &&
        !n.children.some((child) => child.name === "h3")),
    parseDocument(html).childNodes,
  )
    .map((n) => ({
      tag: n.name,
      text: DomUtils.innerText(n).replace(/\s+/g, " ").trim(),
    }))
    .filter((n) => n.text);
}
function range(rows, heading, end) {
  const start = rows.findIndex(
    (row) => row.tag === "h2" && row.text === heading,
  );
  if (start < 0) throw new Error("Missing section: " + heading);
  const rest = rows.slice(start + 1);
  const stop = rest.findIndex(end);
  return stop < 0 ? rest : rest.slice(0, stop);
}
function fingerprint(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 20);
}
// OSU lists the same major under several focus areas. Preserve distinct entry
// stages, and never treat competitive or typical numbers as required GPAs.
export function extractCriteria(html) {
  const rows = DomUtils.findAll(
    (n) => n.name === "h2" || n.name === "li",
    parseDocument(html).childNodes,
  );
  const groups = new Map();
  const content = [];
  let category = null;
  for (const row of rows) {
    const text = DomUtils.innerText(row).replace(/\s+/g, " ").trim();
    if (row.name === "h2") {
      const gpa = text.match(/^([0-4]\.\d+) Ohio State GPA required$/i)?.[1];
      category = gpa
        ? { type: "gpa", gpa }
        : text === "No GPA requirement"
          ? { type: "open", gpa: null }
          : text === "Application required"
            ? { type: "application", gpa: null }
            : null;
      continue;
    }
    if (!category) continue;
    const anchor = DomUtils.findOne((n) => n.name === "a", row.childNodes);
    if (!anchor) throw new Error("Unrecognized major entry");
    const title = DomUtils.innerText(anchor).replace(/\s+/g, " ").trim();
    if (!title || title.length > 150) throw new Error("Invalid major name");
    const annotation = text.slice(title.length);
    const stage = annotation.match(
      /(\d\.\d+) GPA for premajor, (\d\.\d+) GPA for major/i,
    );
    if (stage && stage[1] !== category.gpa)
      throw new Error("Conflicting GPA for " + title);
    const type =
      category.type === "application"
        ? (annotation
            .match(/\b(audition|petition|portfolio)\b/i)?.[1]
            ?.toLowerCase() ?? category.type)
        : category.type;
    const facts = { type, gpa: category.gpa, majorGpa: stage?.[2] ?? null };
    const key = JSON.stringify(facts);
    if (!groups.has(key)) groups.set(key, { ...facts, names: [] });
    const names = groups.get(key).names;
    if (!names.includes(title)) names.push(title);
    content.push(text);
  }
  if (!groups.size) throw new Error("Missing major criteria");
  return {
    groups: Array.from(groups.values()),
    fingerprint: fingerprint(content.join(" ")),
  };
}
export function extractSchools(html, heading) {
  const sections = [];
  for (const row of range(blocks(html), heading, (row) => row.tag === "h2")) {
    if (row.tag === "h3") sections.push({ name: row.text, content: [] });
    else if (sections.length) sections.at(-1).content.push(row.text);
  }
  return sections.map(({ name, content }) => {
    if (!content.length) throw new Error("Empty section: " + name);
    const body = content.join(" ");
    return {
      name,
      signals: Object.entries(patterns)
        .filter(([, r]) => r.test(body))
        .map(([k]) => k),
      fingerprint: fingerprint(body),
    };
  });
}

function value(text, re) {
  const matches = Array.from(text.matchAll(new RegExp(re.source, "gi")));
  if (matches.length !== 1) throw new Error("Expected one match for " + re);
  return matches[0][1];
}
function count(word) {
  const n =
    Number(word) ||
    [
      "zero",
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
      "ten",
      "eleven",
      "twelve",
    ].indexOf(word.toLowerCase());
  if (n < 1 || n > 16) throw new Error("Unsupported count");
  return n;
}
const months =
  "January February March April May June July August September October November December".split(
    " ",
  );
function date(token) {
  const [m, d] = token.split(" ");
  const month = months.indexOf(m) + 1;
  if (
    !month ||
    Number(d) < 1 ||
    new Date(2000, month - 1, Number(d)).getMonth() !== month - 1
  )
    throw new Error("Invalid admission date");
  return [month, Number(d)];
}
export function extractFisher(html) {
  const rows = blocks(html);
  const text = rows.map((n) => n.text).join(" ");
  const options = rows.filter(
    (n) => n.tag === "li" && /^Enroll in BUSADM/i.test(n.text),
  );
  if (options.length !== 1)
    throw new Error("Expected one Fisher course option");
  const course = value(
    options[0].text,
    /^Enroll in (BUSADM \d{4}(?:\.\d+)?)\b/,
  );
  const lockCourse = value(
    text,
    /students who do not enroll in (BUSADM \d{4}(?:\.\d+)?) will have a registration lock[^.]*until they complete a Major Change Workshop\b/,
  );
  if (
    lockCourse !== course ||
    !/change their major to business must complete[^.]+first semester in Fisher/i.test(
      text,
    ) ||
    !/one of two ways/i.test(text)
  )
    throw new Error("Fisher alternatives or registration hold changed");
  const windows = {};
  for (const term of ["autumn", "spring", "summer"]) {
    const window = value(
      text,
      new RegExp(
        term +
          " admission: ([A-Za-z]+ [0-9]{1,2} through [A-Za-z]+ [0-9]{1,2})",
      ),
    );
    windows[term] = window.split(" through ").flatMap(date);
    const [from, first, to, last] = windows[term];
    if (from > to || (from === to && first > last))
      throw new Error("Reversed application window: " + term);
  }
  return {
    course,
    writing: {
      minimum: value(
        text,
        /Completion of English 1110 or any Writing and Information Literacy \(WIL\) GE with a grade of ([A-D][+-]?) or better/,
      ).toUpperCase(),
    },
    math: {
      minimum: value(
        text,
        /Completion of Math 1131 or 1151 or equivalent with a grade of ([A-D][+-]?) or better/,
      ).toUpperCase(),
    },
    credits: count(
      value(text, /Enroll in BUSADM [\d.]+.{0,80}?This (\w+)-credit/),
    ),
    duration: count(
      value(
        text,
        /Attend a Major Change Workshop: This (\w+)-hour, in-person workshop/,
      ),
    ),
    notice: count(
      value(
        text,
        /registration information[^.]+email within the first (\w+) weeks/,
      ),
    ),
    gpa: value(text, /Minimum Ohio State GPA of ([0-4]\.\d+) or better/),
    hours: Number(
      value(
        text,
        /Completion of (\d+) semester hours of coursework \(this includes transfer credit, EM, AP, PSEO\)/,
      ),
    ),
    graded: Number(
      value(
        text,
        /Completion at least (\d+) semester hours of Ohio State letter-graded coursework earned after high school graduation/,
      ),
    ),
    windows,
    fingerprint: fingerprint(
      rows
        .slice(
          rows.findIndex((n) => /Minimum Ohio State GPA/.test(n.text)),
          rows.findIndex((n) => /Contact Information/.test(n.text)),
        )
        .map((n) => n.text)
        .join(" "),
    ),
  };
}

export function extractCampus(html) {
  const text =
    blocks(html).find((n) =>
      /change to the Columbus campus with a minimum/i.test(n.text),
    )?.text ?? "";
  if (
    !/earned after high school graduation/i.test(text) ||
    !/excludes credits earned from testing/i.test(text)
  )
    throw new Error("Campus credit basis changed");
  return {
    hours: Number(value(text, /minimum of (\d+) earned hours/)),
    gpa: value(text, /at least a ([0-4]\.\d+) cumulative Ohio State GPA/),
    fingerprint: fingerprint(text),
  };
}
export function extractTransfer(html) {
  const rows = blocks(html);
  const sections = ["Domestic", "International"].map((type) => {
    const i = rows.findIndex(
      (n) => n.tag === "h3" && n.text === "Transfer Students - " + type,
    );
    if (i < 0) throw new Error("Fisher transfer section missing: " + type);
    const end = rows.findIndex((n, j) => j > i && n.tag === "h3");
    const body = rows
      .slice(i + 1, end < 0 ? undefined : end)
      .map((n) => n.text)
      .join(" ");
    if (
      !/posted for Math 1131 or Math 1151 \(or equivalent\) with a grade of C or better/i.test(
        body,
      ) ||
      !/posted for English 1110 with a grade of C or better/i.test(body) ||
      !/must submit transfer credit materials online/i.test(body)
    )
      throw new Error("Fisher transfer prerequisites changed");
    const hours = Number(
      value(
        body,
        /Completion of (\d+) semester hours of collegiate level coursework earned post-high school graduation/,
      ),
    );
    const gpa = value(body, /minimum cumulative GPA of a ([0-4]\.\d+)/);
    return { hours, gpa, body };
  });
  const [domestic, international] = sections;
  if (
    domestic.hours !== international.hours ||
    domestic.gpa !== international.gpa
  )
    throw new Error("Domestic and international transfer criteria differ");
  return {
    hours: domestic.hours,
    gpa: domestic.gpa,
    internationalMaxExclusive: Number(
      value(
        international.body,
        /international transfer students must have LESS THAN (\d+) semester hours/,
      ),
    ),
    fingerprint: fingerprint(domestic.body + international.body),
  };
}
export function verifySnapshot(previous, next) {
  if (previous.criteria) {
    const names = (s) => s.criteria.groups.flatMap((g) => g.names);
    const current = new Set(names(next));
    for (const name of names(previous))
      if (!current.has(name)) throw new Error("Missing major: " + name);
  }
  for (const key of ["colleges", "current", "transfer"]) {
    const names = (s) =>
      s[key].map((row) => (typeof row === "string" ? row : row.name));
    const unique = new Set(names(next));
    if (unique.size !== next[key].length || !unique.size)
      throw new Error("Empty or duplicate entries: " + key);
    for (const name of names(previous))
      if (!unique.has(name))
        throw new Error("Missing " + key + " entry: " + name);
  }
  if (
    !next.fisher ||
    next.fisher.hours < next.fisher.graded ||
    next.fisher.graded < 1 ||
    Number(next.fisher.gpa) > 4
  )
    throw new Error("Invalid Fisher criteria");
}
async function download(url) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("text/html")
  )
    throw new Error("Unexpected response for " + url + ": " + response.status);
  const html = await response.text();
  if (html.length > 2_000_000)
    throw new Error("Unexpected source size for " + url);
  return html;
}
async function sync() {
  const write = process.argv.includes("--write");
  const [oaa, current, transfer, fisher, external, campus, criteria] =
    await Promise.all(Object.values(urls).map(download));
  const snapshot = {
    urls,
    colleges: range(
      blocks(oaa),
      "Colleges",
      (r) => r.tag === "h2" && r.text === "A-Z List",
    )
      .filter((r) => r.tag === "h2")
      .map((r) => r.text),
    current: extractSchools(current, "College/School"),
    transfer: extractSchools(transfer, "Criteria by college and school"),
    fisher: extractFisher(fisher),
    external: extractTransfer(external),
    campus: extractCampus(campus),
    criteria: extractCriteria(criteria),
  };
  const previous = await readFile(target, "utf8")
    .then(JSON.parse)
    .catch((e) => {
      if (e.code !== "ENOENT") throw e;
      return { colleges: [], current: [], transfer: [] };
    });
  if (
    snapshot.colleges.length < 15 ||
    snapshot.current.length < 14 ||
    snapshot.transfer.length < 16 ||
    snapshot.criteria.groups.flatMap((g) => g.names).length < 120
  )
    throw new Error("Incomplete university directories");
  verifySnapshot(previous, snapshot);
  console.log(
    snapshot.colleges.length,
    "colleges,",
    snapshot.current.length,
    "current-student sections,",
    snapshot.transfer.length,
    "transfer sections,",
    new Set(snapshot.criteria.groups.flatMap((g) => g.names)).size,
    "major or track labels,",
    snapshot.fisher.course,
  );
  const changed = Object.keys(snapshot).filter(
    (key) => JSON.stringify(previous[key]) !== JSON.stringify(snapshot[key]),
  );
  if (!changed.length) return;
  if (!write)
    throw new Error("Review changed OSU sources: " + changed.join(", "));
  const temp = new URL(target.href + "." + process.pid + ".tmp");
  await writeFile(temp, JSON.stringify(snapshot, null, 2) + "\n", {
    flag: "wx",
  });
  await rename(temp, target);
  console.log("Updated", changed.join(", "));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await sync();
