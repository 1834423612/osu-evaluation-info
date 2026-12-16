import type { RefProgram } from "./reference-model.ts";
import type { DegreeTarget } from "./degree-targets.ts";
import { agricultureTarget } from "./agriculture-credits.ts";

const archives = "https://oaa.osu.edu/sites/default/files/documents/";
const hrs = "https://u.osu.edu/hrssso/";
const dental =
  "https://dentistry.osu.edu/academics/programs/dental-hygiene-programs/";
const bsps = "https://pharmacy.osu.edu/education/undergraduate-programs/";
const planningSheets = new Map<string, readonly [number, string]>([
  ["ARCH-BS", [121, "07/curriculum_22-23_BSArch_1.pdf"]],
  ["CRPLAN-BS", [121, "08/curriculum_22-23_BSCRP.pdf"]],
  ["LARCH-BS", [122, "07/curriculum_22-23_BSLA_1.pdf"]],
] as const);
function target(
  hours: number,
  source: string,
  notes: string,
  notesZh: string,
  verified = true,
): DegreeTarget {
  return { hours, source, notes, notesZh, verified };
}

function radiology(tracks: readonly string[], audit?: string) {
  if (audit && audit !== "AU2026") return;
  if (tracks.includes("Degree Completion - Radiologic Sciences & Therapy"))
    return target(
      120,
      hrs + "as-to-bs-in-person-post-primary-certificate/",
      "AS-to-BS estimate with prior credit. Check which GE and residency rules apply and whether a Survey is needed.",
      "按副学士衔接路径暂估，含获认可的既往学分。请核对通识版本、本校注册要求和是否需要导论。",
      false,
    );
  const rows: [string, number, string][] = [
    ["Radiography", 131, "radiography-gen/"],
    ["Therapy", 137, "radiation-therapy-gen/"],
    ["Sonograph", 136, "sonography-gen/"],
    [
      "Echocardiography",
      132,
      "program-guides/hrs-undergraduate-programs/radiologic-sciences-and-therapy/echocardiography/",
    ],
  ];
  const match = rows.filter(([name]) =>
    tracks.some(
      (t) =>
        t.replace(/\s*-\s*/g, "-") === name + "-Radiologic Sciences & Therapy",
    ),
  );
  if (match.length !== 1) return;
  const [, hours, page] = match[0];
  return target(
    hours + 1,
    hrs + page,
    "This track requires " +
      hours +
      " applicable credits plus HTHRHSC 1100. Subtract one only if your Survey is waived.",
    "该方向要求 " +
      hours +
      " 个学位适用学分，另排 1 学分 HTHRHSC 1100。仅在获准免修导论课时减 1。",
  );
}

/** Entry at Ohio State, admission to a professional program, and a BDP
 * audit version can be three different dates. Keep sources with the rules.
 * A provisional estimate never implies that a requirement was satisfied. */
export function programTarget(
  p: RefProgram,
  entry: string,
  year: number,
  audit: string | undefined,
  tracks: readonly string[],
  admission?: string,
) {
  const { code, college } = p;
  if (year < 2022) return;
  const declared =
    admission && /^1\d{2}[248]$/.test(admission) ? admission : entry;
  if (college === "Agriculture") return agricultureTarget(code, year, audit);
  if (college === "Architecture") {
    // The 2026–27 directory links these stable, older filenames.
    const sheet = planningSheets.get(code);
    if (sheet)
      return target(
        sheet[0],
        "https://knowlton.osu.edu/sites/default/files/2022-" + sheet[1],
        "The Knowlton curriculum includes KNOW 1100. Confirm studio sequencing and elective credits.",
        "Knowlton 培养方案已含 KNOW 1100。请核对设计工作室顺序及选修学分。",
      );
  }
  if (
    college === "Chase Center Civ, Culture, Soc" &&
    code === "CIVICLL-BA" &&
    year >= 2026 &&
    (!audit || audit === "AU2026")
  )
    return target(
      121,
      archives +
        "CHASE%20-%20Proposal%20to%20establish%20a%20Civics%20Law%20and%20Leadership%20major.pdf#page=60",
      "The plan includes a one-credit University Survey. The separate major survey group does not replace it.",
      "总量含 1 学分入学导论。专业内部的概览课程组不能替代这门课。",
    );
  if (college === "Engineering") {
    if (code === "AVIATIO-BS" && (!audit || /^AU202[236]$/.test(audit)))
      return target(
        121,
        archives + "Aviation%20Program%20Change%20Info%20Item.pdf#page=1",
        "Both aviation tracks require 121 credits. Use the actual term's engineering credits. ENGR 1181 alone cannot confirm Survey.",
        "航空两个方向均需 121 学分。工程课按实际修读学期计分，不能只凭 ENGR 1181 判定导论已完成。",
      );
    if (
      code === "BIOMEDE-BS" &&
      (!audit || audit === "AU2022" || audit === "AU2027")
    ) {
      if (audit === "AU2027")
        return target(
          127,
          archives +
            "COE%20-%20Proposal%20to%20revise%20the%20Bachelor%20of%20Science%20in%20Biomedical%20Engineering%20curriculum.pdf#page=19",
          "The AU27 revision keeps a 127-credit minimum. Confirm how ENGR 1181 and 1182 and University Survey are split on your audit.",
          "AU27 修订保留 127 学分下限。请核实 ENGR 1181、1182 和入学导论的实际分配，避免重复计入。",
        );
      return target(
        127,
        archives +
          "Update%20to%20the%20curriculum%20for%20the%20Department%20o%20Biomedical%20Engineering%20%E2%80%93%20College%20of%20Engineering.pdf#page=1",
        "The revised 127-credit floor allows approved Health and Wellbeing coursework to overlap with the non-engineering career elective. Without overlap you may need 131 credits.",
        "修订后的 127 学分下限允许获批准的健康与福祉主题课兼作非工程职业选修。没有重叠时可能需要 131 学分。",
      );
    }
  }
  if (college === "Undergraduate Medicine" && code === "BIOMSCI-BS")
    return target(
      120,
      "https://medicine.osu.edu/education/undergraduate/biomedical-science/curriculum",
      "120 is a university estimate only. Check the current biomedical science major minimum separately.",
      "120 仅为全校估算基准。请单独核对生物医学科学的现行专业门槛。",
      false,
    );
  if (college === "Dental Hygiene") {
    if (code === "DENTHYG-BS")
      return target(
        124,
        "https://undergrad.osu.edu/majors-and-academics/majors/detail/44",
        "Entry-level Dental Hygiene includes Survey. Check summer clinic requirements and the selected track.",
        "普通牙科卫生本科含导论。请核对必修暑期临床实践和方向要求。",
      );
    if (code === "DNHBDCP-BS" && year >= 2024)
      return target(
        120,
        dental + "baccalaureate-degree-completion-program/curriculum",
        "The online completion degree includes accepted prior credit. Check GE Connection eligibility.",
        "在线衔接学位含认可的既往学分。请核实 GE Connection 资格。",
      );
  }
  if (college === "Nursing" && declared >= "1244" && declared < "1274") {
    if (code === "LPNNURS-BS")
      return target(
        122,
        "https://nursing.osu.edu/degrees-programs/lpn-bsn",
        "The LPN bridge starts in summer. Confirm advanced standing and any prior Nursing Survey exception.",
        "LPN 衔接项目从夏季开始，请核实先修抵免及护理导论的适用条件。",
      );
    if (code === "ACCLNUR-BS")
      return target(
        120,
        "https://u.osu.edu/ugabsnhandbook" +
          (2000 +
            Number(declared.slice(1, 3)) -
            Number(declared.endsWith("2"))) +
          "/the-bachelor-of-science-in-nursing/graduation-requirements-and-distinctions/",
        "The accelerated degree includes accepted credits from a previous non-nursing degree. Check the summer entry cohort.",
        "加速护理学位含获认可的既往非护理学位学分。请核对实际夏季入学届别。",
      );
  }
  if (college === "Public Health" && /^PUBHLT[EH]-BS$/.test(code)) {
    const methods =
      code === "PUBHLTH-BS" &&
      tracks.includes("Public Health Methods - Public Health");
    const track = code === "PUBHLTE-BS" ? "eph" : methods ? "phm" : "phs";
    const current =
      declared >= "1268" ||
      ((!admission || admission === "admitted") && audit === "AU2026");
    const cohort =
      Number(declared.slice(1, 3)) - Number(!declared.endsWith("8"));
    const valid = current || (!methods && cohort >= 23);
    const suffix = current ? "" : "-" + cohort + "-" + (cohort + 1);
    return target(
      121,
      valid
        ? "https://cph.osu.edu/doc/curriculum-guide/bsph-" +
            track +
            "-curriculum-guide" +
            suffix +
            "/view#page=2"
        : "https://cph.osu.edu/students/undergraduate/curriculum",
      "The BSPH includes PUBHLTH 1100 or 1100H. Use your declaration term. Public Health Methods starts in Autumn 2026.",
      "公共卫生学士含 PUBHLTH 1100 或 1100H。以申报专业学期为准，公共卫生方法方向自 2026 秋开设。",
      valid,
    );
  }
  if (college === "Pharmacy" && code === "PHARMSC-BS") {
    const combined = tracks.some((v) => v.startsWith("PHARMSC-BS/PHARMD-ELP"));
    return target(
      121,
      bsps +
        (combined
          ? "combined-bsps-pharmd-degree"
          : "bachelor-science-pharmaceutical-sciences-bsps/bsps-curriculum"),
      "The standard BSPS includes PHR 1100. Confirm the combined PharmD route and 2027 audits separately.",
      "常规药学学士含 PHR 1100。PharmD 衔接路径和 2027 审核方案需另行确认。",
      !combined && !audit?.endsWith("2027"),
    );
  }
  if (college === "Health & Rehabilitation Sci") {
    if (code === "RADSCI-BS") return radiology(tracks, audit);
    if (code === "MEDLBS-BS" && (!audit || /^AU202[56]$/.test(audit))) {
      if (
        tracks.some(
          (t) =>
            t.replace(/\s*-\s*/g, "-") ===
            "Certification Track-Medical Laboratory Science",
        )
      )
        return target(
          121,
          hrs + "certification-track-gen/",
          "The certification track requires 120 credits excluding HTHRHSC 1100. The schedule adds one for Survey.",
          "认证方向需 120 个学位适用学分，另排 1 学分 HTHRHSC 1100。",
        );
      if (tracks.includes("Medical Technology - Medical Laboratory Science"))
        return target(
          121,
          "https://hrs.osu.edu/academics/undergraduate-programs/medical-laboratory-science/curriculum",
          "Medical Technology is a separate audit option. Confirm the applicable degree and Survey before relying on this estimate.",
          "医学技术是单列的审核方向。此为暂估值，请核实该方向学分和入学导论要求。",
          false,
        );
      if (
        tracks.includes(
          "Non-Certification Program - Medical Laboratory Science",
        )
      )
        return target(
          121,
          hrs + "medical-science-non-certification-track-gen/",
          "The guide lists 120 credits but a heading says 123. This estimate includes one more for Survey. Check your audit.",
          "非认证指南正文列 120，一处标题列 123。暂按 120 加 1 学分导论估算，请核对审核结果。",
          false,
        );
    }
    if (code === "MLTMLS-BS" || code === "RADDCP-BS")
      return target(
        120,
        hrs +
          (code === "MLTMLS-BS"
            ? "mlt-to-mls-in-person-gen/"
            : "as-to-bs-online-administration/"),
        "Completion route with prior credit. Confirm 30 hours of Ohio State enrollment and the applicable GE.",
        "衔接路径含认可的既往学分。请核对 Ohio State 30 学分注册要求和适用的通识版本。",
        code === "MLTMLS-BS" && year >= 2025,
      );
  }
}
