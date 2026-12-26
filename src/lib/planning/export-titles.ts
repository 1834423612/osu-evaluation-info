import { refCodeParts, type Campus } from "./reference-model.ts";

type Course = {
  code: string;
  campus: Campus | null;
  title: string | null;
  titleTerm?: string;
  status?: string;
  observedTerm?: string | null;
};

export function displayTitle(course: Course, locale: "zh" | "en") {
  if (!course.title)
    return locale === "zh" ? "暂缺课程名称" : "Title unavailable";
  const term = course.titleTerm;
  const season =
    term && (term[3] === "2" ? "SP" : term[3] === "4" ? "SU" : "AU");
  return term
    ? course.title + "  ·  " + season + term.slice(1, 3)
    : course.title;
}

// Fetch whole public title lists. The browser does the join so the selection,
// grades, course numbers, and document text never travel with the requests.
export async function fillExportTitles(
  terms: { term: string; courses: Course[] }[],
  signal: AbortSignal,
  transport: typeof fetch = fetch,
  board: { term: string; courses: Course[] }[] = [],
) {
  signal.throwIfAborted();
  // The detailed preview presents all saved attempts as "existing".
  // Check the actual row locally before borrowing an earlier title.
  const planned = new Set(
    board.flatMap(({ term, courses }) =>
      courses
        .filter((c) => c.status === "planned" && c.campus)
        .map((c) => [term, c.campus, c.code].join("|")),
    ),
  );
  const groups = new Map<
    string,
    { term: string; campus: string; courses: Course[] }
  >();
  for (const row of terms)
    for (const c of row.courses) {
      if (c.title?.trim() || !c.campus || !refCodeParts(c.code)) continue;
      const term = c.observedTerm ?? row.term;
      const key = c.campus + "|" + term;
      const group = groups.get(key) ?? { term, campus: c.campus, courses: [] };
      group.courses.push(c);
      groups.set(key, group);
    }
  if (!groups.size) return;
  const tasks = [...groups.values()].slice(0, 16);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(5500)]);
  async function load() {
    while (tasks.length && !deadline.aborted) {
      const { term, campus, courses } = tasks.shift()!;
      try {
        const response = await transport(
          "/api/planning/export-titles?" +
            new URLSearchParams({ campus, term }),
          {
            signal: deadline,
            credentials: "omit",
            referrerPolicy: "no-referrer",
            mode: "same-origin",
            redirect: "error",
          },
        );
        if (!response.ok || response.redirected) continue;
        const data = await response.json();
        if (
          data?.campus !== campus ||
          data.term !== term ||
          !Array.isArray(data.titles) ||
          data.titles.length > 15000 ||
          typeof data.observedTerm !== "string" ||
          !/^1\d{2}[248]$/.test(data.observedTerm) ||
          data.observedTerm > term ||
          data.observedTerm[3] !== term[3]
        )
          continue;
        const titles = new Map<string, string | null>();
        for (const pair of data.titles) {
          if (!Array.isArray(pair) || pair.length !== 2) continue;
          const [code, title] = pair;
          if (
            typeof code !== "string" ||
            typeof title !== "string" ||
            title.length > 400 ||
            !title.trim()
          )
            continue;
          titles.set(code, titles.has(code) ? null : title.trim());
        }
        deadline.throwIfAborted();
        for (const c of courses) {
          const title = titles.get(c.code);
          if (!title) continue;
          if (data.observedTerm !== term) {
            // A future planned row may cite a previous season for the name
            // only. Never change credits or an existing historical attempt.
            if (
              c.status !== "planned" &&
              c.status !== "suggested" &&
              !(
                c.status === "existing" &&
                planned.has([term, campus, c.code].join("|"))
              )
            )
              continue;
            c.titleTerm = data.observedTerm;
          }
          c.title = title;
        }
      } catch {
        // One missing catalog must not prevent exporting other semesters.
      }
    }
  }
  await Promise.all([load(), load()]);
  signal.throwIfAborted();
}
