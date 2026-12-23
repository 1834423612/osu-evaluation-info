import { setTimeout as delay } from "node:timers/promises";
import { parseDocument, DomUtils } from "htmlparser2";
import { newYorkDate } from "../../src/lib/calendar/dates.ts";
import { buildSSLEWindows } from "../../src/lib/calendar/ssle-lifecycle.ts";
import { fetchSsleDates } from "./ssle-source.mjs";

const sourceUrl = "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp";
const surveyDateRanges = {
  Spring: ["01-01", "05-31"],
  Summer: ["05-01", "08-31"],
  Autumn: ["08-01", "12-31"],
};
export const noPublishedSsleRoster = Object.freeze({
  changed: false,
  skipped: true,
  reason: "roster-not-published",
  sourceUrl,
});
export const pendingSsleCalendar = Object.freeze({
  ...noPublishedSsleRoster,
  reason: "roster-awaiting-calendar",
});
export function skippedSsleRoster(value) {
  return value === noPublishedSsleRoster || value === pendingSsleCalendar;
}
const headers = [
  "Date SSLEs Activated",
  "Last Name",
  "First Name",
  "Course",
  "Class Number",
  "Comments",
  "Accurate as of",
];
const emptyRow = [
  "NA",
  "no participants",
  "",
  "no participating classes",
  "none",
  "",
  "NA",
];
const elements = (tag, node) =>
  DomUtils.getElementsByTagName(tag, node.children);
const text = (node) => DomUtils.innerText(node).replace(/\s+/g, " ").trim();
const same = (a, b) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

function readSelect(form, name, html) {
  const matches = elements("select", form).filter(
    (node) => node.attribs.name?.toLowerCase() === name.toLowerCase(),
  );
  if (matches.length !== 1)
    throw Error("Missing or repeated SSLE selector: " + name);
  const options = elements("option", matches[0]);
  const selected = options.filter((node) =>
    Object.hasOwn(node.attribs, "selected"),
  );
  if (selected.length !== 1) throw Error("Unverified selected " + name);
  const values = [];
  for (const option of options) {
    const value = option.attribs.value;
    if (value === "") continue;
    if (
      !value ||
      !/^[A-Z0-9]+$/.test(value) ||
      value !== text(option) ||
      values.includes(value)
    )
      throw Error("Unexpected SSLE " + name + " option: " + value);
    values.push(value);
  }
  if (!values.length) {
    const select = matches[0];
    if (
      options.length === 1 &&
      text(selected[0]) === "Choose a " + name + "...." &&
      (name !== "Dept" || Object.hasOwn(select.attribs, "disabled")) &&
      html
        .slice(select.startIndex, select.endIndex + 1)
        .toLowerCase()
        .endsWith("</select>")
    )
      return null;
    throw Error("Empty SSLE selector: " + name);
  }
  return { values: values.sort(), selected: selected[0].attribs.value };
}

function readForm(html, { discovery = false } = {}) {
  const doc = parseDocument(html, {
    withEndIndices: true,
    withStartIndices: true,
  });
  const forms = elements("form", doc).filter(
    (node) =>
      node.attribs.method?.toLowerCase() === "post" &&
      URL.parse(node.attribs.action, sourceUrl)?.href === sourceUrl,
  );
  if (
    forms.length !== 1 ||
    !html
      .slice(forms[0].startIndex, forms[0].endIndex + 1)
      .trimEnd()
      .toLowerCase()
      .endsWith("</form>")
  )
    throw Error("Missing or incomplete Registrar SSLE form");
  const form = forms[0];
  const campus = readSelect(form, "Campus", html),
    dept = readSelect(form, "Dept", html);
  if (!campus || !dept) {
    // Between terms the Registrar leaves both placeholders and disables submission.
    // This is never valid for a partition once collection has started.
    const submit = elements("input", form).filter(
      (node) => node.attribs.id === "ViewSEIs",
    );
    if (
      discovery &&
      !campus &&
      !dept &&
      elements("select", form).length === 2 &&
      !elements("table", form).length &&
      submit.length === 1 &&
      submit[0].attribs.type === "submit" &&
      Object.hasOwn(submit[0].attribs, "disabled")
    )
      return null;
    throw Error("Unexpected empty SSLE roster selectors");
  }
  if (!campus.values.includes("COL") || campus.values.length < 2)
    throw Error("Incomplete campus options");
  return {
    form,
    campuses: campus.values,
    departments: dept.values,
    selectedCampus: campus.selected,
    selectedDept: dept.selected,
  };
}

function isoDate(value) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(20\d{2})$/.exec(value);
  if (match) {
    const date = new Date(
      Date.UTC(Number(match[3]), Number(match[1]) - 1, Number(match[2])),
    );
    if (
      date.getUTCMonth() + 1 === Number(match[1]) &&
      date.getUTCDate() === Number(match[2])
    )
      return date.toISOString().slice(0, 10);
  }
  throw Error("Invalid SSLE roster date: " + value);
}

function parseRows(html, inventory, partition) {
  const { form, campuses, departments, selectedCampus, selectedDept } =
    readForm(html);
  if (
    !same(campuses, inventory.campuses) ||
    !same(departments, inventory.departments)
  )
    throw Error("Registrar SSLE form inventory changed during collection");
  const { campus, department } = partition;
  if (selectedCampus !== campus || selectedDept !== (department ?? ""))
    throw Error("Registrar returned a different SSLE partition");
  const tables = elements("table", form);
  if (
    tables.length !== 1 ||
    !html
      .slice(tables[0].startIndex, tables[0].endIndex + 1)
      .trimEnd()
      .toLowerCase()
      .endsWith("</table>")
  )
    throw Error("Incomplete SSLE result table");
  const table = tables[0];
  if (!same(elements("th", table).map(text), headers))
    throw Error("Unrecognized SSLE result columns");
  const resultRows = elements("tr", table).filter(
    (row) => !elements("th", row).length,
  );
  // Some published partitions (e.g. COL/BIOTECH) return the full table header
  // and footer with no rows; others publish the explicit "no participants" row.
  const rows = [];
  for (const row of resultRows) {
    const cells = elements("td", row).map(text);
    if (same(cells, emptyRow) && resultRows.length === 1) return [];
    const [
      activation,
      lastName,
      firstName,
      course,
      classNumber,
      comments,
      updated,
    ] = cells;
    const courseParts = /^([A-Z][A-Z0-9 ]*)\s+(\d[\dA-Z.]*)\s+([A-Z]+)$/.exec(
      course ?? "",
    );
    if (
      cells.length !== headers.length ||
      (!lastName && !firstName) ||
      !courseParts ||
      !/^\d{4,5}$/.test(classNumber)
    )
      throw Error(
        "Invalid SSLE roster row for class " +
          (classNumber ?? "(missing)") +
          ", course " +
          (course ?? "(missing)"),
      );
    rows.push({
      campus,
      department,
      subject: courseParts[1].trim(),
      catalogNumber: courseParts[2],
      component: courseParts[3],
      classNumber,
      firstName,
      lastName,
      activationDate: isoDate(activation),
      comments,
      accurateAsOf: isoDate(updated),
    });
  }
  return rows;
}

async function requestPage(fetchImpl, partition, parse) {
  const params = partition
    ? new URLSearchParams({ Campus: partition.campus })
    : null;
  if (partition?.department) params.set("Dept", partition.department);
  const label = partition
    ? [partition.campus, partition.department].filter(Boolean).join("/")
    : "form";
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetchImpl(sourceUrl, {
        method: params ? "POST" : "GET",
        body: params,
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      const result = parse(await response.text());
      // Retry an empty discovery form too, in case the nightly update is in flight.
      if (result !== null || attempt === 3) return result;
    } catch (error) {
      if (attempt === 3)
        throw Error("Registrar SSLE roster " + label + ": " + error.message, {
          cause: error,
        });
    }
    await delay(attempt * 250);
  }
}

// The Registrar can switch “This Term” to spring before linking spring dates.
// Never infer a term for publication from the month or a partial calendar.
function aheadOfCalendar(rows, days, today) {
  const springYear = Number(rows[0].activationDate.slice(0, 4));
  const autumn = "Autumn " + (springYear - 1);
  const boundaries = days.filter(
    (day) => day.ssle && day.ssle.action !== "reports",
  );
  const windows = buildSSLEWindows(days);
  const vintage = rows[0].accurateAsOf;
  return (
    windows.length * 2 === boundaries.length &&
    windows.some((w) => w.term === autumn) &&
    windows.every((w) => w.closes.date < vintage) &&
    vintage <= today &&
    rows.every(
      ({ activationDate }) =>
        activationDate > today &&
        activationDate >= springYear + "-01-01" &&
        activationDate <= springYear + "-05-31",
    )
  );
}

function identifyTerm(rows, calendarDays) {
  const activations = new Set(rows.map((row) => row.activationDate));
  const matched = new Set(
    calendarDays
      .filter(
        (day) => day.ssle?.action === "opens" && activations.has(day.date),
      )
      .map((day) => day.ssle.term),
  );
  if (matched.size !== 1)
    throw Error(
      "SSLE roster activation dates did not match one published survey term: " +
        [...matched].join(", "),
    );
  const [term] = matched;
  const match = /^(Spring|Summer|Autumn) (20\d{2})$/.exec(term);
  if (!match) throw Error("Unexpected SSLE term: " + term);
  // The form says “This Term” without printing a term code. Exact published opening dates
  // identify the term. Also reject other semesters' dates among variable course activations.
  const [start, end] = surveyDateRanges[match[1]];
  const published = new Set(
    calendarDays
      .filter((day) => day.ssle?.term === term)
      .map((day) => day.date),
  );
  for (const date of activations) {
    if (
      !published.has(date) &&
      (date < match[2] + "-" + start || date > match[2] + "-" + end)
    )
      throw Error("SSLE roster activation outside " + term + ": " + date);
  }
  return term;
}

export async function fetchSsleRoster({
  fetchImpl = fetch,
  calendarDays,
  now = new Date(),
} = {}) {
  const inventory = await requestPage(fetchImpl, null, (html) =>
    readForm(html, { discovery: true }),
  );
  if (inventory === null) {
    const days = calendarDays ?? (await fetchSsleDates({ fetchImpl }));
    const windows = buildSSLEWindows(days);
    const boundaries = days.filter(
      (day) => day.ssle && day.ssle.action !== "reports",
    );
    if (!windows.length || windows.length * 2 !== boundaries.length)
      throw Error("Incomplete SSLE calendar for an empty roster");
    const today = newYorkDate(now);
    // The hub can still link to last year's dates or only the next semester.
    // Use the planner's semester boundaries in Eastern time, independent of the runner.
    const [year, month] = today.split("-").map(Number);
    const season = month <= 4 ? "Spring" : month <= 8 ? "Summer" : "Autumn";
    const expected = season + " " + year;
    const [start, end] = surveyDateRanges[season];
    const current = windows.filter((window) => window.term === expected);
    if (
      !current.length ||
      current.some(
        ({ opens, closes }) =>
          opens.date < year + "-" + start || closes.date > year + "-" + end,
      )
    )
      throw Error("SSLE calendar lacks valid survey dates for " + expected);
    // Keep the entire term under observation, including any gaps between sessions.
    for (const { term, opens } of windows)
      if (
        opens.date <= today &&
        windows.some((w) => w.term === term && today <= w.closes.date)
      )
        throw Error("Empty SSLE roster during the survey period for " + term);
    return noPublishedSsleRoster;
  }
  if (inventory.selectedCampus || inventory.selectedDept)
    throw Error("SSLE discovery form unexpectedly has a selection");
  const { campuses, departments } = inventory;
  const partitions = campuses.flatMap((campus) =>
    campus === "COL"
      ? departments.map((department) => ({ campus, department }))
      : [{ campus, department: null }],
  );
  const results = new Array(partitions.length);
  let cursor = 0;
  const failures = [];
  async function worker() {
    while (cursor < partitions.length) {
      const index = cursor++,
        partition = partitions[index];
      try {
        results[index] = await requestPage(fetchImpl, partition, (html) =>
          parseRows(html, inventory, partition),
        );
      } catch (error) {
        failures.push(error);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(4, partitions.length) }, worker),
  );
  if (failures.length)
    throw new AggregateError(
      failures,
      "Failed " +
        failures.length +
        " of " +
        partitions.length +
        " SSLE roster partitions after retries:\n" +
        failures
          .map((error) => error.message)
          .sort()
          .join("\n"),
    );
  const rows = results.flat();
  const vintages = new Set(rows.map((row) => row.accurateAsOf));
  if (vintages.size !== 1)
    throw Error(
      "Expected one nonempty SSLE roster vintage across all partitions: " +
        [...vintages].join(", "),
    );
  const days = calendarDays ?? (await fetchSsleDates({ fetchImpl }));
  if (aheadOfCalendar(rows, days, newYorkDate(now))) return pendingSsleCalendar;
  const term = identifyTerm(rows, days);
  return {
    term,
    sourceUrl,
    accurateAsOf: [...vintages][0],
    campuses,
    departments,
    partitions: partitions.map((partition, index) => ({
      ...partition,
      rowCount: results[index].length,
    })),
    rows,
  };
}
