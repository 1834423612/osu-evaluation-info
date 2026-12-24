import { Parser } from "htmlparser2";
import { cleanSyllabusHtml } from "./content.ts";
import { extractSyllabusSchedule } from "./insights.ts";
import type { SyllabusDocument } from "./types.ts";

const keys = [
  "termId",
  "termCode",
  "entityId",
  "subject",
  "catalogNumber",
  "classNumber",
] as const;
type Version = { code: string; snapshotId: string; contentHash: string };
type Identity = Version & Record<(typeof keys)[number], string>;
type Feature = {
  componentId: string;
  line: number;
  name: string;
  value: string | number | boolean | Record<string, number>;
};
type Workload = {
  status: "current" | "historical" | "unmatched";
  features: Feature[];
  issues: string[];
};
export const workloadVersion = "archived-1";

function lines(html: string) {
  let text = "";
  const parser = new Parser({
    ontext(part) {
      text += part;
    },
    onopentag(tag) {
      if (tag === "br") text += "\n";
    },
    onclosetag(tag) {
      if (/^(?:p|div|li|h[1-6]|tr)$/.test(tag)) text += "\n";
      else if (/^(?:td|th)$/.test(tag)) text += " ";
    },
  });
  parser.end(html);
  return text.split("\n").map((line) => line.replace(/\s+/g, " ").trim());
}

/** Version selection is a trusted archive lookup. Never infer an identity from instructor text. */
export function extractWorkload(
  row: Version & { data: SyllabusDocument },
  target: Identity,
): Workload {
  const { entry, components, snapshotId } = row.data;
  const unmatched: Workload = {
    status: "unmatched",
    features: [],
    issues: ["section-identity"],
  };
  if (
    !row.code ||
    !row.snapshotId ||
    row.code !== entry.code ||
    row.snapshotId !== snapshotId ||
    !/^[a-f0-9]{64}$/.test(row.contentHash) ||
    row.code !== target.code ||
    snapshotId !== target.snapshotId ||
    row.contentHash !== target.contentHash ||
    keys.some((key) => !entry[key] || !target[key]) ||
    row.data.translation
  )
    return unmatched;
  if (
    keys.some(
      (key) =>
        key !== "termId" && key !== "termCode" && entry[key] !== target[key],
    )
  )
    return unmatched;
  if (target.termId !== entry.termId || target.termCode !== entry.termCode)
    return { status: "historical", features: [], issues: ["term-mismatch"] };
  const features: Feature[] = [];
  const issues = new Set<string>();
  const midterms = new Set<string>();
  let base = 0,
    extra = 0;
  for (const component of components) {
    const html = cleanSyllabusHtml(component.html);
    const componentId = component.id;
    if (!componentId) continue;
    const schedule = extractSyllabusSchedule({
      title: "Schedule",
      html,
      text: "",
    });
    for (const [ordinal, item] of schedule.items.entries()) {
      if (item.weekStart !== null)
        features.push({
          componentId,
          line: ordinal,
          name: "scheduledWeek",
          value: item.weekStart,
        });
    }
    for (const [line, text] of lines(html).entries()) {
      const add = (name: string, value: Feature["value"]) =>
        features.push({ componentId, line, name, value });
      const ambiguous =
        /\b(?:may|unless|except|might|if|tentative|tba|proposed|instead)\b/i.test(
          text,
        );
      if (/\bfinal exam(?:ination)?\b|^no final[.!]?$/i.test(text)) {
        if (/^no final(?: exam(?:ination)?)?[.!]?$/i.test(text))
          add("finalExam", false);
        else if (
          !ambiguous &&
          /^(?:required )?final exam(?:ination)?(?:\s*(?::|-)?\s*\d+(?:\.\d+)?%)?[.!]?$/i.test(
            text,
          )
        )
          add("finalExam", true);
        else issues.add("finalExam");
      }
      if (ambiguous) continue;
      const midterm = text.match(/^midterm(?: exam)?\s*(\d+)\b(?!%)/i);
      if (midterm) {
        midterms.add(midterm[1]);
        add("midtermNumber", Number(midterm[1]));
      }
      const weight = text.match(
        /^(?:midterm(?: exam)?(?: \d+)?|final (?:exam|project)|assignments|extra credit|quizzes|project|papers?)\s*[:-]?\s*(\d+(?:\.\d+)?)\s*%$/i,
      );
      if (weight) {
        const value = Number(weight[1]);
        if (/^extra/i.test(text)) extra += value;
        else base += value;
        add("assessmentWeight", value);
      }
      const choice = text.match(
        /^complete (\d{1,3}) of (\d{1,3}) assignments[.]?$/i,
      );
      if (choice && Number(choice[1]) <= Number(choice[2]))
        add("assignments", {
          assigned: Number(choice[2]),
          counted: Number(choice[1]),
        });
      const assignments = text.match(
        /^(\d{1,3}) assignments?(, drop (?:the )?lowest)?[.]?$/i,
      );
      if (assignments && Number(assignments[1]) > 0) {
        const assigned = Number(assignments[1]);
        add("assignments", {
          assigned,
          counted: assigned - Number(Boolean(assignments[2])),
        });
      }
      const presentation = text.match(
        /^(optional|required) (presentation|group project|reading|attendance)[.]?$/i,
      );
      if (presentation)
        add(presentation[2].toLowerCase(), presentation[1].toLowerCase());
      if (/^attendance (?:is )?required[.]?$/i.test(text))
        add("attendance", "required");
      if (/^(?:remote|in-person) exam[.]?$/i.test(text))
        add("examLocation", text.split(" ")[0].toLowerCase());
      const book = text.match(
        /^required textbook\s*[:-]?\s*\$(\d+(?:\.\d{1,2})?)[.]?$/i,
      );
      if (book) add("bookPriceUSD", Number(book[1]));
      const hours = text.match(/^(\d+(?:\.\d+)?) hours? per week[.]?$/i);
      if (hours && Number(hours[1]) <= 168)
        add("weeklyHours", Number(hours[1]));
      const pages = text.match(
        /^(reading|writing)[: ]+(\d+)(?:[-–](\d+))? pages[.]?$/i,
      );
      if (pages && Number(pages[2]) <= Number(pages[3] ?? pages[2]))
        add(pages[1].toLowerCase() + "Pages", {
          min: Number(pages[2]),
          max: Number(pages[3] ?? pages[2]),
        });
    }
  }
  function aggregate(source: string, name: string, value: Feature["value"]) {
    const first = features.find((f) => f.name === source);
    if (first) features.push({ ...first, name, value });
  }
  if (midterms.size) aggregate("midtermNumber", "midterms", midterms.size);
  if (base || extra) {
    aggregate("assessmentWeight", "assessmentWeights", { base, extra });
    if (Math.abs(base - 100) > 0.5) issues.add("assessment-weights");
  }
  for (const name of ["examLocation", "attendance", "finalExam"]) {
    if (
      new Set(features.filter((f) => f.name === name).map((f) => f.value))
        .size > 1
    )
      issues.add(name === "examLocation" ? "exam-location" : name);
  }
  return { status: "current", features, issues: [...issues] };
}

type Preferences = {
  noFinal?: number;
  noRequiredAttendance?: number;
  noRequiredPresentation?: number;
};
export function compareWorkload(workload: Workload, preferences: Preferences) {
  const value = (name: string) => {
    if (workload.status !== "current" || workload.issues.includes(name))
      return null;
    const facts = new Set(
      workload.features
        .filter((item) => item.name === name)
        .map((item) => item.value),
    );
    if (facts.size !== 1) return null;
    const [fact] = facts;
    return fact === true || fact === "required"
      ? 1
      : fact === false || fact === "optional"
        ? 0
        : null;
  };
  const penalties = {
    noFinal: value("finalExam"),
    noRequiredAttendance: value("attendance"),
    noRequiredPresentation: value("presentation"),
  };
  let known = 0,
    total = 0,
    cost = 0;
  for (const [key, weight] of Object.entries(preferences)) {
    if (
      !Object.hasOwn(penalties, key) ||
      !Number.isFinite(weight) ||
      weight < 0
    )
      throw Error("Invalid workload weight");
    const penalty = penalties[key as keyof Preferences];
    total += weight;
    if (penalty !== null) {
      known += weight;
      cost += weight * penalty;
    }
  }
  if (!Number.isFinite(total)) throw Error("Invalid workload total");
  if (!total) return null;
  return {
    confirmedNoFinal: penalties.noFinal === 0,
    cost: (cost + 0.5 * (total - known)) / total,
    coverage: known / total,
    interval: [cost / total, (cost + total - known) / total],
  };
}
