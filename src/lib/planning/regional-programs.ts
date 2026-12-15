import type { Campus, RefProgram } from "./reference-model.ts";
import { degreeListings } from "./regional-programs-data.ts";

export type RegionalCompletion = {
  state:
    "listed" | "conditional" | "columbus-required" | "not-listed" | "unknown";
  source: string;
  date: string;
  note: string;
  noteZh: string;
};

const directory = "https://undergrad.osu.edu/majors-and-academics/majors";
const campusNames: Record<Campus, string> = {
  COL: "Columbus",
  LMA: "Lima",
  MNS: "Mansfield",
  MRN: "Marion",
  NWK: "Newark",
  WST: "Wooster",
};
const campusLists: Record<Campus, string> = {
  COL: directory,
  LMA: "https://lima.osu.edu/majors-and-programs/bachelor-degrees",
  MNS: "https://mansfield.osu.edu/future-students/majors",
  MRN: "https://osumarion.osu.edu/academics/majors",
  NWK: "https://newark.osu.edu/academics/degrees",
  WST: "https://ati.osu.edu/academics",
};
const limaAA = "https://lima.osu.edu/majors-and-programs/associate-arts";
const mansfieldEducation =
  "https://mansfield.osu.edu/department-education/bs-education";

// https://fisher.osu.edu/undergraduate/academics/specializations
// The regional Business Management route is separate from these 11 tracks.
const fisherSpecializations = new Set([
  "ACCTING-BS",
  "AVIAMGT-BS",
  "ECONBUS-BS",
  "FINANCE-BS",
  "HUMNRES-BS",
  "INFOSYS-BS",
  "INTLBUS-BS",
  "LOGMGMT-BS",
  "MARKETG-BS",
  "OPERMGT-BS",
  "REALEST-BS",
]);
const atiTransitions = new Set([
  "AGBUSAE-BS",
  "AGRCOMM-BS",
  "ANIMSC-BS",
  "ASE-BS",
]);
const requiresColumbus = new Set([
  "HRTCROP-BS",
  "ISS-BS",
  "PGM-BS",
  "TESOLED-BS",
]);

function detail(id: number) {
  return directory + "/detail/" + id;
}

function evidence(
  state: RegionalCompletion["state"],
  source: string,
  note: string,
  noteZh: string,
): RegionalCompletion {
  return { state, source, date: "2026-12-15", note, noteZh };
}

function unverified() {
  return evidence(
    "unknown",
    directory,
    "No verified completion route for this program and campus. Check with an advisor.",
    "尚未查证该项目能否在此校区读完。请向学业顾问确认。",
  );
}

function listed(source: string) {
  return evidence(
    "listed",
    source,
    "OSU lists this degree here. Check the required courses and sections for each term.",
    "OSU 列出该校区可完成此学位。仍需逐学期核对必修课和开课班次。",
  );
}

function notListed(source: string, sites: readonly Campus[]) {
  const names = sites.map((site) => campusNames[site]);
  return evidence(
    "not-listed",
    source,
    "OSU lists this degree at " +
      names.join(", ") +
      ". Check with an advisor before planning all terms at your selected campus.",
    "OSU 列出的校区为 " +
      names.join("、") +
      "。若计划在所选校区读完整个学位，请先向学业顾问确认。",
  );
}

function conflicting(source: string) {
  return evidence(
    "unknown",
    source,
    "OSU Admissions and the campus completion list differ. Ask the department which route applies to your entry year.",
    "OSU 招生目录与校区公布的完整学位名单不一致。请向院系确认你入学年份适用的修读途径。",
  );
}

// Credentials with a separate college or campus page and no matching entry
// in the admissions table. Online delivery does not establish campus enrollment.
function additionalRoute(program: RefProgram, campus: Campus) {
  const regional = campus !== "COL" && campus !== "WST";
  const online = campus === "COL" ? "conditional" : "unknown";
  switch (program.id + ":" + program.code) {
    case "168:ASSOC-AA":
      if (campus === "COL")
        return evidence(
          "not-listed",
          "https://registrar.osu.edu/policies-information/university-policy/buckeyes-guide-to-academic-policies/",
          "This AA requires at least 15 of 60 credit hours at a regional campus. Check those credits before switching to Columbus.",
          "此副学士学位要求 60 学分中至少 15 学分在分校取得。转到 Columbus 前请核对分校学分。",
        );
      return regional
        ? listed(campus === "LMA" ? limaAA : campusLists[campus])
        : notListed(campusLists.WST, ["LMA", "MNS", "MRN", "NWK"]);
    case "1246:PDIVS-BS":
      if (campus === "LMA") return listed(campusLists.LMA);
      if (campus === "MNS") return listed(mansfieldEducation);
      break;
    case "1883:VIEDU-BS":
      if (campus === "MNS") return listed(mansfieldEducation);
      break;
    case "1032:LPNNURS-BS":
      return evidence(
        campus === "COL" ? "conditional" : "columbus-required",
        "https://nursing.osu.edu/degrees-programs/lpn-bsn",
        "The LPN to BSN route combines online work with in-person labs and clinical training in Columbus.",
        "LPN 转 BSN 项目结合线上课程与 Columbus 当地的实验课和临床实习。",
      );
    case "2567:ASOCONL-AA":
      if (campus === "LMA")
        return evidence(
          "conditional",
          limaAA,
          "Lima offers this AA online. Confirm the available concentration and enrollment requirements.",
          "Lima 提供此线上副学士学位。请核对可选方向和入学要求。",
        );
      break;
    case "477:ECHDVED-AA":
      return evidence(
        online,
        "https://ehe.osu.edu/undergraduate/early-childhood-development-and-education-associate-arts/faqs",
        "This AA is fully online. Verify which campus handles enrollment.",
        "此副学士项目全程线上授课。请确认负责注册的校区。",
      );
    case "1130:MLTMLS-BS":
      return evidence(
        online,
        "https://hrs.osu.edu/academics/undergraduate-programs/medical-laboratory-science/online-mlt-to-mls",
        "The online MLS completion route is for certified medical laboratory technicians. Confirm eligibility and campus enrollment.",
        "此线上 MLS 续读项目面向持证医学检验技术人员。请确认资格和注册校区。",
      );
    case "1388:RADDCP-BS":
      return evidence(
        online,
        "https://hrs.osu.edu/academics/undergraduate-programs/radiologic-science-and-therapy/as-to-bs-online-degree-completion-in-radiologic-sciences",
        "This online AS to BS route is for radiology professionals. Confirm prior qualifications and campus enrollment.",
        "此线上专升本项目面向放射专业从业者。请确认前置资格和注册校区。",
      );
    case "1881:SWKONL-BS":
      return evidence(
        online,
        "https://online.osu.edu/bachelors-degree/bs-social-work/",
        "The online BSSW includes a 400-hour in-person field placement. Check eligibility, campus enrollment and placement location.",
        "线上社会工作学士项目含 400 小时线下实习。请确认入学资格、注册校区和实习地点。",
      );
    case "2254:HDFSONL-BS":
      return evidence(
        online,
        "https://online.osu.edu/bachelors-degree/human-development-family-science/",
        "Columbus administers this online degree. Admission requires at least 30 semester hours earned after high school.",
        "该线上学位由 Columbus 管理。申请人须在高中毕业后取得至少 30 个学期学分。",
      );
  }
  return unverified();
}

/**
 * Public evidence about the degree route only. BDP campus flags, examples,
 * individual classes and program titles cannot prove end-to-end availability.
 * A missing listing is weaker than an explicit requirement to go to Columbus.
 */
export function regionalCompletion(
  program: RefProgram,
  campus: Campus,
): RegionalCompletion {
  if (
    !Number.isSafeInteger(program.id) ||
    program.career !== "UGRD" ||
    program.category !== "major" ||
    program.hold
  )
    return unverified();
  const listing = degreeListings[program.id];
  if (!listing) return additionalRoute(program, campus);
  const [code, page, sites] = listing;
  if (code !== program.code) return unverified();
  const source = detail(page);

  if (campus !== "COL" && requiresColumbus.has(code))
    return evidence(
      "columbus-required",
      source,
      "OSU requires completion of this major at Columbus. Plan the campus change with your advisor.",
      "OSU 要求在 Columbus 完成该专业。请与学业顾问确定转校区的时间。",
    );
  if (campus === "WST" && atiTransitions.has(code))
    return evidence(
      "columbus-required",
      campusLists.WST,
      "The ATI pathway starts with an associate degree in Wooster and continues in Columbus for the bachelor's degree.",
      "ATI 的这条路径在 Wooster 修读副学士学位，随后到 Columbus 继续完成学士学位。",
    );
  if (campus !== "COL" && campus !== "WST" && fisherSpecializations.has(code))
    return evidence(
      "columbus-required",
      detail(200),
      "This Fisher specialization requires some courses at Columbus. The regional Business Management degree follows a different curriculum.",
      "Fisher 的这个专业方向需要到 Columbus 修读部分课程。分校 Business Management 学位适用另一套课程要求。",
    );

  // Whenever campus and university publications disagree, preserve that
  // uncertainty even if one of them advertises the full program.
  if (
    campus === "LMA" &&
    (code === "ZOOLOGY-BA" || code === "ZOOLOGY-BS" || code === "HSPROG-BS")
  )
    return conflicting(campusLists.LMA);
  if (campus === "MRN" && code === "LEADASC-BA")
    return conflicting(campusLists.MRN);
  if (
    campus === "NWK" &&
    (code === "SOCWORK-BS" || code === "MCHLDED-BS" || code === "CHLDYST-BS")
  )
    return conflicting(campusLists.NWK);
  if (campus === "MRN" && (code === "CRIMINO-BA" || code === "SOCIOL-BA"))
    return evidence(
      "unknown",
      "https://osumarion.osu.edu/academics/majors/sociology",
      "Marion confirms that most coursework is available locally. Ask the department where to finish the remaining requirements.",
      "Marion 确认多数课程可在本地修读。其余要求的修读地点需向院系确认。",
    );
  if (campus === "WST" && code === "TUFGMGT-AA")
    return evidence(
      "unknown",
      source,
      "Admissions lists a Turfgrass AAS. ATI describes an AS pathway to Columbus. Confirm the credential with ATI.",
      "招生目录列出草坪管理 AAS，ATI 介绍了衔接 Columbus 的 AS 路径。请向 ATI 核对学位类别。",
    );

  if (!sites.includes(campus)) return notListed(source, sites);
  if (code === "GENLBUS-BS")
    return evidence(
      "conditional",
      source,
      "Regional Business Management combines online and in-person courses. Choosing another Fisher specialization requires coursework at Columbus.",
      "分校 Business Management 结合线上与线下课程。若另选 Fisher 专业方向，须到 Columbus 修读部分课程。",
    );
  if (code === "RNNURS-BS" || code === "DNHBDCP-BS")
    return evidence(
      "conditional",
      source,
      "This is an online degree completion program for qualified practitioners. Verify prior credentials and transfer credit.",
      "此线上学位续读项目面向符合条件的专业人员。请先核实前置资质和转入学分。",
    );
  if (campus === "MNS" && (code === "BIOLOGY-BA" || code === "BIOLOGY-BS"))
    return evidence(
      "conditional",
      campusLists.MNS,
      "Mansfield lists the pre-health professions and integrated general specializations for both the BA and BS.",
      "Mansfield 的生物学 BA 和 BS 均列出 Pre-Health Professions 与 Integrated General 两个方向。",
    );
  if (campus === "NWK" && (code === "ENGLISH-BA" || code === "HISTORY-BA"))
    return evidence(
      "conditional",
      "https://newark.osu.edu/degrees-and-majors/" +
        (code === "ENGLISH-BA" ? "english" : "history"),
      "The Newark route mixes in-person and online classes, including courses taught by faculty at other campuses.",
      "Newark 的修读路径结合线下与线上课程，部分课程由其他校区教师授课。",
    );
  if (campus === "MRN" && code === "SOCWORK-BS")
    return evidence(
      "conditional",
      "https://osumarion.osu.edu/academics/majors/social-work",
      "Marion combines classroom and distance learning for this social work degree.",
      "Marion 的社会工作学位需要结合面授与远程课程。",
    );
  return listed(
    campus === "COL" || campus === "WST" ? source : campusLists[campus],
  );
}
