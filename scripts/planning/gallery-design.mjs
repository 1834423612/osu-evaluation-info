// Choices are authored against the Columbus AU26 entry cohort, not permutations.
// Term numbers are SIS codes. An earlier summer always uses same-season evidence.
export const majors = {
  FINANCE: "金融学",
  PSYCH: "心理学",
  MARKETG: "市场营销",
  BIOLOGY: "生物学",
  HSPROG: "健康科学",
  COMM: "传播学",
  CSENG: "计算机科学与工程",
  ACCTING: "会计学",
  MECHENG: "机械工程",
  POLSCI: "政治学",
  NEURO: "神经科学",
  ECENG: "电气与计算机工程",
  NURSING: "护理学",
  CHEMENG: "化学工程",
  ECON: "经济学",
  CRIMINO: "犯罪学与刑事司法",
  SOCWORK: "社会工作",
  SPRTIND: "体育产业",
  CPTRINF: "计算机与信息科学",
  ANIMSC: "动物科学",
  ENGLISH: "英语",
  ENVSCI: "环境科学",
  MATH: "数学",
  LOGMGMT: "物流管理",
  HUMDFS: "人类发展与家庭科学",
  INFOSYS: "信息系统",
  INDENG: "工业与系统工程",
  BIOCHEM: "生物化学",
  INTSTD: "国际研究",
  HISTORY: "历史学",
};

// Reference plan IDs are scoped to the pinned reference edition. Exclude
// proposals, quarter examples, older GE systems and unrelated tracks.
export const examples = {
  BIOCHEM: "33c30a9",
  CHEMENG: "ba45229",
  COMM: "ee421bc",
  CPTRINF: "b2311ac",
  CSENG: "d2bbd9c",
  ECENG: "2a0f057",
  ENVSCI: "2f11998",
  HSPROG: "47f8d0d",
  HUMDFS: "2011deb",
  INDENG: "5dfb61c",
  MATH: "885a627",
  MECHENG: "211e5ca",
  NURSING: "56d8aea",
  SPRTIND: "ff08ef5",
};

// Equal-hour, same-attribute options only for deliberately selected GE slots.
// Never infer that another class in a subject can replace a major requirement.
export const choices = [
  {
    targets: ["HISTORY 2003"],
    tags: ["CIV", "F4"],
    candidates: [
      "CIVICLL 2120",
      "CLAS 2207",
      "AFAMAST 2006",
      "PHILOS 2490",
      "NELC 2111",
    ],
  },
  {
    targets: ["ARTEDUC 1600", "MUSIC 2252", "THEATRE 2100"],
    tags: ["F3"],
    candidates: [
      "ARTEDUC 1600",
      "ART 2100",
      "THEATRE 2100",
      "CLAS 2220",
      "MUSIC 2252",
    ],
  },
  {
    targets: ["ESHESA 2577"],
    tags: ["F7"],
    candidates: ["ANTHROP 1101", "AFAMAST 2275", "ESPHE 3206", "CRPLAN 3510"],
  },
];

const history = "HISTORY 2003",
  writing = "ENGLISH 1110.01",
  diversity = "WGSST 1110";
const relax = (code, term, along, zh, theme = "light") => ({
  theme,
  title: "More time for " + along,
  titleZh: "给" + zh + "腾出时间",
  moves: { [code]: term },
  note:
    "Take " +
    code +
    " in a short summer session so it no longer competes with " +
    along +
    ". Check session dates before committing to work.",
  noteZh:
    "暑期单修 " +
    code +
    "，减少与" +
    zh +
    "同学期的任务。短学期进度快，安排工作前先核对起止日期。",
});

const byMajor = {
  PSYCH: [
    relax("SOCIOL 1101", "1274", "PSYCH 2300", "研究方法课"),
    {
      theme: "math",
      title: "Precalculus before calculus",
      titleZh: "先补微积分预备课",
      add: { "MATH 1150": "1268" },
      moves: { "MATH 1151": "1272", "BIOLOGY 1101": "1274" },
      note: "For placement M. Earn at least C− in 1150 before 1151. Use the M placement route to PSYCH 2220. Reserve a summer for the biology lab before year two.",
      noteZh:
        "适合数学分级 M。先在 1150 取得至少 C−，再修 1151。PSYCH 2220 按分级 M 路径核对资格，大一暑期留给生物实验。",
    },
    relax("PSYCH 3312", "1274", "PSYCH 3321", "心理学统计进阶课", "science"),
    relax("COMM 3620", "1284", "a junior fall job", "大三秋季兼职", "work"),
  ],
  BIOLOGY: [
    {
      theme: "science",
      title: "One lab sequence at entry",
      titleZh: "第一学期只开一条实验课线",
      moves: {
        "BIOLOGY 1113.01": "1272",
        "BIOLOGY 1114.01": "1274",
        "PSYCH 1100": "1268",
      },
      due: { "BIOLOGY 1114.01": "1274" },
      note: "Start chemistry in autumn. Take Biology I alongside Chemistry II in spring, then Biology II in summer before 3501. Confirm lab space and grades before committing.",
      noteZh:
        "秋季先学化学，春季生物一与化学二同修，暑期完成生物二再进 3501。提前确认暑期实验名额和出分时间。",
    },
    relax(
      "PSYCH 1100",
      "1274",
      "CHEM 1220 and first-year writing",
      "普化二和大一写作",
      "writing",
    ),
    relax(diversity, "1274", "organic chemistry", "有机化学"),
  ],
  HSPROG: [
    relax("ARTEDUC 1600", "1274", "college algebra", "大学代数", "math"),
    relax(
      "SOCIOL 1101",
      "1274",
      "microbiology and writing",
      "微生物与写作",
      "science",
    ),
    relax(
      "SOCIOL 3306",
      "1294",
      "senior health science courses",
      "大四健康科学课程",
      "work",
    ),
  ],
  COMM: [
    relax("SOCIOL 1101", "1274", "COMM 2321", "策略传播写作"),
    relax(diversity, "1274", "COMM 3163", "传播行业研究方法", "math"),
    relax(
      "ENGLISH 3304",
      "1284",
      "strategic message design",
      "传播信息设计",
      "writing",
    ),
  ],
  CSENG: [
    relax(
      "MATH 2568",
      "1274",
      "discrete math and statistics",
      "离散数学与统计",
      "math",
    ),
    relax(
      "ANTHROP 2200",
      "1284",
      "databases and proofs",
      "数据库与数学证明",
      "science",
    ),
    relax(writing, "1274", "systems programming", "系统编程", "writing"),
    {
      theme: "light",
      title: "Protect two software-heavy terms",
      titleZh: "连续两个学期减轻编程压力",
      moves: { "SOCIOL 1101": "1274", [diversity]: "1284" },
      note: "Keep 2231 → 2421 → 3901 on schedule. Move one GE from each sophomore term, leaving the final summer open for an internship.",
      noteZh:
        "保留 2231 → 2421 → 3901 的顺序。大二秋春各移出一门通识课，保留大三暑期实习窗口。",
    },
  ],
  MECHENG: [
    {
      ...relax(
        "PHYSICS 1251",
        "1274",
        "multivariable calculus",
        "多元微积分",
        "science",
      ),
      moves: { "PHYSICS 1251": "1274", "ARTEDUC 1600": "1278" },
    },
    relax(
      writing,
      "1274",
      "MATH 1172 and statics",
      "工程数学与静力学",
      "writing",
    ),
    relax(
      "PSYCH 1100",
      "1284",
      "the first capstone",
      "毕业设计第一阶段",
      "work",
    ),
    relax("ARTEDUC 1600", "1284", "the junior lab term", "大三实验学期"),
  ],
  POLSCI: [
    relax(diversity, "1274", "POLITSC 3549", "政治学调查研究", "writing"),
    relax("ECON 2001.01", "1274", "political analysis", "政治分析", "math"),
    relax(
      "SOCIOL 3302",
      "1284",
      "a senior fall internship",
      "大四秋季实习",
      "work",
    ),
  ],
  NEURO: [
    {
      ...relax(
        "MATH 1151",
        "1274",
        "organic chemistry and biology",
        "有机化学与生物",
        "math",
      ),
      moves: { "MATH 1151": "1274", [diversity]: "1278" },
    },
    relax(
      "PSYCH 2220",
      "1274",
      "CHEM 2520 and its lab",
      "有机化学二与实验",
      "science",
    ),
    relax(diversity, "1284", "senior applications", "大四申请季", "work"),
  ],
  ECENG: [
    relax(writing, "1274", "MATH 1172", "工程数学", "writing"),
    relax(
      "PHILOS 1332",
      "1274",
      "design and circuits",
      "工程设计与电路",
      "history",
    ),
    relax(diversity, "1284", "junior labs", "大三实验课"),
  ],
  NURSING: [
    relax(
      "ARTEDUC 1600",
      "1274",
      "the second clinical term",
      "第二学期临床训练",
      "work",
    ),
    relax("GEOG 2400.02", "1284", "junior clinicals", "大三临床训练"),
  ],
  CHEMENG: [
    relax(writing, "1274", "calculus and chemistry", "微积分与化学", "writing"),
    relax(
      diversity,
      "1284",
      "the junior lab sequence",
      "大三实验课",
      "science",
    ),
    relax(
      "ARTEDUC 1600",
      "1284",
      "senior chemical engineering courses",
      "大四化工课程",
      "work",
    ),
  ],
  ECON: [
    relax(
      "MATH 2568",
      "1274",
      "intermediate macroeconomics",
      "中级宏观经济学",
      "math",
    ),
    relax(
      "ECON 2367.02",
      "1274",
      "French and linear algebra",
      "法语与线性代数",
      "writing",
    ),
    relax("SOCIOL 3460", "1284", "econometrics", "计量经济学"),
  ],
  CRIMINO: [
    relax(
      "PSYCH 1100",
      "1274",
      "criminology methods",
      "犯罪学研究方法",
      "math",
    ),
    relax("COMM 2110", "1274", "sociology statistics", "社会学统计", "writing"),
    relax(
      "ENGLISH 3304",
      "1284",
      "the senior internship search",
      "大四实习求职",
      "work",
    ),
  ],
  SOCWORK: [
    relax(
      "COMM 2110",
      "1274",
      "first-year social work courses",
      "大一社工课",
      "writing",
    ),
    relax("PSYCH 3550", "1274", "statistics", "统计课", "math"),
  ],
  SPRTIND: [
    relax("ARTEDUC 1600", "1274", "accounting", "会计基础", "math"),
    relax(
      "COMM 3444",
      "1284",
      "sport law and economics",
      "体育法与经济学",
      "work",
    ),
  ],
  CPTRINF: [
    {
      ...relax(
        "PHYSICS 1250",
        "1274",
        "systems and algorithms",
        "系统与算法",
        "science",
      ),
      moves: { "PHYSICS 1250": "1274", [diversity]: "1282" },
    },
    relax(diversity, "1284", "language implementation", "编程语言实现", "work"),
    relax("PSYCH 1100", "1274", "CSE 2331", "算法分析", "math"),
  ],
  ANIMSC: [
    relax("ARTEDUC 1600", "1274", "biology lab", "生物实验", "science"),
    relax("AEDECON 2001", "1274", "sophomore science", "大二理科课", "math"),
  ],
  ENGLISH: [
    relax("HISTART 2002", "1274", "literary analysis", "文学分析", "writing"),
    relax("COMM 3440", "1284", "the junior reading list", "大三阅读任务"),
  ],
  ENVSCI: [
    relax(
      "ENR 3300",
      "1274",
      "biology and natural resources",
      "生物和自然资源课",
      "science",
    ),
    relax(
      "ARTEDUC 1600",
      "1284",
      "senior GIS projects",
      "大四地理信息系统项目",
      "work",
    ),
  ],
  MATH: [
    {
      ...relax(
        "ECON 2001.01",
        "1274",
        "calculus and physics",
        "微积分与物理",
        "math",
      ),
      moves: { "ECON 2001.01": "1274", [diversity]: "1284" },
    },
    relax(diversity, "1274", "linear algebra", "线性代数"),
    relax("GEOG 2400.02", "1284", "abstract algebra", "抽象代数", "work"),
  ],
  HUMDFS: [
    relax("PSYCH 1100", "1274", "first-year writing", "大一写作", "writing"),
    relax("SOCWORK 2110", "1284", "senior projects", "大四项目", "work"),
  ],
  INDENG: [
    relax(
      "MATH 2568",
      "1274",
      "statistics and mechanics",
      "统计与力学",
      "math",
    ),
    relax(
      "PHILOS 1332",
      "1284",
      "chemistry and engineering",
      "化学与工程课",
      "science",
    ),
    relax(
      "THEATRE 2100",
      "1284",
      "senior systems work",
      "大四系统项目",
      "work",
    ),
  ],
  BIOCHEM: [
    relax(
      "PSYCH 1100",
      "1274",
      "the organic chemistry lab",
      "有机化学实验",
      "science",
    ),
    relax(
      diversity,
      "1284",
      "the last microbiology course",
      "最后一门微生物课",
      "work",
    ),
  ],
  INTSTD: [
    relax(
      diversity,
      "1274",
      "French and international studies",
      "大二法语和国际研究课",
      "writing",
    ),
    relax("ENGLISH 3304", "1284", "senior applications", "大四申请季", "work"),
  ],
  HISTORY: [
    relax(
      "HISTART 2002",
      "1274",
      "constitutional history",
      "美国宪法史",
      "writing",
    ),
    relax(diversity, "1274", "the survey sequence", "历史概论"),
    relax(
      "ENGLISH 3304",
      "1284",
      "upper-level history courses",
      "高阶历史课",
      "work",
    ),
  ],
};

function business(info) {
  return [
    info
      ? {
          theme: "math",
          title: "Algebra before computing",
          titleZh: "先补代数，再进入计算课程",
          add: { "MATH 1150": "1268" },
          moves: {
            "MATH 1151": "1272",
            "CSE 2111": "1272",
            "STAT 1430.01": "1278",
            "BUSOBA 2320": "1282",
            "ECON 2002.01": "1268",
            "ACCTMIS 2300": "1274",
            "BUSMHR 2292": "1274",
            "BUSML 3250": "1284",
            "ENGLISH 3305": "1288",
          },
          due: { "MATH 1151": "1272" },
          note: "Start at placement M. Earn C− or better in 1150, then at least C in calculus. Check permission for 2111 before moving it. Keep 2366 before databases. The price is two busy summers.",
          noteZh:
            "从分级 M 的 1150 起步，至少 C− 再进微积分，微积分需 C。先确认 2111 资格，保留 2366 在数据库之前。代价是两个暑期都有课。",
        }
      : {
          theme: "math",
          title: "Algebra before business calculus",
          titleZh: "先补代数，再修商科微积分",
          add: { "MATH 1148": "1268" },
          moves: {
            "MATH 1131": "1272",
            "CSE 2111": "1272",
            "STAT 1430.01": "1278",
            "BUSOBA 2320": "1282",
            [history]: "1268",
            "ANTHROP 2200": "1274",
          },
          due: { "MATH 1131": "1272" },
          note: "For students placed into 1148, earn C− or better before 1131 and at least C in calculus. Statistics moves to year two, then 2320. Ask Fisher whether prep hours count and confirm direct admission.",
          noteZh:
            "适合分级可修 1148 的学生。至少 C− 再修 1131，微积分需 C。统计顺延到大二，再上 2320。先确认 Fisher 录取及预备课的学分适用性。",
        },
    {
      theme: "writing",
      title: "A semester before composition",
      titleZh: "给英语写作留一个学期准备",
      moves: { [writing]: "1272", "BUSMHR 2292": "1274" },
      note: "Use autumn for writing support. Take 1110.01 after placement clearance, then 2292 after the writing grade posts. If another language course is required, add it with an advisor.",
      noteZh:
        "秋季先利用写作辅导，分级达标再上春季 1110.01，出分后暑期修 2292。分级要求的额外语言课须跟顾问另排。",
    },
    info
      ? relax(
          "ARTEDUC 1600",
          "1284",
          "databases and information systems",
          "数据库与信息系统基础",
          "light",
        )
      : {
          ...relax(
            "ANTHROP 2200",
            "1274",
            "business finance",
            "商科金融与运营",
            "science",
          ),
          title: "Biological anthropology in summer",
          titleZh: "生物人类学单独放暑期",
        },
    ...(!info
      ? [
          {
            theme: "light",
            title: "Split the analytics and marketing load",
            titleZh: "把分析课与营销课分开",
            moves: { "BUSML 3250": "1274", "ARTEDUC 1600": "1284" },
            note: "Take marketing on its own after macro and micro. Keep 2320 and 2321 together in autumn, then move the arts requirement out of the first year of specialization. Keep the last summer free.",
            noteZh:
              "宏观和微观之后单修营销，让大二秋季专注 2320、2321。再把艺术通识移出专业方向第一年，大三暑期留给实习。",
          },
        ]
      : []),
    {
      theme: "transfer",
      title: "Summer managerial accounting",
      titleZh: "暑期外修管理会计",
      moves: { "ACCTMIS 2300": "1274" },
      transfer: { target: "ACCTMIS 2300", fallback: "1278" },
      note: "Finish 2200 and microeconomics first. If approval or the final transcript is late, use the original Autumn 2027 OSU slot and recheck finance prerequisites.",
      noteZh:
        "先完成 2200 和微观经济学。如批复或正式成绩单延误，恢复 2027 秋季 OSU 原课位，并复核金融课先修。",
    },
    {
      theme: "transfer",
      id: "macro",
      title: "Summer macroeconomics",
      titleZh: "暑期外修宏观经济学",
      moves: { "ECON 2002.01": "1274" },
      transfer: { target: "ECON 2002.01", fallback: "1272" },
      note: "Confirm the visiting course before dropping spring macro. Delayed credit can block autumn 2321 and 3380. If the grade deadline is too tight, keep the spring slot.",
      noteZh:
        "放弃春季原课前确认外修资格。延迟入账会影响秋季 2321 与 3380。若出分赶不上选课，就保留春季原课。",
    },
    {
      theme: "transfer",
      id: "financial",
      title: "Summer financial accounting",
      titleZh: "暑期外修财务会计",
      moves: { "ACCTMIS 2200": "1274" },
      transfer: { target: "ACCTMIS 2200", fallback: "1272" },
      note: "Take micro first. Ask when the grade will post before committing. Keep spring 2200 if there is any doubt about the fall 2300 enrollment deadline.",
      noteZh:
        "先修微观经济学。外修前确认出分时间，若可能影响秋季 2300 的选课，就保留春季 2200。",
    },
    {
      theme: "transfer",
      id: "statistics",
      title: "Online business statistics after calculus",
      titleZh: "微积分后暑期在线修商科统计",
      moves: { "STAT 1430.01": "1274" },
      transfer: {
        target: "STAT 1430.01",
        fallback: "1272",
        referenceTerm: "1272",
      },
      note: "Finish calculus first. Fisher lists STAT 1430 without a suffix. Verify 1430.01 and the 2320 deadline in writing before giving up spring statistics. The OSU comparison is for spring only.",
      noteZh:
        "先通过微积分。Fisher 对照表只列 STAT 1430，放弃春季原课前须书面确认能否计为 1430.01 并赶上 2320 选课。OSU 目标课只参考春季记录。",
    },
    {
      theme: "transfer",
      id: "marketing",
      title: "Summer marketing principles",
      titleZh: "暑期外修市场营销原理",
      moves: { "BUSML 3250": info ? "1284" : "1274" },
      transfer: { target: "BUSML 3250", fallback: info ? "1288" : "1278" },
      note: "Finish both economics courses first. Confirm the business core substitution and minimum grade before using this for advanced marketing. Hold the OSU fall slot as a fallback.",
      noteZh:
        "先修完两门经济学。确认商科核心课抵免与最低成绩要求后再用作营销高阶课先修，预留秋季原校课位。",
    },
    info
      ? relax("COMM 2540", "1284", "senior recruiting", "大四秋招", "work")
      : {
          theme: "work",
          title: "Keep the last summer free",
          titleZh: "大三暑期留给实习",
          moves: { "ARTEDUC 1600": "1284", "BUSML 3380": "1274" },
          note: "Move two early requirements to the first two summers. Leave the last summer open and lighten the start of upper-level business coursework.",
          noteZh:
            "把两门课分到前两个暑期，减轻高年级商科开课时的压力，大三暑期整段留空。",
        },
  ];
}

export function designs(base) {
  const key = base.code.split("-")[0];
  const result = [
    {
      theme: "standard",
      title: "Four-year plan",
      titleZh: "四年基准课单",
      moves: {},
      note: base.track,
      noteZh: base.trackZh,
    },
    ...(base.college === "Business"
      ? business(key === "INFOSYS")
      : byMajor[key]),
  ];
  if (["POLSCI", "MATH", "INDENG"].includes(key))
    result.push({
      theme: "transfer",
      title: "Summer microeconomics",
      titleZh: "暑期外修微观经济学",
      moves: {
        "ECON 2001.01": "1274",
        ...(key === "POLSCI" ? { "COMM 3440": "1284" } : {}),
      },
      transfer: {
        target: "ECON 2001.01",
        fallback: key === "MATH" ? "1272" : "1282",
      },
      note: "Use the Fisher equivalency guide only as a starting point. Ask your own college to approve how the credit applies before leaving the OSU section. Confirm the next economics course separately.",
      noteZh:
        "Fisher 对照表只作查课线索。先向本学院确认抵免用途，再决定是否保留 OSU 班次，另核后续经济学课的先修。",
    });
  // Keep the first-year gate in programs where writing is needed before summer.
  const writingContext = {
    PSYCH: ["calculus and psychology", "微积分与心理学"],
    BIOLOGY: ["chemistry and biology labs", "化学与生物实验"],
    ECON: ["calculus and microeconomics", "微积分与微观经济学"],
    CPTRINF: ["programming and calculus", "编程与微积分"],
    ANIMSC: ["biology and general chemistry", "生物与普化"],
    ENVSCI: ["chemistry and biology", "化学与生物学"],
    MATH: ["calculus and physics", "微积分与物理"],
    INDENG: ["engineering and calculus", "工程基础与微积分"],
    BIOCHEM: ["first-year science", "大一理科课程"],
    INTSTD: ["French and international studies", "法语与国际研究"],
    CRIMINO: ["the first sociology courses", "社会学入门课"],
    POLSCI: ["first-year political science", "大一政治学课程"],
  }[key];
  if (writingContext)
    result.push({
      theme: "transfer",
      id: "composition",
      title: "Online summer composition",
      titleZh: "暑期在线修大学写作",
      moves: { [writing]: "1274" },
      transfer: {
        target: writing,
        fallback: base.terms[0].includes(writing) ? "1268" : "1272",
      },
      note:
        "Separate essay deadlines from " +
        writingContext[0] +
        ". Confirm placement, first-year deadlines and GE writing credit before changing the OSU term. Fisher lists 1110 without a suffix. Get approval for 1110.01 and later prerequisites. Avoid the short session if you need more time for revision.",
      noteZh:
        "错开" +
        writingContext[1] +
        "和论文截止时间。先核对分级、大一完成期限及通识写作要求。Fisher 只列 1110，须确认能否抵 1110.01 并满足后续先修。若需要较长的修改周期，宜保留原学期。",
    });
  const h = base.terms.findIndex((t) => t.includes(history));
  if (h >= 0 && base.units[h].reduce((a, b) => a + b, 0) >= 15)
    result.push({
      theme: "history",
      title: "Focus on civic literacy",
      titleZh: "单独安排公民素养课",
      moves: { [history]: h < 4 ? "1274" : h < 6 ? "1284" : "1294" },
      note: "Read the primary sources and prepare for the required final separately from a full semester. A summer class is compressed. Stay with the regular term if you need a slower reading pace.",
      noteZh:
        "单独留出时间读史料、准备必须通过的期末考试。暑期节奏较快，需要更长阅读周期时宜保留常规学期。",
    });
  return result.map((v) => ({ id: v.theme, ...v }));
}
