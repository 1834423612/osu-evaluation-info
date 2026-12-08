import { DomUtils, parseDocument } from "htmlparser2";
import { setTimeout as delay } from "node:timers/promises";

const hub = new URL(
  "https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/",
);
const seasonalPath = /^ssle-dates-(autumn|spring|summer)\/?$/;
const months =
  "January February March April May June July August September October November December".split(
    " ",
  );
const weekdays =
  "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");

function officialPage(href) {
  const url = URL.parse(href, hub);
  if (
    !url ||
    url.origin !== hub.origin ||
    url.username ||
    url.password ||
    url.search ||
    !url.pathname.startsWith(hub.pathname)
  )
    return null;
  const match = seasonalPath.exec(url.pathname.slice(hub.pathname.length));
  return match
    ? {
        season: match[1],
        url: new URL("ssle-dates-" + match[1] + "/", hub).href,
      }
    : null;
}

function content(node) {
  return DomUtils.innerText(node).replace(/\s+/g, " ").trim();
}

export function discoverSsleTermPages(html) {
  const urls = new Set();
  for (const link of DomUtils.getElementsByTagName(
    "a",
    parseDocument(html).children,
  )) {
    const page = link.attribs.href && officialPage(link.attribs.href);
    if (page) urls.add(page.url);
  }
  if (!urls.size)
    throw Error("No seasonal SSLE dates links on the Registrar hub");
  return [...urls];
}

function publishedDate(raw, season, year) {
  const value = raw.replace(
    /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\s+/i,
    "",
  );
  const numeric = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(value);
  const named = /^([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i.exec(value);
  let month = 0;
  if (numeric) month = Number(numeric[1]);
  if (named)
    month =
      months.findIndex((name) =>
        [name.toLowerCase(), name.slice(0, 3).toLowerCase()].includes(
          named[1].toLowerCase(),
        ),
      ) + 1;
  const parts = numeric || named;
  if (!parts || month < 1 || month > 12)
    throw Error("Invalid SSLE date: " + raw);
  const day = Number(parts[2]);
  // Autumn activities published for January or February follow the autumn term year.
  const calendarYear = year + Number(season === "autumn" && month <= 2);
  const date = new Date(Date.UTC(calendarYear, month - 1, day));
  if (
    (parts[3] && Number(parts[3]) !== calendarYear) ||
    date.getUTCMonth() !== month - 1 ||
    (raw !== value &&
      !raw.toLowerCase().startsWith(weekdays[date.getUTCDay()].toLowerCase()))
  ) {
    throw Error("Invalid SSLE date for the published term: " + raw);
  }
  return date.toISOString().slice(0, 10);
}

function clock(value) {
  const match =
    /^(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?(?:\s+(EST|EDT|ET|Eastern(?: Standard| Daylight)? Time))?$/i.exec(
      value.trim(),
    );
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12)
    throw Error("Invalid SSLE time: " + value);
  const hours =
    (Number(match[1]) % 12) + (match[3].toLowerCase() === "p" ? 12 : 0);
  const timeZoneLabel = match[4] ?? null;
  return {
    time: String(hours).padStart(2, "0") + ":" + (match[2] ?? "00"),
    timeZoneLabel,
  };
}

const unknownClock = { time: null, timeZoneLabel: null };
function reportAnnouncement(note, season, year) {
  const prefix =
    /^(?:(?:The Survey of Student Learning Experience \(SSLE\)|SSLE)\s+)?(?:(Autumn|Spring|Summer)\s+(\d{4})\s+)?Reports?\b\s*:?\s*/i.exec(
      note,
    );
  if (
    !prefix ||
    (prefix[1] &&
      (prefix[1].toLowerCase() !== season || Number(prefix[2]) !== year))
  )
    throw Error("Inconsistent SSLE reports announcement: " + note);
  const statement = note.slice(prefix[0].length).replace(/\.$/, "").trim();
  const value = statement.replace(
    /^(?:will be|are)\s+available\s+(?:on\s+)?/i,
    "",
  );
  if (
    /^(?:(?:a |the )?date\s+)?(?:(?:is |will be )?TBD|TBA|to be (?:announced|determined)|will be announced)$/i.test(
      value,
    )
  )
    return null;
  if (value === statement)
    throw Error("Invalid SSLE reports announcement: " + note);
  const [date, time, ...extra] = value.split(/\s+at\s+/i);
  if (extra.length) throw Error("Ambiguous SSLE reports time: " + value);
  return {
    date: publishedDate(date, season, year),
    ...(time ? clock(time) : unknownClock),
  };
}

function parseNotes(paragraphs, season, year) {
  const clocks = {};
  let report;
  for (const paragraph of paragraphs) {
    const note = content(paragraph).replaceAll("*", "").trim();
    if (/\breports?\b/i.test(note)) {
      if (report !== undefined)
        throw Error("Duplicate SSLE reports announcement");
      report = reportAnnouncement(note, season, year);
    } else if (/\bSSLE (?:opens|closes) at\b/i.test(note)) {
      for (const sentence of note
        .split(/(?=\bSSLE (?:opens|closes) at\b)/i)
        .filter(Boolean)) {
        const parts = /^SSLE (opens|closes) at (.+?)\.?$/i.exec(
          sentence.trim(),
        );
        if (!parts || clocks[parts[1].toLowerCase()])
          throw Error("Invalid SSLE timing note: " + sentence);
        clocks[parts[1].toLowerCase()] = clock(parts[2]);
      }
    }
  }
  return { clocks, report };
}

function slug(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// Remove the Registrar's teaching-date annotation while preserving named session qualifiers.
function sessionName(value) {
  return value
    .replace(/\s*\((?:[A-Za-z]{3,9}\.?\s+\d|\d{1,2}\/\d)[^()]*\)\s*$/, "")
    .trim();
}

export function parseSsleTermPage(html, sourceUrl) {
  const page = officialPage(sourceUrl);
  if (!page) throw Error("Invalid Registrar SSLE source URL");
  const isBlock = (node) => /^(h[1-6]|p|div|li|table)$/.test(node.name);
  const blocks = DomUtils.findAll(isBlock, parseDocument(html).children);
  const headings = blocks.filter(
    (node) =>
      /^h[1-6]$/.test(node.name) && /\bSSLE dates\s*:/i.test(content(node)),
  );
  const match =
    headings.length === 1 &&
    /^Important SSLE dates\s*:\s*(Autumn|Spring|Summer)(?:\s+Semester)?\s+(20\d{2})$/i.exec(
      content(headings[0]),
    );
  if (!match || match[1].toLowerCase() !== page.season)
    throw Error("Missing or inconsistent SSLE term heading");
  const year = Number(match[2]);
  const term =
    page.season[0].toUpperCase() + page.season.slice(1) + " " + match[2];
  const afterHeading = blocks.slice(blocks.indexOf(headings[0]) + 1);
  const end = afterHeading.findIndex(
    (node) => /^h[1-6]$/.test(node.name) && node.name <= headings[0].name,
  );
  const section = end < 0 ? afterHeading : afterHeading.slice(0, end);
  const tables = section.filter((node) => node.name === "table");
  if (tables.length !== 1)
    throw Error("Expected one SSLE session table for " + term);
  const { clocks, report } = parseNotes(
    section.filter(
      (node) =>
        node.name !== "table" && !DomUtils.findOne(isBlock, node.children),
    ),
    page.season,
    year,
  );

  function event(session, action, date, { time, timeZoneLabel }) {
    const label =
      action === "reports" ? "SSLE reports available" : "SSLE " + action;
    return {
      id: ["ssle", slug(term), slug(session) || "term", action].join("-"),
      date,
      end: date,
      title: [label, session, term].filter(Boolean).join(" | "),
      categories: ["SSLE"],
      kind: "deadline",
      noClasses: false,
      ssle: { term, session, action, time, timeZoneLabel, sourceUrl: page.url },
    };
  }

  const rows = DomUtils.getElementsByTagName("tr", tables[0].children).map(
    (row) =>
      DomUtils.getChildren(row)
        .filter((node) => node.name === "th" || node.name === "td")
        .map(content),
  );
  const columns = rows.shift()?.map((label) => label.toLowerCase()) ?? [];
  const sessionCol = columns.findIndex((label) =>
    /^(term and session|term\s*\/\s*session)$/.test(label),
  );
  const opensCol = columns.indexOf("survey opens");
  const closesCol = columns.indexOf("survey closes");
  if (columns.length !== 3 || [sessionCol, opensCol, closesCol].includes(-1))
    throw Error("Invalid SSLE table columns for " + term);

  const sessions = new Set();
  const events = [];
  for (const cells of rows) {
    if (cells.length !== columns.length)
      throw Error("Incomplete SSLE session row for " + term);
    const session = sessionName(cells[sessionCol]);
    const key = slug(session);
    if (!key || sessions.has(key))
      throw Error("Missing or duplicate SSLE session: " + session);
    sessions.add(key);
    const opens = publishedDate(cells[opensCol], page.season, year);
    const closes = publishedDate(cells[closesCol], page.season, year);
    if (closes < opens || (report && report.date < closes))
      throw Error("Out-of-order SSLE dates for " + session);
    events.push(
      event(session, "opens", opens, clocks.opens ?? unknownClock),
      event(session, "closes", closes, clocks.closes ?? unknownClock),
    );
  }
  if (
    !sessions.has("full-term") &&
    !sessions.has("full-" + page.season + "-term")
  )
    throw Error("Missing SSLE Full Term row for " + term);
  if (report) events.push(event("", "reports", report.date, report));
  return events;
}

async function readPage(url, parse, fetchImpl) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetchImpl(url, {
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      return parse(await response.text(), url);
    } catch (error) {
      if (attempt === 2)
        throw Error(
          "Could not load SSLE dates from " + url + ": " + error.message,
          { cause: error },
        );
      await delay(250);
    }
  }
}

export async function fetchSsleDates({ fetchImpl = fetch } = {}) {
  const urls = await readPage(hub.href, discoverSsleTermPages, fetchImpl);
  const terms = await Promise.all(
    urls.map((url) => readPage(url, parseSsleTermPage, fetchImpl)),
  );
  return terms.flat();
}
