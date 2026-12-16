import type { DegreeTarget } from "./degree-targets.ts";

// Checked against CFAES curriculum sheets, amendment packets and live
// program pages. Four retired sheets retain provisional totals only.
// The department course is a ranking hint inside an approved half-credit
// pool. It never supplies an option, waives FAES 1100 or earns a credit.
type Sheet = [
  minimum: number,
  starting: number,
  departments: string[],
  verified: boolean,
  source: string,
];
const agriculture = new Map<string, Sheet>([
  [
    "AGBUSAE-BS",
    [
      121,
      2022,
      ["AEDECON"],
      true,
      "https://cfaes.osu.edu/academics/department-agricultural-environmental-and-development-economics-aede/major/agribusiness-and-applied-economics-bs",
    ],
  ],
  [
    "AGRCOMM-BS",
    [
      121,
      2022,
      ["COMLDR"],
      false,
      "https://cfaes.osu.edu/academics/department-agricultural-communication-education-and-leadership-acel/major/agricultural-communication-bs",
    ],
  ],
  [
    "AGSYSMT-BS",
    [
      121,
      2023,
      ["AGSYSMT"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/CFAES%20-%20Proposal%20to%20revise%20the%20Agricultural%20Systems%20Management%20BS%20AGR.pdf#page=5",
    ],
  ],
  [
    "ASE-BS",
    [
      121,
      2022,
      ["COMLDR"],
      true,
      "https://oaa.osu.edu/sites/default/files/uploads/caa/meetings/2023-24/07-15-2024/Agriscience%2520Education%2520FINAL_Update%2520for%25202nd%2520Minor%2520Option_Combined%2520Files.pdf#page=2",
    ],
  ],
  [
    "ANIMSC-BSN",
    [
      121,
      2022,
      ["ANIMSCI"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/CFAES%20-%20Proposal%20to%20revise%20the%20Animal%20Sciences%20BS%20AGR%20and%20Animal%20Sciences%20-%20Nurtrition%20BSN.pdf#page=25",
    ],
  ],
  [
    "COMLDR-BS",
    [
      121,
      2022,
      ["COMLDR"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/Information%20item%20for%20CAA_%20Correction%20to%20the%20Community%20Leadership%20-%20Leadership%20specialization%20BS%20AGR%20%28AU22%20and%20AU23%29.pdf",
    ],
  ],
  [
    "CONSYM-BSC",
    [
      130,
      2022,
      ["CONSYSM"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/Information%20item%20for%20CAA_%20Update%20to%20the%20Construction%20Systems%20Management%20BS%20CSM%20%28AU22%20and%20AU23%29.pdf#page=5",
    ],
  ],
  [
    "ENTMLGY-BS",
    [
      121,
      2022,
      ["ENTMLGY"],
      false,
      "https://cfaes.osu.edu/academics/department-entomology/major/entomology-bs",
    ],
  ],
  [
    "FDBUSMG-BS",
    [
      121,
      2022,
      ["FDSCTE"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/CFAES%20-%20Proposal%20to%20revise%20the%20Food%20Business%20Management%20BS%20AGR%20Degree.pdf#page=6",
    ],
  ],
  [
    "FDSCTE-BSF",
    [
      121,
      2022,
      ["FDSCTE"],
      false,
      "https://cfaes.osu.edu/academics/department-food-science-and-technology-fst/major/food-science-and-technology-bs",
    ],
  ],
  [
    "HRTCROP-BS",
    [
      121,
      2026,
      ["HCS"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/CFAES%20-%20Proposal%20to%20change%20the%20name%20of%20the%20Sustainable%20Plant%20Systems%20undergraduate%20major.pdf#page=2",
    ],
  ],
  [
    "PLNTPTH-BS",
    [
      121,
      2022,
      ["PLNTPTH", "ENTMLGY"],
      false,
      "https://cfaes.osu.edu/academics/department-plant-pathology/major/plant-pathology-bs",
    ],
  ],
  [
    "PGM-BS",
    [
      121,
      2022,
      ["HCS"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/CFAES%20-%20Proposal%20to%20revise%20the%20Professional%20Golf%20Management%20BS%20AGR.pdf#page=6",
    ],
  ],
  [
    "SUSTPLT-BS",
    [
      121,
      2022,
      ["HCS"],
      true,
      "https://oaa.osu.edu/sites/default/files/documents/Information%20item%20for%20CAA_%20Corrected%20Update%20to%20the%20Sustainable%20Plant%20Systems%20-%20AGR%20BS%20AGR.pdf#page=3",
    ],
  ],
]);

export function departmentSurveys(code: string) {
  const departments =
    code === "ANIMSC-BS" ? ["ANIMSCI"] : (agriculture.get(code)?.[2] ?? []);
  return new Set(departments.map((d) => d + " 1100"));
}
export function agricultureTarget(
  code: string,
  year: number,
  audit?: string,
): DegreeTarget | undefined {
  const sheet = agriculture.get(code);
  if (
    !sheet ||
    year < sheet[1] ||
    (audit && !/^(?:AU|SP|SU)202[2-6]$/.test(audit))
  )
    return;
  const [hours, , , verified, source] = sheet;
  const legacy =
    code === "SUSTPLT-BS" && (!audit || audit === "AU2026") && year >= 2026;
  if (legacy || !verified)
    return {
      hours,
      source,
      verified: false,
      notes: legacy
        ? "The former Sustainable Plant Systems program was renamed in Autumn 2026. Check the applicable audit before using this 121-credit estimate."
        : "Earlier curriculum sheets list 121 credits. Verify the current total and both Survey components with your department.",
      notesZh: legacy
        ? "该专业自 2026 秋起更名。121 学分来自旧版方案，请核对适用的专业名称与审核版本。"
        : "旧版培养方案列出 121 学分。请向院系确认现行总量及两部分导论课要求。",
    };
  return {
    hours,
    source,
    verified,
    notes:
      "The program sheet includes the college and department Survey components. Confirm track, minor and internship rules before choosing electives.",
    notesZh:
      "专业学分表已含学院和系两部分导论课。选课前请核对方向、辅修和实习要求。",
  };
}
