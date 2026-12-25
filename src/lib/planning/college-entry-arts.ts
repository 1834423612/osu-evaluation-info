import {
  rule,
  declaration,
  directory,
  flight,
  transfers,
} from "./college-entry-rules.ts";
import { engineeringEntry } from "./college-entry-engineering.ts";

export function artsEntry(code: string, regional: boolean) {
  switch (code) {
    case "CPTRINF-BA":
    case "CPTRINF-BS":
      return engineeringEntry(code, regional);
    case "AIRTRAN-BA":
      return [flight];
    case "PSYCH-BA":
    case "PSYCH-BS":
      return [
        rule(
          "psychology",
          "https://psychology.osu.edu/undergraduate/academic-advising/declare-major",
          "Psychology declaration",
          "申报心理学",
          "Email Psychology advising for Carmen access. Complete the module, score 100% on the five-question quiz, fill out the survey and meet an advisor to declare.",
          "请发邮件给心理学顾问申请 Carmen 权限。完成模块并在五题测验中取得 100%，再填问卷并与顾问面谈申报。",
        ),
      ];
    case "COMM-BA":
    case "JOURNAL-BA":
      return [
        rule(
          "communication",
          "https://comm.osu.edu/undergraduate/pre-major/declaring",
          "Communication and journalism pre-majors",
          "传播学与新闻学预专业",
          "Current students must complete the Carmen Major Information Session to switch to the pre-major. For 2026–27, earn C− or higher in COMM 1100 and 1101 and submit the Major & Specialization Application. Transfer equivalents must post by the deadline.",
          "在校生须完成 Carmen 专业说明模块才能转入预专业。2026–27 学年要求 COMM 1100 和 1101 均达 C−，另交专业及方向申请。转入等效学分须在截止前入账。",
        ),
      ];
    case "MATH-BS":
    case "IMME-BS":
    case "ACTSCI-BS":
      return [
        rule(
          "math-declare",
          "https://math.osu.edu/undergrad/future-students/current-osu",
          "Changing to a mathematics program",
          "转入数学系项目",
          "Complete the relevant Carmen information session, quizzes and surveys before booking a declaration appointment. For IMME, book with an IMME advisor.",
          "预约申报前须完成对应方向的 Carmen 说明模块、测验和问卷。数学与英语综合专业（IMME）请约 IMME 顾问。",
        ),
        ...(code === "ACTSCI-BS"
          ? [
              rule(
                "actuarial",
                "https://math.osu.edu/undergrad/current-majors/actsci/pre-major",
                "From pre-actuarial science to the major",
                "精算预专业转正",
                "Email your advising report to the advisor. You need a 3.0 OSU GPA and either B− or higher at OSU in MATH 4530, STAT 4201 or MATH 5530H, or an official SOA/CAS preliminary exam pass letter.",
                "请将学业报告发给顾问。须有 OSU GPA 3.0，另须在 OSU 修读 MATH 4530、STAT 4201 或 MATH 5530H 并达 B−，或提交 SOA/CAS 初级考试通过证明。",
              ),
            ]
          : []),
      ];
    case "NEURO-BS":
      return [
        rule(
          "neuro-declare",
          "https://neurosciencemajor.osu.edu/advising/declare",
          "Declaring neuroscience",
          "申报神经科学",
          "Register for and attend a neuroscience declaration session to start the process.",
          "须先报名并参加神经科学专业申报说明会。",
        ),
        rule(
          "neuro-major",
          directory + "271",
          "Neuroscience pre-major milestones",
          "神经科学预专业转正",
          "Meet the advisor’s deadline, usually three semesters. Earn 24 credits including 12 graded OSU hours, a 3.0 GPA and B or higher in both introductory neuroscience courses.",
          "须在顾问规定的期限内（通常三个学期）修满 24 学分，其中 12 学分为 OSU 计分课。GPA 须达 3.0，两门神经科学导论均须达 B。",
        ),
      ];
    case "DATA-BS":
      return [
        rule(
          "data-analytics",
          "https://data-analytics.osu.edu/major/apply",
          "Data Analytics application",
          "数据分析专业申请",
          "Current students apply with a cover letter and résumé by Feb 1 for summer, June 1 for autumn or Sept 15 for spring. Finish the prior term with C− or better at OSU in CSE 2221 or higher and a listed math or statistics course.",
          "仅限在校生申请，须交申请信和简历。夏季、秋季、春季入读分别于 2 月 1 日、6 月 1 日、9 月 15 日截止。上学期结束前须在 OSU 修完 CSE 2221 或更高课程及指定数学或统计课，均达 C−。",
        ),
      ];
    case "INTSTD-BA":
    case "INTSTD-BS":
      return [
        rule(
          "international",
          directory + "90",
          "International Studies declaration",
          "申报国际研究",
          "Meet a program advisor to declare. If OSU admitted you as a pre-major, confirm your status and specialization at the appointment.",
          "请与项目顾问面谈申报。如果入学时属于预专业，请在面谈时核实当前专业状态和方向。",
        ),
      ];
    case "MVNGIMG-BA":
      return [
        rule(
          "moving-image",
          "https://theatreandfilm.osu.edu/film-ohio-state-frequently-asked-questions",
          "Moving-Image Production starts in autumn",
          "动态影像制作从秋季起修",
          "Even after a campus or major change, begin MVNGIMG 2201 in autumn, then 2202 in spring. Take FILMSTD 2270 and submit a portfolio at year end. Allow three more years after admission.",
          "转校区、转专业后也须从秋季 MVNGIMG 2201 起修，再于春季修 2202。另修 FILMSTD 2270，学年末提交作品集。录取后再预留三年。",
        ),
      ];
    case "INDDSN-BSD":
    case "VSLDSN-BSD":
    case "INTDSN-BSD":
    case "XMDDSN-BSD":
      return [
        rule(
          "design",
          "https://design.osu.edu/undergrad/apply",
          "Design Foundations Petition",
          "设计基础阶段申请",
          "Major changers and regional students outside Newark must submit the Design Foundations Petition for consideration. Plan to start in Columbus or Newark. Apply for the major during spring Foundations. External transfers should check advanced entry.",
          "转专业学生和 Newark 以外的分校生须提交 Design Foundations Petition。基础阶段在 Columbus 或 Newark 开始，春季再申请正式专业。外校转学生可咨询能否直接进入高年级。",
        ),
      ];
    case "ART-BFA":
      return [
        rule(
          "art-bfa",
          "https://art.osu.edu/ugrad-studies/portfolio",
          "BFA portfolio review",
          "美术学士作品集审核",
          "Prepare the portfolio and packet including the application, written statement, advising report and program plan.",
          "须准备作品集，并提交申请表、书面陈述、学业报告和专业规划。",
        ),
      ];
    case "ARTEDU-BAE":
      return [
        rule(
          "art-education",
          directory + "18",
          "Art Education portfolio review",
          "艺术教育作品集审核",
          "Apply in sophomore spring after Digital Artmaking (B) and first-year composition (C). The licensure route requires a 3.0 GPA and the informal route 2.5.",
          "大二春季申请。数字艺术创作最低 B，大一写作最低 C。教师资格方向 GPA 至少 3.0，非正式教育方向至少 2.5。",
        ),
      ];
    case "DANCE-BFA":
      return [
        rule(
          "dance",
          "https://dance.osu.edu/prospective-students/apply-bfa",
          "Dance BFA audition",
          "舞蹈专业试演",
          "Use the department’s Dance audition application and check audition dates. Current OSU students changing majors can skip the university application.",
          "须另提交舞蹈系试演申请并核对试演日期。OSU 在校生转专业无需重交大学入学申请。",
        ),
      ];
    case "COMP-BM":
    case "JAZZSTD-BM":
    case "MUSEDU-BME":
    case "MUSIC-BA":
    case "MUSIC-BS":
    case "PERFORM-BM":
      return [
        rule(
          "music",
          "https://music.osu.edu/future/admissions/faq",
          "Switching to music",
          "转入音乐专业",
          "Current students apply through Acceptd and must pass an audition. For spring admission, choose the first December audition date.",
          "在校生须通过 Acceptd 申请并通过试演。申请春季入读须选择 12 月的首个试演日。",
        ),
      ];
    case "THEATRE-BA":
    case "HISTART-BA":
      return [
        rule(
          "arts-transfer",
          transfers,
          "External transfers to Theatre or History of Art",
          "外校转入戏剧或艺术史",
          "Meet with a program advisor to establish your major after admission.",
          "录取后须与专业顾问面谈确定专业。",
        ),
      ];
    default:
      return [
        rule(
          "asc",
          declaration,
          "Declaring an Arts and Sciences major",
          "申报文理学院专业",
          "Most Columbus majors accept declarations through department advising. Check the directory for a required session, application or pre-major before scheduling upper-level courses.",
          "Columbus 的多数文理专业可向系里顾问申报。安排高年级课程前，请查目录确认是否需要说明会、另行申请或先进入预专业。",
        ),
      ];
  }
}
