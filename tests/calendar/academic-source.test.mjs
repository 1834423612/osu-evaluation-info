import test from "node:test";
import assert from "node:assert/strict";
import {
  academicEvents,
  academicForCalendar,
  normalizeAcademicEntries,
  officialCalendars,
  isNoClassDate,
} from "../../src/lib/calendar/academic.ts";
const short = { mode: "concise", locale: "en" };
const zh = { mode: "concise", locale: "zh" };
const registrar = (ID, date, Title, end = "0001-01-01", Type = []) => ({
  ID,
  DateTime: date + "T00:00:00Z",
  EndDateTime: end + "T00:00:00Z",
  Title,
  Type,
});
const record = (date, title, text, secondaryText, condensedText = null) => ({
  date,
  title,
  text,
  secondaryText,
  condensedText,
  category: ["Academic Calendar"],
});
const from = "2027-03-15";
test("repeated Registrar IDs follow the dates displayed by the Registrar, with stable identity across modes", () => {
  const title =
    "Spring Break; no classes, offices open | Spring semester, 7-week session 2";
  const entry = registrar(36, from, title, "2027-03-17");
  const next = registrar(36, "2027-03-16", title, "2027-03-17");
  const days = normalizeAcademicEntries(
    [next, entry],
    [record("2027-03-16", title, "Spring Break", "No Classes, Offices Open")],
  );
  assert.equal(days.length, 1);
  assert.equal(days[0].end, "2027-03-16");
  assert.equal(days[0].content?.text, "Spring Break");
  assert.deepEqual(
    normalizeAcademicEntries(
      [entry, next],
      [record("2027-03-16", title, "Spring Break", "No Classes, Offices Open")],
    ),
    days,
  );
  const [original] = academicEvents(days);
  const [concise] = academicEvents(days, false, zh);
  assert.equal(original.title, title);
  assert.equal(concise.title, "春假");
  assert.equal(concise.id, original.id);
  assert.equal(concise.start, from);
  assert.equal(concise.end, "2027-03-17");
  assert.equal(concise.end, original.end);
  assert.equal(concise.noClasses, true);
  assert.match(concise.description, /停课/);
  assert.match(concise.description, /办公.*开放|办公室.*开放/);
  assert.match(concise.description, /春季.*7 周/);
  assert.ok(concise.description.includes(title));
});
test("supplemental matches require a unique Registrar ID and consistent text for the whole event", () => {
  const t = "One-off event | Lima campus",
    d2 = "2027-03-16";
  const one = registrar(1, from, t),
    two = registrar(2, from, t),
    more = registrar(1, d2, t);
  const show = record(from, t, "Short official label", "Lima campus only");
  assert.equal(
    normalizeAcademicEntries([one], [show])[0].content?.text,
    "Short official label",
  );
  assert.equal(
    normalizeAcademicEntries(
      [one],
      [record(from, "One-off event | Newark campus", "No", "Wrong campus")],
    )[0].content,
    undefined,
  );
  assert.ok(
    normalizeAcademicEntries([one, two], [show]).every(
      (x) => x.content === undefined,
    ),
  );
  assert.equal(
    normalizeAcademicEntries(
      [one],
      [show, { ...show, text: "Conflicting label" }],
    )[0].content,
    undefined,
  );
  assert.equal(
    normalizeAcademicEntries(
      [one, more],
      [show, { ...show, date: d2, secondaryText: "Another condition" }],
    )[0].content,
    undefined,
  );
});
test("known legacy titles get localized labels and scope, while unrecognized qualifications survive both modes", () => {
  const title =
    "Last day to register for audit (all students) or pass/non-pass (undergraduate students only) options for a course | 7-week session 1";
  const newTitle =
    "New fieldwork deadline (Lima campus only) | Field Placement Cohort B";
  const [day] = normalizeAcademicEntries([registrar(1, from, title)]);
  const [unknown] = normalizeAcademicEntries(
    [registrar(2, from, newTitle)],
    [
      record(
        from,
        newTitle,
        "Fieldwork deadline",
        "Submit to the Lima coordinator",
      ),
    ],
  );
  const [audit, event] = academicEvents([day, unknown], true, zh);
  assert.match(audit.title, /旁听/);
  assert.match(audit.description, /本科生/);
  assert.match(audit.description, /所有学生/);
  assert.match(audit.description, /7 周/);
  assert.ok(audit.description.includes(title));
  assert.equal(event.title, "Fieldwork deadline");
  assert.ok(event.description.includes("Submit to the Lima coordinator"));
  assert.ok(event.description.includes(newTitle));
  assert.equal(
    academicEvents([unknown], true, { ...zh, mode: "original" })[0].title,
    newTitle,
  );
});
test("reading days reach the terms overlay and an office-only closure never cancels classes", () => {
  const title = "Reading Day | Autumn semester, 7-week session 2";
  const days = normalizeAcademicEntries([
    registrar(5, from, title),
    registrar(6, from, "Academic Winter Recess; offices closed"),
  ]);
  const old = [
    { ...days[0], kind: "deadline" },
    { ...days[1], noClasses: true },
  ];
  assert.equal(isNoClassDate(from, old), false);
  const official = officialCalendars(old, "zh", zh);
  assert.equal(official[0].events[0]?.title, "复习日");
  assert.equal(official[1].events[0].noClasses, false);
  const overlay = academicForCalendar(
    { includeAcademic: true, range: { start: from, end: from } },
    [],
    old,
    short,
  );
  assert.equal(overlay[0]?.title, "Reading Day");
  assert.equal(academicEvents(old, true)[0].title, title);
});

test("new scope from a verified Content row remains visible for known labels and never changes original mode", () => {
  const title = "Reading Day";
  const days = normalizeAcademicEntries(
    [registrar(11, from, title)],
    [record(from, title, "Reading Day", "Lima campus only")],
  );
  const [event] = academicEvents(days, true, zh);
  assert.equal(event.officialScope, "OSU 校历补充：Lima campus only");
  assert.ok(event.description.includes("Lima campus only"));
  assert.equal(academicEvents(days, true)[0].officialScope, undefined);
});
test("legacy field conditions survive localized concise payment and grading deadlines", () => {
  const title =
    "Last day to petition to use Grade Forgiveness Rule - for a summer class forgiving a previously completed OSU class (5 p.m.) | Summer Full Term";
  const days = normalizeAcademicEntries([registrar(12, from, title)]);
  const [event] = academicEvents(days, true, zh);
  assert.match(event.title, /成绩/);
  assert.match(event.officialScope, /夏季.*OSU.*下午 5 点/);
  assert.ok(event.description.includes(title));
});

test("discontinuous occurrences cannot silently create an extra no-class day", () => {
  const title = "Spring Break; no classes, offices open";
  assert.throws(
    () =>
      normalizeAcademicEntries([
        registrar(1, from, title),
        registrar(1, "2027-03-17", title),
      ]),
    /discontinuous/i,
  );
});

test("a supplemental outage cannot preserve stale labels after canonical identities become ambiguous", () => {
  const title = "One-off event | Lima campus";
  const ambiguous = new Set();
  normalizeAcademicEntries(
    [registrar(1, from, title), registrar(2, from, title)],
    [],
    ambiguous,
  );
  assert.deepEqual([...ambiguous].sort(), ["1", "2"]);
});
test("the fee assessment verb and total amount are independent official facts", () => {
  const days = normalizeAcademicEntries([
    registrar(1, from, "Late payment fee increases - $300"),
    registrar(2, from, "Late payment fee assessed - $200 total"),
  ]);
  const events = academicEvents(days, true, short);
  assert.match(events[0].title, /increases/i);
  assert.equal(events[0].officialScope, "$300");
  assert.match(events[1].title, /assessed/i);
  assert.equal(events[1].officialScope, "$200 total");
});
test("supplemental scope uses whole tokens and identifies the source of differing session numbers", () => {
  const title = "Reading Day | 7-week session 10";
  const [day] = normalizeAcademicEntries(
    [registrar(1, from, title)],
    [record(from, title, "Reading Day", "7-week session 1")],
  );
  const [en] = academicEvents([day], true, short);
  assert.match(
    en.officialScope,
    /7-week session 10.*OSU Content.*7-week session 1$/,
  );
  assert.ok(en.description.includes(title));
  const [cn] = academicEvents([day], true, zh);
  assert.match(cn.description, /OSU.*补充.*7-week session 1/);
  assert.ok(cn.description.includes(title));
  const same = {
    ...day,
    content: { text: "Reading Day", secondaryText: "7 WEEK SESSION 10." },
  };
  const [event] = academicEvents([same], true, short);
  assert.equal(event.officialScope, "7-week session 10");
  assert.doesNotMatch(event.description, /7 WEEK SESSION 10\.|OSU Content/);
});

test("named and explicitly categorized holidays are visible without assuming classes are canceled", () => {
  const days = normalizeAcademicEntries([
    registrar(1, from, "Thanksgiving Day | Autumn semester"),
    registrar(2, from, "Founders Day", "0001-01-01", [
      "Academic Calendar",
      "Holidays & Office Closures",
    ]),
    registrar(3, from, "Request a Thanksgiving Day payment extension"),
  ]);
  assert.deepEqual(
    days.map((day) => day.kind),
    ["holiday", "holiday", "deadline"],
  );
  const legacy = days.map((day) => ({ ...day, kind: "deadline" }));
  const holidays = officialCalendars(legacy)[1].events;
  assert.deepEqual(
    holidays.map((event) => event.id),
    ["official-1", "official-2"],
  );
  assert.ok(holidays.every((event) => event.noClasses === false));
  assert.equal(isNoClassDate(from, days), false);
});
