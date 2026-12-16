export const areaTitles = [
  ["S1", /^GE Launch Seminar/i],
  ["S2", /^GE Reflection/i],
  ["F1", /^Writing (?:and|&) Information Literacy$/i],
  // OSU's published category name abbreviates Analysis as "Anyl".
  // https://asccas.osu.edu/sites/default/files/2025-10/Active%20GE%20Courses%20by%20Category%20AU25.pdf#page=146
  [
    "F2",
    /^(?:Mathematical (?:and|&) Quantitative Reasoning(?:\/Data Analysis| or Data Analysis| \(or Data Analysis\))?|Math & Quant Reason \(or Data Anyl\))$/i,
  ],
  ["F3", /^Literary, Visual,? (?:and|&) Performing Arts$/i],
  ["F4", /^Historical (?:and|&) Cultural Studies$/i],
  ["F5", /^Natural Sciences?$/i],
  ["F6", /^Social (?:and|&) Behavioral Sciences?$/i],
  ["F7", /^Race, Ethnicity,? (?:and|&) Gender Diversity$/i],
  ["T1", /^Citizenship for a Diverse/i],
  ["T2", /^Lived Environments/i],
  ["T3", /^Health and Well[- ]?being/i],
  ["T4", /^Sustainability/i],
  ["T5", /^Migration, Mobility/i],
  ["T6", /^Number, Nature/i],
  ["T7", /^Origins and Evolution/i],
  ["T8", /^Traditions, Cultures/i],
] as const;

// Use only an explicit positive attribute in the public audit. An unknown
// suffix or an intersection with another condition remains advisor review.
export function foundationTag(wording: string) {
  const [heading, ...selectors] = wording.trim().split("\n");
  if (
    !/^(?:Take|Complete|Earn|At least)\b/i.test(heading) ||
    /\b(?:not|except|unless|excluding|at most)\b/i.test(heading)
  )
    return;
  const lines = selectors
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^Course that match one of these patterns: .+ \(Taken before .+\) \(hidden from the student unless taken\)$/i.test(
          t,
        ),
    );
  if (lines.length !== 1) return;
  const name =
    /^Course with an attribute General Education - New - GEN Foundation: (.+)$/i.exec(
      lines[0],
    )?.[1];
  if (!name) return;
  return areaTitles.find(
    ([tag, re]) => tag.startsWith("F") && re.test(name),
  )?.[0];
}
