export const transferSources = {
  equivalencies:
    "https://fisher.osu.edu/undergraduate/advising/business-course-transfer-credit",
  process:
    "https://registrar.osu.edu/student-hub/transfer-credit/transfer-course-equivalency-information/",
  search: "https://www.transferology.com/",
};
const schools = {
  Lakeland: {
    name: "Lakeland Community College",
    policy:
      "https://www.lakelandcc.edu/web/about/distance-learning-types-of-elearning",
    schedule: "https://lkn.lakelandcc.edu/internet/academics/schedule/",
  },
  CSU: {
    name: "Cleveland State University",
    policy: "https://www.csuohio.edu/center-for-elearning/elearning-policies",
    schedule: "https://campusnet.csuohio.edu/guest/search_guest.jsp",
  },
  "Tri-C": {
    name: "Cuyahoga Community College",
    policy:
      "https://banstup.tri-c.edu/StudentRegistrationSsb/ssb/term/termSelection?mode=search",
    schedule:
      "https://banstup.tri-c.edu/StudentRegistrationSsb/ssb/searchResults/getClassDetails",
  },
  CSCC: {
    name: "Columbus State Community College",
    policy: "https://www.cscc.edu/academics/courses/",
    schedule: "https://web.cscc.edu/sectionlisting/",
  },
};

type School = keyof typeof schools;
type GuideSchool = School | "Sinclair" | "Owens";
const searches: Record<GuideSchool, string> = {
  Lakeland: schools.Lakeland.schedule,
  CSU: schools.CSU.schedule,
  "Tri-C": schools["Tri-C"].policy,
  CSCC: schools.CSCC.schedule,
  Sinclair: "https://regportal.sinclair.edu/",
  Owens: "https://code.owens.edu/class_search.php",
};
// Keep the published scope of each match. In particular, 1110 and 1430
// have no decimal suffix in the guide. Do not infer a match for ECO 2180.
const guides: Record<string, Partial<Record<GuideSchool, string>>> = {
  "ACCTMIS 2200": {
    CSU: "ACT 221",
    "Tri-C": "ACCT 1311",
    CSCC: "ACCT 1211",
    Lakeland: "ACCT 1100",
    Sinclair: "ACCT 1210",
    Owens: "ACC 101",
  },
  "ACCTMIS 2300": {
    CSU: "ACT 222",
    "Tri-C": "ACCT 1341",
    CSCC: "ACCT 1212",
    Lakeland: "ACCT 1200",
    Sinclair: "ACCT 1220",
    Owens: "ACCT 102",
  },
  "ECON 2001.01": {
    CSU: "ECN 202",
    "Tri-C": "ECON 2000",
    CSCC: "ECON 2200",
    Lakeland: "ECON 2600",
    Owens: "ECO 201",
  },
  "ECON 2002.01": {
    CSU: "ECN 201",
    "Tri-C": "ECON 2010",
    CSCC: "ECON 2201",
    Lakeland: "ECON 2500",
    Sinclair: "ECO 2160",
    Owens: "ECO 202",
  },
  "BUSML 3250": {
    "Tri-C": "MARK 2010",
    CSCC: "MARK 1110",
    Lakeland: "BUSM 2500",
    Sinclair: "MRK 2101",
  },
  "STAT 1430": {
    CSU: "BUS 201",
    "Tri-C": "MATH 1490",
    CSCC: "STATS 2430",
    Lakeland: "MATH 2130",
    Sinclair: "MAT 2170",
  },
  "ENGLISH 1110": {
    CSU: "ENG 100 / 101",
    "Tri-C": "ENG 1010",
    CSCC: "ENGL 1100",
    Lakeland: "ENGL 1110 / 1111",
    Sinclair: "ENG 1101",
  },
  "MATH 1131": {
    "Tri-C": "MATH 1480",
    CSCC: "MATH 1131",
    Sinclair: "MAT 2160",
    Owens: "MTH 178",
  },
  "MATH 1151": {
    CSU: "MTH 181 + 182",
    "Tri-C": "MATH 1610",
    CSCC: "MATH 1151",
    Lakeland: "MATH 2400 + 2500",
    Sinclair: "MAT 2270",
    Owens: "MTH 180",
  },
};
export function transferGuide(code: string) {
  const target = ["ENGLISH 1110.01", "STAT 1430.01"].includes(code)
    ? code.slice(0, -3)
    : code;
  if (!Object.hasOwn(guides, target)) return [];
  return Object.entries(guides[target]).map(([school, course]) => ({
    school,
    course,
    target,
    url: searches[school as GuideSchool],
  }));
}
type Mode = "online" | "draft" | "verify" | "campus";
type Section = [School, string, string, string, string, Mode, string?, string?];
// Course equivalency and section modality have independent sources.
// Dates, restriction notes and section numbers are snapshots, never live seats.
const sections: Record<string, Section[]> = {
  "STAT 1430.01": [
    [
      "Lakeland",
      "MATH 2130",
      "1274",
      "40084",
      "06/07–08/01",
      "online",
      "MATH 1040, 1050, 1600 or higher",
      "MATH 1040、1050、1600 或更高",
    ],
    ["Tri-C", "MATH 1490", "1272", "11462", "01/11–03/07", "verify"],
  ],
  "ENGLISH 1110.01": [
    [
      "Lakeland",
      "ENGL 1110",
      "1274",
      "40070 / 40074",
      "06/07–08/01",
      "online",
      "Placement test",
      "写作分级考试",
    ],
    [
      "Lakeland",
      "ENGL 1111",
      "1274",
      "40187",
      "05/17–08/01",
      "online",
      "ENGL 0111 (SC) or placement test",
      "ENGL 0111 达到 SC 或通过分级",
    ],
  ],
  "ACCTMIS 2300": [
    [
      "Lakeland",
      "ACCT 1200",
      "1274",
      "40209",
      "06/07–08/01",
      "online",
      "ACCT 1100",
    ],
    ["CSU", "ACT 222", "1274", "1481", "06/26–08/06", "online", "ACT 221"],
    [
      "Tri-C",
      "ACCT 1341",
      "1274",
      "50944",
      "05/24–08/01",
      "draft",
      "ACCT 1311",
    ],
    [
      "CSCC",
      "ACCT 1212",
      "1272",
      "B07 / B09",
      "",
      "campus",
      "On-campus assessment",
      "须到校考试",
    ],
  ],
  "ACCTMIS 2200": [
    ["Lakeland", "ACCT 1100", "1274", "40002", "06/07–08/01", "online"],
    ["CSU", "ACT 221", "1274", "1296", "05/15–06/25", "online"],
    ["Tri-C", "ACCT 1311", "1272", "11440", "01/11–05/09", "verify"],
    ["CSCC", "ACCT 1211", "1272", "W11 / W18 / W23 / W24", "", "online"],
  ],
  "ECON 2002.01": [
    ["Lakeland", "ECON 2500", "1274", "40260", "06/07–08/01", "online"],
    ["CSU", "ECN 201", "1274", "1028", "05/15–06/25", "online"],
    [
      "Tri-C",
      "ECON 2010",
      "1274",
      "50935",
      "05/24–08/01",
      "draft",
      "Check math placement",
      "核对数学分级",
    ],
    ["CSCC", "ECON 2201", "1272", "W03 / W04 / W05", "01/18–05/15", "online"],
  ],
  "ECON 2001.01": [
    ["Lakeland", "ECON 2600", "1274", "40261", "06/07–08/01", "online"],
    ["CSU", "ECN 202", "1274", "1354", "06/26–08/06", "online"],
    ["Tri-C", "ECON 2000", "1272", "11486", "01/25–05/09", "verify"],
    ["CSCC", "ECON 2200", "1272", "W06–W12", "01/18–05/15", "online"],
  ],
  "BUSML 3250": [
    [
      "Lakeland",
      "BUSM 2500",
      "1274",
      "40025",
      "06/07–08/01",
      "online",
      "BUSM 1300 + ECON 2600",
    ],
    [
      "Tri-C",
      "MARK 2010",
      "1274",
      "50290",
      "05/24–08/01",
      "draft",
      "BADM 1020 + ECON 2000",
    ],
    [
      "CSCC",
      "MARK 1110",
      "1272",
      "",
      "",
      "campus",
      "Schedule lists MKTG 1110. Verify the code.",
      "课表写作 MKTG 1110，须核对代码。",
    ],
  ],
};

export function transferOptions(target: string, term: string) {
  const rows = Object.hasOwn(sections, target) ? sections[target] : [];
  return rows
    .map(([school, course, observed, section, dates, mode, note, noteZh]) => {
      const { name, policy, schedule } = schools[school];
      let url: string = schedule;
      if (school === "Lakeland")
        url += "?show=1&term_code=202740&subj_code=" + course.split(" ")[0];
      if (school === "Tri-C")
        url +=
          "?term=" +
          (observed === "1274" ? "202750" : "202710") +
          "&courseReferenceNumber=" +
          section;
      return {
        school,
        course,
        name,
        hostHours:
          school === "Lakeland"
            ? ["ACCT 1100", "ENGL 1111", "MATH 2130"].includes(course)
              ? 4
              : 3
            : undefined,
        url,
        policy,
        observed,
        section,
        dates,
        mode,
        note,
        noteZh: noteZh ?? note,
        sameTerm: term === observed,
      };
    })
    .sort(
      (a, b) =>
        Number(b.sameTerm) - Number(a.sameTerm) ||
        Number(b.mode === "online") - Number(a.mode === "online"),
    );
}
