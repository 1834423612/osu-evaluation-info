import type { Pathway } from "./pathway-schedule.ts";
import {
  bestObservation as best,
  courseEvidenceFor,
} from "./pathway-bundles.ts";
import type {
  SubstitutionBatch,
  SubstitutionResult,
} from "./substitution-types.ts";
import type {
  Observation,
  SubstitutionData,
  SubstitutionQuery,
} from "./substitution-schema.ts";

type Program = Pick<
  Pathway,
  "treeId" | "code" | "sources" | "variants" | "base" | "options"
>;
const source = {
  survey: {
    title: "University Exploration · transfer surveys",
    url: "https://exploration.osu.edu/new-to-exploration/new-transfer-students/",
  },
  degree: {
    title: "Ohio State · Degree components",
    url: "https://www.ugeducation.osu.edu/academics/degree-components",
  },
  ge: {
    title: "Ohio State · General Education",
    url: "https://www.ugeducation.osu.edu/academics/general-education-ge",
  },
  labs: {
    title: "Arts and Sciences · GE courses (AU26)",
    url: "https://artsandsciences.osu.edu/sites/default/files/2026-08/BS_(new)_GE_AU26.pdf#page=5",
  },
  business: {
    title: "Fisher · BSBA calculus requirement",
    url: "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes",
  },
  math: {
    title: "Ohio State · Calculus sequences",
    url: "https://math.osu.edu/undergrad/new-students/calculus-sequences",
  },
  catalog: {
    title: "Ohio State · Course catalog",
    url: "https://courses.osu.edu/",
  },
};
const geName: Record<string, [string, string]> = {
  CIV: ["Civics", "公民教育"],
  F1: ["Writing and Information Literacy", "写作与信息素养"],
  F2: ["Mathematical and Quantitative Reasoning", "数学与定量推理"],
  F3: ["Literary, Visual and Performing Arts", "文学、视觉与表演艺术"],
  F4: ["Historical and Cultural Studies", "历史与文化研究"],
  F5: ["Natural Sciences", "自然科学"],
  F6: ["Social and Behavioral Sciences", "社会与行为科学"],
  F7: ["Race, Ethnicity and Gender Diversity", "种族、族裔与性别多样性"],
};

function indexCourses(data: SubstitutionData, campus: string, term: string) {
  const byCode: Record<string, Observation> = {},
    byTag: Record<string, string[]> = {},
    byEquivalent: Record<string, string[]> = {};
  for (const [code, rows] of Object.entries(data.catalog)) {
    const o = best(rows, term, campus);
    byCode[code] = o;
    for (const tag of o.tags) (byTag[tag] ??= []).push(code);
    if (o.eq) (byEquivalent[o.eq] ??= []).push(code);
  }
  return { byCode, byTag, byEquivalent };
}
function sameOffering(a: Observation, b: Observation) {
  return a.campus === b.campus && a.observed === b.observed;
}

export function optionsForVariant(
  release: string,
  program: Program,
  data: SubstitutionData,
  query: SubstitutionQuery,
  metrics: Record<
    string,
    Pick<Pathway["catalog"][string], "metrics" | "peer">
  > = {},
): SubstitutionBatch | null {
  const { major, variant, campus, entry } = query;
  const rules = data.programs[major];
  if (program.code !== major || rules?.tree !== program.treeId)
    throw Error("Mismatched substitution source");
  const v = program.variants.find((x) => x.id === variant);
  if (!v) return null;
  const scheduled = { ...program.base, ...v.changes };
  const entries = Object.entries(scheduled).filter(
    ([c]) => !c.startsWith("@") && (!query.course || query.course === c),
  );
  if (!entries.length) return null;
  const indexes = new Map<string, ReturnType<typeof indexCourses>>();
  const results: SubstitutionBatch["results"] = {};
  const degreeSource = {
    title: "Ohio State · Degree Planner",
    url:
      program.sources.find((s) => s.includes("degreeplanner.osu.edu")) ??
      program.sources[0],
  };
  for (const [course, originalTerm] of entries) {
    const term =
      query.term ?? String(Number(originalTerm) + (entry - 2026) * 10);
    // Only three observed terms exist. All other terms use a same-season
    // reference if possible, never an assertion of a future section.
    const key = ["1264", "1268", "1272"].includes(term) ? term : term.slice(-1);
    let index = indexes.get(key);
    if (!index) {
      index = indexCourses(data, campus, term);
      indexes.set(key, index);
    }
    const { byCode, byTag, byEquivalent } = index;
    const origin = byCode[course];
    const original =
      data.catalog[course] &&
      best(
        data.catalog[course],
        v.transfer?.target === course ? v.transfer.referenceTerm : originalTerm,
        "COL",
      );
    const degree: Program["variants"][number]["degree"] = v.degree.filter((d) =>
      d.codes.includes(course),
    );
    const surveySlots = degree.find((d) => d.key === "survey")?.codes;
    const isSurvey = !!surveySlots;
    const pairedSurvey =
      surveySlots?.length === 2 &&
      data.surveyPairs.some((pair) =>
        pair.every((c) => surveySlots.includes(c)),
      );
    const tags = degree
      .map((d) => d.tag)
      .filter((tag) => /^(CIV|F[1-7]|T[1-8])$/.test(tag));
    const title = v.requirements[course];
    const groups = rules.groups.filter(
      (g) => g.title === title && g.codes.includes(course),
    );
    const tag = tags.find((t) => t !== "CIV") ?? tags[0];
    const ge = !title && !isSurvey && !!tag;
    const row: SubstitutionResult = {
      release,
      major,
      variant,
      course,
      campus,
      term,
      category: isSurvey
        ? "survey"
        : ge
          ? "ge"
          : title
            ? "requirement"
            : "none",
      label: isSurvey
        ? "University Survey"
        : ge
          ? tags.map((t) => geName[t]?.[0] ?? "GE Theme " + t).join(" + ")
          : (title ?? course),
      labelZh: isSurvey
        ? "新生导论"
        : ge
          ? tags.map((t) => geName[t]?.[1] ?? "通识主题 " + t).join(" + ")
          : title
            ? "专业要求"
            : "课程",
      requiredCredits: pairedSurvey ? 1 : (original?.credits ?? 0),
      allowAny: isSurvey,
      options: [],
      catalog: {},
      sources: isSurvey
        ? [degreeSource, source.survey, source.degree]
        : ge
          ? [source.ge, source.labs]
          : [degreeSource],
    };
    results[course] = row;
    if (!origin || !original || v.transfer?.target === course) continue;
    const taken = (code: string) => Object.hasOwn(scheduled, code);
    const seen = new Set<string>();
    const hours = (codes: string[]) =>
      codes.reduce((sum, c) => sum + byCode[c].credits, 0);
    const offer = (
      codes: string[],
      official: boolean,
      reason: string,
      reasonZh: string,
      minimumGrade?: string,
    ) => {
      const id = codes.join("|");
      const retained = pairedSurvey && codes.length === 2;
      if (retained && codes.every((c) => surveySlots.includes(c))) return false;
      if (
        seen.has(id) ||
        codes.some(
          (c) =>
            !byCode[c] || (taken(c) && !(retained && surveySlots.includes(c))),
        ) ||
        new Set(codes).size !== codes.length
      )
        return false;
      const observations = codes.map((c) => byCode[c]);
      if (
        codes.length > 1 &&
        observations.some((o) => !sameOffering(o, observations[0]))
      )
        return false;
      const equivalent = observations.flatMap((o) => (o.eq ? [o.eq] : []));
      if (equivalent.length !== new Set(equivalent).size) return false;
      const observed = observations.every(
        (o) => !!o.classes && o.observed === term && o.campus === campus,
      );
      seen.add(id);
      row.options.push({
        codes,
        credits: hours(codes),
        status: official ? "official" : "planning",
        reason,
        reasonZh,
        observed,
        referenceTerms: observations.map((o) => o.observed),
        referenceCampuses: observations.map((o) => o.campus),
        ...(minimumGrade && { minimumGrade }),
      });
      for (const code of codes)
        row.catalog[code] = courseEvidenceFor(byCode[code], metrics[code]);
      return true;
    };
    // Personal combinations are resolved on demand, separate from the
    // published list. Keep the actual requirement behind each credit pool.
    if (!isSurvey && row.requiredCredits >= 2) {
      const pools = groups.filter((g) => g.cumulative);
      const lab =
        tag === "F5" ||
        pools.some((g) => data.pairs.F5?.some(([, c]) => g.codes.includes(c)));
      row.bundle = {
        kind: lab ? "lab" : ge && tag.startsWith("T") ? "theme" : "other",
        pools: pools.map(({ codes, grade }) => ({
          codes,
          ...(grade && { grade }),
        })),
      };
    }
    if (isSurvey) {
      for (const code of data.surveys) {
        const direct = groups.some((g) => g.official && g.codes.includes(code));
        const transfer = code === "EXP 1100.02";
        offer(
          [code],
          direct,
          direct
            ? "Listed college Survey choice. Check section eligibility."
            : transfer
              ? "Exploration transfer survey. Check transfer status and permission."
              : "Cross-college Survey for planning. Confirm college and section eligibility.",
          direct
            ? "本学院导论选项，需核对班次资格。"
            : transfer
              ? "探索学院转学生导论，须核实转学生资格及许可。"
              : "跨学院导论可用于规划，需核对学院及班次资格。",
        );
      }
      for (const pair of data.surveyPairs)
        offer(
          pair,
          false,
          "CFAES college and major survey components. Confirm eligibility.",
          "农业学院与专业导论各半学分，需核实资格。",
        );
    } else {
      for (const g of groups) {
        const business =
          g.title === "MATH 1131 or 1151 Calculus" && g.grade === "C";
        if (business) row.sources.push(source.business, source.math);
        const choices = g.codes.filter((c) => !taken(c));
        for (const code of choices) {
          if (g.cumulative && byCode[code].credits < row.requiredCredits)
            continue;
          const official =
            g.official && tags.every((t) => byCode[code].tags.includes(t));
          offer(
            [code],
            official,
            business
              ? "Fisher accepts business calculus (1131) or calculus I (1151), C or better. No duplicate credit."
              : official
                ? "Listed alternative for this degree requirement. Check prerequisites."
                : "Same BDP group. Recheck credits, other requirements and prerequisites.",
            business
              ? "Fisher 接受商科微积分 1131 或微积分 I 1151，最低成绩 C，不可重复计分。"
              : official
                ? "该专业要求明确列出的备选课，需核实先修。"
                : "同一学位规划分组，需核实总学分、其他要求及先修。",
            g.grade,
          );
        }
        if (!g.cumulative) continue;
        // A lab is not free-standing credit, even if the sample assigned a
        // different course to F5 and this pool appears only as a major elective.
        if (
          tag === "F5" ||
          data.pairs.F5?.some(([, lab]) => choices.includes(lab))
        ) {
          for (const pair of data.pairs.F5 ?? []) {
            if (
              pair.every((c) => choices.includes(c)) &&
              hours(pair) === row.requiredCredits
            )
              offer(
                pair,
                false,
                "Designated lecture and lab in the BDP pool. Check degree and section restrictions.",
                "学分池中指定的讲课和实验组合，需核实专业及班次限制。",
                g.grade,
              );
          }
          continue;
        }
        // Generate examples only in a cumulative BDP pool. A course-count
        // requirement never turns into an arbitrary sum of credit hours.
        const smaller = choices.filter(
          (c) => byCode[c].credits < row.requiredCredits && byCode[c].classes,
        );
        for (const n of [2, 3]) {
          let count = 0;
          function visit(prefix: string[], start: number) {
            for (let i = start; i < smaller.length && count < 12; i++) {
              const codes = [...prefix, smaller[i]],
                sum = hours(codes);
              if (sum > row.requiredCredits + 1) continue;
              if (codes.length < n) {
                if (sum < row.requiredCredits) visit(codes, i + 1);
                continue;
              }
              if (
                sum >= row.requiredCredits &&
                offer(
                  codes,
                  false,
                  "Same BDP credit pool. Verify total load, prerequisites and eligibility.",
                  "同一专业学分池的组合示例，须核实总学分、先修及资格。",
                  g.grade,
                )
              )
                count++;
            }
          }
          visit([], 0);
        }
      }
      if (ge) {
        const approved = data.geCourses[tag] ?? {};
        const theme = tag.startsWith("T");
        const companion = degree
          .find((d) => d.tag === tag)
          ?.codes.find((c) => c !== course);
        const split = theme && !companion && row.requiredCredits === 4;
        const choices = (byTag[tag] ?? []).filter(
          (c) => !taken(c) && tags.every((t) => byCode[c].tags.includes(t)),
        );
        for (const c of choices) {
          const o = byCode[c];
          if (
            o.credits < row.requiredCredits ||
            (theme && o.credits !== row.requiredCredits)
          )
            continue;
          if (
            theme &&
            companion &&
            (c.split(" ")[0] === companion.split(" ")[0] ||
              o.department === byCode[companion]?.department)
          )
            continue;
          const listed = tags.every((t) => !!data.geCourses[t]?.[c]);
          const explicit =
            listed &&
            (!theme ||
              approved[c] === (companion ? "two_courses" : "one_course")) &&
            (tag !== "F5" || approved[c] === "standalone_list");
          if ((theme || tag === "F5") && !explicit) continue;
          offer(
            [c],
            explicit && !companion,
            explicit
              ? "Listed for this GE area. Check degree restrictions and double counting."
              : "Matching catalog GE attributes. Verify approval for your degree.",
            explicit
              ? "该通识类别的列名课程，需核实专业限制与重复计入规则。"
              : "课表通识标记一致，需核实本专业是否认可。",
          );
        }
        if (!companion && tags.length === 1) {
          for (const pair of data.pairs[tag] ?? []) {
            if (
              hours(pair) !== row.requiredCredits ||
              !pair.every((c) => byCode[c].classes)
            )
              continue;
            const lab = tag === "F5";
            offer(
              pair,
              true,
              lab
                ? "Designated natural science lecture and lab. Check linked sections."
                : "Approved GE pair. Both courses must be taken together.",
              lab
                ? "自然科学指定讲课与实验组合，需核实关联班次。"
                : "指定通识组合，两门必须同学期修读。",
            );
          }
        }
        if (split && tags.length === 1) {
          const three = choices.filter(
            (c) =>
              approved[c] === "two_courses" &&
              byCode[c].credits === 3 &&
              byCode[c].classes,
          );
          if (row.bundle) row.bundle.themeChoices = three;
          const used = new Set<string>();
          for (const a of three) {
            if (used.has(a)) continue;
            const b = three.find(
              (c) =>
                !used.has(c) &&
                c.split(" ")[0] !== a.split(" ")[0] &&
                byCode[c].department !== byCode[a].department &&
                sameOffering(byCode[a], byCode[c]),
            );
            if (!b) continue;
            if (
              offer(
                [a, b],
                false,
                "Two three-credit courses in one theme. Confirm different departments and six hours of room.",
                "同主题两门 3 学分课程，须确认分属不同院系且能容纳 6 学分。",
              )
            ) {
              used.add(a);
              used.add(b);
            }
            if (used.size >= 24) break;
          }
        }
      }
      if (origin.eq)
        for (const code of byEquivalent[origin.eq]) {
          if (
            offer(
              [code],
              false,
              "Same catalog equivalency group. Check degree applicability and duplicate credit.",
              "同一目录等效组，需核实学位适用性及重复计分限制。",
            )
          ) {
            row.category =
              row.category === "none" ? "requirement" : row.category;
            if (!row.sources.includes(source.catalog))
              row.sources.push(source.catalog);
          }
        }
      for (const code of program.options[
        originalTerm.slice(-1) + "|" + course
      ] ?? []) {
        if (
          offer(
            [code],
            false,
            "Alternative in the published sample. Check its applicability.",
            "公开样例中的可选课程，须核实适用性。",
          ) &&
          row.category === "none"
        )
          row.category = "ge";
      }
    }
    if (!row.options.length && !ge && !row.bundle?.pools.length)
      delete row.bundle;
    row.options.sort(
      (a, b) =>
        Number(b.observed) - Number(a.observed) ||
        Number(b.status === "official") - Number(a.status === "official"),
    );
  }
  return { release, results };
}
