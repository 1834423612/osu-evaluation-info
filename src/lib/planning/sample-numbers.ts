import type { Pool } from "pg";
import {
  refCodeParts,
  type RefSample,
  type SampleCourseRef,
  type SampleNumber,
} from "./reference-model.ts";
import { hasQuarters, oldSubjectNumber } from "./public-samples.ts";

type SourceRow = {
  wording: string;
  courses: SampleCourseRef[];
  calendar: string | null;
};
type GuideRow = {
  printed: string;
  semester: string;
  page: number;
  conditional: boolean;
};

// A qualified or multi-row guide block is not an equivalence. Match only
// explicit quarter subjects and full numbers, including slash alternatives.
// Never borrow a subject from another line or append a decimal suffix.
function quarterNumbers(wording: string) {
  // Normalize the explicitly printed department abbreviations in the
  // Professional Golf Management and Zoology conversion packets.
  const normalized = wording
    .toUpperCase()
    .replace(
      /\b(?:H&CS|ACCT & MIS|BUS(?:-FIN| MHR| MGT| M&L)|AGR COMM|EDU PAES|AED ECON)\b/g,
      (subject) => subject.replace(/[ &-]/g, ""),
    )
    .replace(/\bSTATISTICS\b/g, "STAT");
  const pattern =
    /(?<![\w&])([a-z][a-z&]{1,11})\s+(\d{3}(?:\.\d{1,2})?[HT]?(?:\s*\/\s*\d{3}(?:\.\d{1,2})?[HT]?)*)(?!\w|\.\w)/gi;
  return [...normalized.matchAll(pattern)].flatMap(([, subject, numbers]) =>
    numbers.split(/\s*\/\s*/).map((n) => subject + " " + n),
  );
}

async function guideEntries(db: Pool, codes: string[]) {
  const guide = new Map<string, GuideRow[]>();
  if (!codes.length) return guide;
  const { rows } = await db.query<GuideRow>(
    `
    SELECT DISTINCT upper(quarter_reference->>'subject') || ' ' || upper(quarter_reference->>'number') AS printed,
      semester_code AS semester, pdf_page AS page,
      (relationship <> 'listed' OR coalesce(condition_note,'') <> '') AS conditional
    FROM osu_planning_reference_20261212.conversion_reference
    WHERE upper(quarter_reference->>'subject') || ' ' || upper(quarter_reference->>'number') = ANY($1::text[])
    ORDER BY printed,semester,page`,
    [codes],
  );
  for (const row of rows) {
    if (!refCodeParts(row.semester)) continue;
    const list = guide.get(row.printed) ?? [];
    list.push(row);
    guide.set(row.printed, list);
  }
  return guide;
}

// Only the existence of this exact code is checked across OSU. This does
// not promise an offering, credits, or eligibility for a particular student.
async function activeNumbers(db: Pool, codes: Set<string>) {
  if (!codes.size) return new Set<string>();
  try {
    const { rows } = await db.query<{ code: string }>(
      `
      WITH latest AS (
        SELECT v.run_id,r.terms,r.expected_sections=r.fetched_hits AND r.fetched_hits>0 AS complete
        FROM osu_catalog.snapshot_versions v JOIN osu_catalog.sync_runs r ON v.run_id=r.id
        WHERE r.status='complete' AND r.completed_at IS NOT NULL AND v.published_at IS NOT NULL
        ORDER BY v.published_at DESC,v.run_id DESC LIMIT 1
      )
      SELECT s.subject||' '||s.catalog_number AS code
      FROM latest v JOIN osu_catalog.course_snapshots s
        ON v.complete AND s.last_seen_run=v.run_id AND v.terms ? s.term_code
      JOIN jsonb_to_recordset($1::jsonb) w(subject text,number text)
        ON s.subject=w.subject AND s.catalog_number=w.number
      WHERE s.data->>'effectiveStatus'='A' AND s.term_code ~ '^1[0-9]{2}[248]$'
      GROUP BY s.subject,s.catalog_number HAVING count(DISTINCT s.course_id)=1
    `,
      [JSON.stringify([...codes].map(refCodeParts))],
    );
    return new Set(rows.map((r) => r.code));
  } catch (error) {
    // The standalone historical reference has no live catalog schema.
    if (["42P01", "3F000"].includes((error as { code?: string }).code ?? ""))
      return new Set<string>();
    throw error;
  }
}

export async function sampleNumbers<T extends SourceRow>(
  db: Pool,
  sample: RefSample,
  rows: T[],
) {
  const sources = new Map<T, string[]>();
  const quarters = new Set<string>();
  for (const row of rows) {
    const codes = row.courses
      .filter(
        (c) =>
          c.relation === "example_placement" && oldSubjectNumber(c.printed),
      )
      .map((c) => c.printed);
    if (
      row.calendar === "quarter" ||
      row.calendar === "mixed_printed" ||
      hasQuarters(sample)
    ) {
      for (const code of quarterNumbers(row.wording)) {
        quarters.add(code);
        codes.push(code);
      }
    }
    if (codes.length) sources.set(row, [...new Set(codes)]);
  }
  const guide = await guideEntries(db, [...quarters]);
  const targets = new Set<string>();
  const notes = new Map<T, SampleNumber[]>();
  for (const [row, codes] of sources) {
    const numbers: SampleNumber[] = [];
    for (const printed of codes) {
      const entries =
        guide.get(printed) ??
        (oldSubjectNumber(printed)
          ? [{ semester: printed, page: null, conditional: false }]
          : []);
      if (!entries.length) continue;
      const matches = entries.map(({ semester, page, conditional }) => {
        targets.add(oldSubjectNumber(semester) ?? semester);
        return { semester, page, conditional, catalog: null };
      });
      numbers.push({ printed, matches });
    }
    if (numbers.length) notes.set(row, numbers);
  }
  const active = await activeNumbers(db, targets);
  for (const numbers of notes.values())
    for (const { matches } of numbers)
      for (const match of matches) {
        const code = oldSubjectNumber(match.semester) ?? match.semester;
        if (active.has(code)) match.catalog = code;
      }
  return notes;
}
