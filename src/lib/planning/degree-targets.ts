import { programTarget } from "./program-credits.ts";
import { studyTracks } from "./degree-branches.ts";
import type { RefProgram, RefTree } from "./reference-model.ts";
import { isBachelorProgram, type DegreeGoal } from "./degree-policy.ts";

export type DegreeTarget = {
  /** Suggested total on the plan, including a separately required Survey when applicable. */
  hours: number;
  source: string | null;
  /** Evidence for the stated floor or published path. Never an individual degree audit. */
  verified: boolean;
  notes: string;
  notesZh: string;
  /** A subset of the total, not additional credits. */
  upperDivision?: number;
};

const university = "https://ugeducation.osu.edu/academics/degree-components";
const fisher =
  "https://fisher.osu.edu/undergraduate/academics/curriculum-requirements";
const engineering =
  "https://www.advising.engineering.osu.edu/current-students/curriculum/major-curriculum-sheets";
const nursing = "https://nursing.osu.edu/undergraduate-student-resources";
const engineerFiles =
  "https://www.advising.engineering.osu.edu/media/document/";

function estimate(
  source = university,
  reason = "",
  reasonZh = "",
): DegreeTarget {
  return {
    hours: 120,
    source,
    verified: false,
    notes:
      reason +
      "120 credits is a planning estimate. Confirm the total for your program and entry term in your degree audit.",
    notesZh:
      reasonZh +
      "120 学分为规划估算值。请在学位审核中确认入学学期和专业对应的总学分。",
  };
}
function verified(
  hours: number,
  source: string,
  notes: string,
  notesZh: string,
): DegreeTarget {
  return { hours, source, verified: true, notes, notesZh };
}

// Evidence checked against the published 2026–27 catalog. Cohorts start in
// autumn and include the following spring and summer unless a source differs.
function admissionYear(entry: string) {
  if (!/^1\d{2}[248]$/.test(entry)) return null;
  const year = 2000 + Number(entry.slice(1, 3)) - Number(entry[3] !== "8");
  return year >= 2012 && year <= 2026 ? year : null;
}

// The AU22 BSBA requirements sheets (Accounting, Finance, Information
// Systems, Logistics Management, Marketing and Special Area) each state
// 121, including BUSADM 1100. Link the current Fisher curriculum directory
// because several archived files.fisher.osu.edu links no longer resolve.
const businessCodes = new Set([
  "ACCTING-BS",
  "AVIAMGT-BS",
  "ECONBUS-BS",
  "FINANCE-BS",
  "GENLBUS-BS",
  "HUMNRES-BS",
  "INFOSYS-BS",
  "INTLBUS-BS",
  "LOGMGMT-BS",
  "MARKETG-BS",
  "OPERMGT-BS",
  "REALEST-BS",
]);

type EngineeringSheet = [hours: number, firstYear: number, source: string];
// Only use a sheet in the cohorts it covers. The college directory explicitly
// points to the departments' continuing sheets for several majors.
const engineeringSheets = new Map<string, EngineeringSheet>([
  [
    "CSENG-BS",
    [
      126,
      2022,
      "https://cse.osu.edu/sites/default/files/2023-03/CSE-Curriculum-Sheet-New-GE-IND-sample-schedule-with-GE-FINAL-1.pdf",
    ],
  ],
  [
    "MECHENG-BS",
    [
      130,
      2022,
      "https://mae.osu.edu/sites/default/files/2023-08/MECH-Curriculum-Sheet-2023-2024-GEN.pdf",
    ],
  ],
  [
    "AEROENG-BS",
    [
      128,
      2022,
      "https://mae.osu.edu/sites/default/files/2023-08/AERO-Curriculum-Sheet-2023-2024-GEN.pdf",
    ],
  ],
  [
    "CIVENG-BS",
    [131, 2026, "https://ceg.osu.edu/civil-engineering-curriculum"],
  ],
  [
    "ENVENG-BS",
    [130, 2026, "https://ceg.osu.edu/environmental-engineering-curriculum"],
  ],
  [
    "ENGPHYS-BS",
    [
      131,
      2026,
      engineerFiles + "2026-10-19/eng_phy_curriculum_sheet_26_27_math1151.pdf",
    ],
  ],
  [
    "FABENG-BS",
    [
      132,
      2026,
      engineerFiles +
        "2026-07-27/fabe-ag-engineering-curriculum-sheet-2026-2027.pdf",
    ],
  ],
  [
    "WELDENG-BS",
    [
      129,
      2026,
      engineerFiles +
        "2026-10-19/00-we-26-27-updated-curriculum-sheet-curriculum-change_0.pdf",
    ],
  ],
  [
    "MATSENG-BS",
    [
      127,
      2025,
      engineerFiles + "2026-10-19/00-mse-2026-2027-gen-curriculum-sheet_0.pdf",
    ],
  ],
]);

// PPA has its own GE rules, but the same 121 / 111 / 39 college floors.
export const artsSheet =
  "https://artsandsciences.osu.edu/sites/default/files/2026-08/PPA_%28new%29_GE_AU26.pdf";
export function professionalArts(p: RefProgram) {
  return (
    /^Arts (?:and|&) Sciences$/i.test(p.college) &&
    /^(?:BAE|BFA|BM|BME|BSD|Bachelor of (?:Art Education|Fine Arts|Music(?: Education)?|Science in Design))$/i.test(
      p.degree?.trim() ?? "",
    )
  );
}

function engineeringTarget(code: string, year: number, audit?: string) {
  if (code === "INDENG-BS" && year >= 2022) {
    const source =
      year === 2022
        ? "https://ise.osu.edu/sites/default/files/2023-05/ISE-Bingo-Sheet-2022-2023-FINAL.pdf"
        : year < 2026
          ? "https://ise.osu.edu/media/document/2025-05-12/ise-bingo-sheet-2023-2024-revised_0.pdf"
          : "https://ise.osu.edu/media/document/2026-05-22/ise-bingo-sheet-2026-2027.pdf";
    return verified(
      127,
      source,
      "The ISE curriculum includes Engineering Survey. Use free electives only for the remaining credit gap.",
      "工业与系统工程培养方案已含工程导论课。仅需用自由选修课补足剩余学分。",
    );
  }
  if (code === "ECENG-BS" && year >= 2022) {
    if (year === 2024 || year === 2025)
      return {
        hours: 128,
        verified: false,
        source: "https://ece.osu.edu/courses-curricula-information",
        notes:
          "ECE revision packets suggest 128 credits. Confirm the curriculum sheet for your admission year and track, especially Electrical Engineering.",
        notesZh:
          "按电气与计算机工程修订材料暂估 128 学分。请按入学年份和方向核对培养方案，尤其是电气工程方向。",
      };
    const source =
      year === 2022
        ? "https://ece.osu.edu/sites/default/files/2022-05/Bingo-Sheet-ECE-CES-2022-2023.pdf"
        : year === 2023
          ? "https://ece.osu.edu/media/document/2023-05-31/bingo-sheet-ece-ces-2023-2024-.pdf"
          : engineerFiles + "2026-05-27/2026-2027-ce-bingo-sheet-5-28-26.pdf";
    return verified(
      128,
      source,
      "Electrical Engineering and Computer Engineering each require at least 128 credits. Check the course list for your track.",
      "电气工程和计算机工程方向均至少需要 128 学分。请按所选方向确认课程清单。",
    );
  }
  if (code === "CHEMENG-BS" && year >= 2022) {
    // The formal transition names the AU22 and AU26 BDP versions. The
    // earlier students may choose either one. Other versions need review.
    const source =
      "https://oaa.osu.edu/sites/default/files/documents/CBE%20Curriculum%20Update.pdf";
    if (audit && audit !== "AU2022" && audit !== "AU2026")
      return estimate(
        source,
        "Confirm the AU22 or AU26 curriculum with CBE. ",
        "请与化工系核实适用 AU22 还是 AU26 方案。",
      );
    const total = (audit ? audit === "AU2026" : year === 2026) ? 126 : 127;
    return verified(
      total,
      source,
      "The AU22 curriculum requires 127 credits. AU26 requires 126, including 18 technical elective credits with at least 6 in Chemical Industry. Continuing students should confirm the audit they chose.",
      "AU22 方案需 127 学分。AU26 方案需 126 学分，其中技术选修 18 学分，至少 6 学分属于化工行业方向。老生请核对选择的审核版本。",
    );
  }
  if (code === "ENGTECH-BS" && year >= 2023)
    return verified(
      120.5,
      year < 2025
        ? "https://oaa.osu.edu/sites/default/files/uploads/caa/meetings/2022-23/05-16-2023/BSET_Curriculum_Changes_Spring_2023_CAA.pdf#page=3"
        : "https://oaa.osu.edu/sites/default/files/documents/COE%20-%20Proposal%20to%20revise%20the%20BS%20in%20Engineering%20Technology%20program.pdf#page=4",
      "The AU25 Engineering Technology revision retains the 120.5-credit minimum. Confirm the engineering technology elective for your audit.",
      "工程技术专业 AU25 修订后最低学分仍为 120.5。请按所选审核版本核对技术选修。",
    );
  const sheet = engineeringSheets.get(code);
  if (!sheet || year < sheet[1]) return estimate(engineering);
  if (code === "MATSENG-BS" && year === 2026)
    return verified(
      sheet[0],
      sheet[2],
      "The 2026–27 directory links a 127-credit sheet labeled 2025–26 and revised in October 2026. Confirm the edition with your advisor.",
      "2026–27 目录链接的方案列出 127 学分，表头为 2025–26，修订于 2026 年 10 月。请向顾问核实版本。",
    );
  return verified(
    sheet[0],
    sheet[2],
    "This engineering curriculum includes Survey. Math placement, electives and GE choices can raise the total.",
    "工程专业培养方案已含导论课。数学分级、选修和通识课程选择可能增加总学分。",
  );
}

function nursingTarget(code: string, year: number) {
  if (code === "NURSING-BS" && year >= 2022) {
    const hours = year === 2022 ? 121 : 122;
    const source =
      "https://u.osu.edu/ugnurhandbook" +
      year +
      "/the-bachelor-of-science-in-nursing/general-education-requirements/";
    return verified(
      hours,
      source,
      "The " +
        year +
        "–" +
        (year + 1) +
        " traditional BSN handbook excludes remedial credits. Confirm your nursing admission year if it differs from university entry.",
      "传统护理学士 " +
        year +
        "–" +
        (year + 1) +
        " 学年手册排除补习课程学分。若护理项目录取年份与入学年份不同，请按录取年份核对。",
    );
  }
  if (code === "RNNURS-BS" && year >= 2024)
    return verified(
      120,
      "https://u.osu.edu/ugrnbsnhandbook" + year + "/curriculum-requirements/",
      "RN to BSN completion includes accepted prior credit. At least 30 semester hours must be taken at Ohio State.",
      "注册护士续读 BSN 的总量含获认可的既往学分，其中至少 30 学分须在 Ohio State 修读。",
    );
  return estimate(nursing);
}

const environmentFiles = "https://senr.osu.edu/sites/default/files/2026-";
const naturalResources = new Map<string, [number, string]>([
  ["ENVSCI-BS", [121, "08/ENVSCI_SU24"]],
  ["EEDSUS-BSE", [121, "12/EEDS_AU22"]],
  ["ENVPDM-BS", [121, "11/EPDM_AU22"]],
  ["NATRESM-BS", [121, "11/NRM_AU22"]],
  ["FFW-BS", [122, "08/FFW_AU22"]],
]);

// HRS publishes program-specific minima that explicitly exclude Survey.
// Do not use one track's rule for another (for example, radiation therapy
// and sonography can share a program code).
const healthPrograms = new Map<string, [number, string]>([
  ["HSPROG-BS", [120, "health-sciences-on-campus-gen"]],
  [
    "HIMS-BS",
    [123, "program-guides/health-information-management-and-systems-gen"],
  ],
  ["RESPTHR-BS", [134, "respiratory-therapy-gen"]],
]);

/** Use only a program's official identity and entry cohort. No student record,
 * solver output, sample schedule or benchmark is needed to select a policy. */
export function degreeTarget(
  program: RefProgram,
  entry: string,
  audit?: string,
  tracks: readonly string[] = [],
  admission?: string,
): DegreeTarget {
  const { code, college } = program;
  const degree = program.degree?.trim();
  if (!isBachelorProgram(program))
    return {
      hours: 0,
      source: null,
      verified: false,
      notes: "No bachelor’s credit target applies to this program.",
      notesZh: "此项目不适用学士学位学分目标。",
    };
  const year = admissionYear(entry);
  if (program.hold) return estimate();
  if (college === "Business" && /^1\d{2}[248]$/.test(entry) && entry > "1272")
    return estimate(
      fisher,
      "Fisher announces new requirements in Autumn 2027. Check the term you start the business program. ",
      "Fisher 已公布 2027 秋季将更改要求。请核对实际进入商科项目的学期。",
    );
  if (!year) return estimate();

  const specialized = programTarget(
    program,
    entry,
    year,
    audit,
    tracks,
    admission,
  );
  if (specialized) return specialized;
  if (
    year >= 2025 &&
    code === "MUSEDU-BME" &&
    professionalArts(program) &&
    (!audit || /^AU202[56]$/.test(audit))
  ) {
    const row = (
      [
        ["Choral", "choral", 123],
        ["Instrument", "instrumental", 121],
        ["General Music Education", "general", 121],
      ] as const
    ).find(([title]) => tracks.includes(title + " - Music Education"));
    if (row)
      return {
        ...verified(
          row[2],
          "https://music.osu.edu/current/ug-curriculum/bme-" + row[1],
          "Track total for students entering Music Education from Autumn 2025, including 39 approved upper-division credits.",
          "适用自 2025 秋起进入音乐教育专业的该方向，含 39 个获认可的高阶学分。",
        ),
        upperDivision: 39,
      };
  }
  if (year >= 2022 && professionalArts(program))
    return {
      ...verified(
        121,
        artsSheet,
        "The Arts and Sciences minimum includes 39 approved upper-division credits. Check your track. For example, Choral Music Education requires 123 credits from Autumn 2025.",
        "文理学院最低 121 学分，含 39 个认可的高阶学分。方向要求可能更高，例如 2025 秋起音乐教育合唱方向需 123 学分。",
      ),
      upperDivision: 39,
    };

  if (
    (college === "Arts and Sciences" || college === "Arts & Sciences") &&
    (/^(?:Bachelor of (?:Arts(?: in Journalism)?|Science)|B[AS]|B S (?:in Atmospheric Sciences|Geographic Information Sci))$/.test(
      degree ?? "",
    ) ||
      /-B[AS]$/.test(code))
  ) {
    // The departmental new-GE curriculum is more specific than the ASC
    // minimum. The college upper-division requirement remains a subset.
    if (
      code === "CPTRINF-BS" &&
      year >= 2022 &&
      audit &&
      !/^AU202[2-6]$/.test(audit)
    )
      return estimate(
        "https://cse.osu.edu/bs-cis-curriculum2",
        "Check the curriculum for this audit before using the new GE estimate. ",
        "请先核对该审核版本能否使用新通识课方案。",
      );
    if (code === "CPTRINF-BS" && year >= 2022)
      return {
        ...verified(
          124,
          "https://cse.osu.edu/bs-cis-curriculum2",
          "The BS in Computer and Information Science requires at least 124 credits. This includes the 39 ASC-approved upper-division credits.",
          "计算机与信息科学理学学士最低 124 学分，其中包括文理学院认可的 39 个高阶学分。",
        ),
        upperDivision: 39,
      };
    const source =
      year >= 2022
        ? "https://artsandsciences.osu.edu/advising/general-education-requirements/new-ge-requirements"
        : "https://asccas.osu.edu/curriculum/faculty-rules";
    return {
      ...verified(
        121,
        source,
        "The 121 credits include 39 ASC-approved upper-division credits. Some 2000-level courses qualify. GENED 4001 does not count toward the 39.",
        "121 学分中包括 39 个文理学院认可的高阶学分。部分 2000 级课程可计入，GENED 4001 不计入这 39 学分。",
      ),
      upperDivision: 39,
    };
  }
  if (
    college === "Business" &&
    (businessCodes.has(code) ||
      /Business Administration|BSBA/i.test(degree ?? ""))
  ) {
    return verified(
      121,
      fisher,
      "The BSBA total includes the one-credit BUSADM 1100 Survey. Check your specialization and business admission term.",
      "BSBA 总量含 1 学分的 BUSADM 1100 导论课。请核实专业方向和商学院录取学期。",
    );
  }
  if (
    college === "Engineering" ||
    (college === "Agriculture" && code === "FABENG-BS")
  )
    return engineeringTarget(code, year, audit);
  if (college === "Nursing") return nursingTarget(code, year);
  const health = healthPrograms.get(code);
  if (
    college === "Health & Rehabilitation Sci" &&
    health &&
    (year >= 2022 || code === "HSPROG-BS")
  ) {
    const [minimum, page] = health;
    const source =
      "https://u.osu.edu/hrssso/" +
      (year >= 2022 ? page : "health-sciences-on-campus-gel") +
      "/";
    return verified(
      minimum + 1,
      source,
      "The " +
        minimum +
        " degree credits exclude HTHRHSC 1100. This plan adds the one-credit Survey. Use " +
        minimum +
        " if it is waived.",
      "毕业所需的 " +
        minimum +
        " 学分不含 HTHRHSC 1100。规划另加 1 学分导论课。获准免修时可用 " +
        minimum +
        " 学分。",
    );
  }
  if (college === "Education and Human Ecology" && year >= 2022) {
    const page =
      code === "SPRTIND-BS"
        ? "sport-industry-bs"
        : code === "HUMDFS-BS"
          ? "human-development-and-family-science-bs"
          : null;
    return verified(
      120,
      page
        ? "https://ehe.osu.edu/academics/curriculum/" + page
        : "https://ehe.osu.edu/current-ehe-undergraduate-students/undergrad-graduation/graduation-checklist",
      "EHE sets a college minimum of 120 credits. Program, licensure and field placement requirements may increase the total.",
      "教育与人类生态学院最低要求为 120 学分。专业、执照或实习要求可能增加总量。",
    );
  }
  if (college === "Agriculture" && code === "ANIMSC-BS" && year >= 2022) {
    // AU22 and AU23 Animal Biosciences requirement sheets give 121 hours.
    // The current course listing retains both half-credit Survey components.
    return verified(
      121,
      "https://cfaes.osu.edu/academics/department-animal-sciences/major/animal-sciences-bs",
      "Animal Biosciences includes half a credit each for FAES 1100 and ANIMSCI 1100. Check specialization and joint-degree requirements.",
      "动物生物科学路径含 FAES 1100 和 ANIMSCI 1100 两门导论课，各 0.5 学分。请核对所选方向与联合学位要求。",
    );
  }
  const sheet = naturalResources.get(code);
  if (
    sheet &&
    (college === "Environment & Natural Resource" ||
      (college === "Agriculture" && code === "EEDSUS-BSE")) &&
    year >= 2022
  )
    return verified(
      sheet[0],
      environmentFiles + sheet[1] + "%20with%20semesters.pdf",
      "The SENR total includes ENR 1100. Confirm specialization requirements and planned electives.",
      "环境与自然资源学院方案已含 ENR 1100。请核对专业方向和选修课。",
    );
  if (
    college === "Social Work" &&
    year >= 2022 &&
    (code === "SOCWORK-BS" || code === "SWKONL-BS")
  ) {
    const source =
      code === "SWKONL-BS"
        ? "https://online.osu.edu/bachelors-degree/bs-social-work/"
        : "https://csw.osu.edu/academics/bachelors/curriculum/";
    return verified(
      120,
      source,
      "The BSSW requires 120 total credits. Confirm field education and admission requirements separately.",
      "社会工作学士共需 120 学分，另请核对实习与专业录取要求。",
    );
  }
  if (
    (code === "PUBMLP-BA" || code === "PUBPOAN-BS") &&
    /Public Affairs/i.test(college) &&
    year >= 2024
  )
    return verified(
      121,
      "https://glenn.osu.edu/" +
        (code === "PUBMLP-BA" ? "ba" : "bs") +
        "-degree-requirements-au24",
      "Glenn College requires 121 credits, including at least 30 earned through regular Ohio State enrollment.",
      "公共事务学院要求 121 学分，其中至少 30 学分须在 Ohio State 正式注册修读。",
    );
  return estimate();
}

const trackDependent = new Set([
  "RADSCI-BS",
  "MEDLBS-BS",
  "PHARMSC-BS",
  "PUBHLTH-BS",
  "MUSEDU-BME",
]);

/** Resolve the same selected audit and track across the form, credit budget
 * and result screen. Do not infer tracks by searching user-provided text. */
export function studyDegreeTarget(
  tree: RefTree,
  goal: Pick<DegreeGoal, "entry" | "tracks" | "admission">,
  honors = false,
) {
  const names = trackDependent.has(tree.program.code)
    ? studyTracks(tree, honors, goal.tracks).map((t) => t.selected.title)
    : [];
  return degreeTarget(
    tree.program,
    goal.entry,
    tree.version.label,
    names,
    goal.admission,
  );
}
