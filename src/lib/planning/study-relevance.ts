import type { RefProgram, RefTree } from "./reference-model.ts";
import type { DegreeGoal } from "./degree-policy.ts";

// Topic matches are deliberately shallow and explainable. Both sides use
// published titles. No audit, popularity, grades or individual history is
// inferred. A match is useful only after a course has qualified for a pool.
type Topic = readonly [program: RegExp, course: RegExp, en: string, zh: string];
const topics: readonly Topic[] = [
  [
    /\b(comput\w*|software|information systems?|informatics|data|statistics|analytics)\b/i,
    /\b(comput\w*|digital|artificial intelligence|privacy|cyber\w*|data|algorithm\w*|technology|information systems?|automation|internet|software|networks?)\b/i,
    "Technology and data",
    "技术与数据",
  ],
  [
    /\b(engineering|eng|manufacturing|physics|technology|architecture|design)\b/i,
    /\b(engineer\w*|materials?|innovat\w*|construction|energy|transportation|manufactur\w*|design|technology|infrastructur\w*|cities|urban)\b/i,
    "Design and engineering",
    "设计与工程",
  ],
  [
    /\b(account\w*|business|financ\w*|econom\w*|market\w*|management|logistics|industry|operations|commerce|information systems?|entrepreneur\w*)\b/i,
    /\b(business|econom\w*|entrepreneur\w*|money|market\w*|consumer\w*|trade|financ\w*|organizations?|management|leadership|workplace|invest\w*|decision making)\b/i,
    "Business and economics",
    "商业与经济",
  ],
  [
    /\b(mathematic\w*|statistics|actuar\w*|data|econometrics)\b/i,
    /\b(mathematic\w*|logic|probability|statistic\w*|risk|reasoning|data|quantitative|decision\w*)\b/i,
    "Quantitative reasoning",
    "定量推理",
  ],
  [
    /\b(health\w*|medic\w*|nurs\w*|neuro\w*|nutrition|rehab\w*|pharma\w*|dent\w*|sport\w*|exercise|psych\w*|biomed\w*)\b/i,
    /\b(health\w*|medic\w*|wellness|nutrition|brain|injury|illness|disab\w*|disease\w*|patients?|sport\w*|mental|aging|exercise|public health)\b/i,
    "Health and wellbeing",
    "健康与福祉",
  ],
  [
    /\b(bio\w*|life science\w*|animal\w*|microb\w*|zoology|chem\w*|genetics|ecolog\w*|agricultur\w*|neuro\w*)\b/i,
    /\b(bio\w*|animals?|food|evolution\w*|ecolog\w*|genetic\w*|life sciences?|chem\w*|disease\w*|agricultur\w*|plants?|microb\w*)\b/i,
    "Living systems",
    "生命科学",
  ],
  [
    /\b(environment\w*|earth|geogra\w*|geolog\w*|sustain\w*|forestry|natural resources?|ecolog\w*|agricultur\w*|planning)\b/i,
    /\b(environment\w*|climate|sustain\w*|earth|energy|land|water|conservation|nature|ecosystems?|ecolog\w*|food|agricultur\w*)\b/i,
    "Environment and sustainability",
    "环境与可持续发展",
  ],
  [
    /\b(politic\w*|international|global|history|public|justice|law|legal|geogra\w*|crimin\w*|government|policy)\b/i,
    /\b(law|legal|politic\w*|polic\w*|international|war|history|global\w*|conflicts?|democra\w*|government|justice|rights|citizenship|ethics)\b/i,
    "Institutions and public life",
    "制度与公共生活",
  ],
  [
    /\b(educat\w*|family|child\w*|development|dvlpmt|teach\w*|social|sociolog\w*|psych\w*|crimin\w*|communication|anthrop\w*|humanities)\b/i,
    /\b(education|family|families|children|childhood|youth|learning|behav\w*|social|communit\w*|societ\w*|psych\w*|diversity|inequality|poverty|communication|relationships?)\b/i,
    "People and communities",
    "人与社会",
  ],
  [
    /\b(arts?|artistic|music\w*|danc\w*|design|film|theat\w*|liter\w*|english|linguis\w*|journal\w*|communication|language\w*|humanities|creative|cultur\w*)\b/i,
    /\b(arts?|artistic|music\w*|liter\w*|writing|theat\w*|cinema|language\w*|film\w*|media|story\w*|poe\w*|translation|danc\w*|fiction|creative|design)\b/i,
    "Arts and expression",
    "艺术与表达",
  ],
];

export function studyRelevance(program: RefProgram, goal?: DegreeGoal) {
  const interests = new Set(
    goal?.interests?.map((s) => s.trim().toUpperCase().replace(/\s+/g, " ")),
  );
  const groups = goal ? topics.filter(([p]) => p.test(program.title)) : [];
  const interest = (code: string) =>
    interests.has(code) || interests.has(code.split(" ")[0]);
  const topic = (title: string) =>
    groups.find(([, pattern]) => pattern.test(title));
  // Explicit choices carry more weight than incidental title matches.
  // Neither can outweigh a named difficulty or grant missing permission.
  return {
    interest,
    topic,
    score: (code: string, title: string) =>
      (interest(code) ? 10 : 0) + (topic(title) ? 4 : 0),
  };
}

/** A wildcard elective pool can contain a thousand choices. Dependencies
 * of those *potential* electives are not a student's curriculum. Rank
 * courses in that pool using reachable core subjects and published titles.
 * A required node or a narrow menu elsewhere keeps its normal priority. */
export function electiveSignals(
  tree: RefTree,
  affinity: ReturnType<typeof studyRelevance>,
) {
  const pool = new Set<string>(),
    narrow = new Set<string>();
  const fields = new Map<string, number>();
  for (const n of tree.nodes) {
    if (
      n.options.length >= 12 &&
      (/elective/i.test(n.title) ||
        new Set(n.options.map((v) => v.split(" ")[0])).size >= 4)
    ) {
      n.options.forEach((c) => pool.add(c));
    } else if (!n.check) {
      n.options.forEach((c) => narrow.add(c));
      for (const s of new Set(n.options.map((v) => v.split(" ")[0])))
        fields.set(s, (fields.get(s) ?? 0) + 1);
    }
  }
  for (const code of narrow) pool.delete(code);
  const cost = (
    code: string,
    title: string,
    hours: number,
    prefer: boolean,
  ) => {
    if (!pool.has(code)) return 0;
    const relevant = (fields.get(code.split(" ")[0]) ?? 0) >= 2;
    const topic = !!affinity.topic(title);
    const explicit = affinity.interest(code);
    // An approved high-credit intensive should not win an open choice
    // solely because it reaches a minimum with fewer seats.
    const burden =
      !explicit && !relevant && !topic ? Math.max(0, hours - 4) * 14 : 0;
    return (
      burden -
      (prefer
        ? Number(relevant) * 4 + Number(topic) * 5 + Number(explicit) * 7
        : 0)
    );
  };
  return { pool, cost };
}
