import {
  rule,
  declaration,
  transfers,
  directory,
  type EntryRule,
} from "./college-entry-rules.ts";

const admissions = "https://gpadmissions.osu.edu/programs/program.aspx?prog=";
const hrs = "https://hrs.osu.edu/academics/undergraduate-programs/";
const radiology = hrs + "radiologic-science-and-therapy/admissions-details";
const laboratory = hrs + "medical-laboratory-science/admissions-details";

function hrsEntry(code: string, regional: boolean) {
  if (code === "RADDCP-BS")
    return [
      rule(
        "radiology-completion",
        radiology,
        "AS to BS completion",
        "放射科学专升本",
        "For autumn admission, apply by January 31 with a certificate or associate degree and ARRT, NMTCB or ARDMS certification.",
        "秋季入读须在 1 月 31 日前申请。须已有证书或副学士学位，并获 ARRT、NMTCB 或 ARDMS 认证。",
      ),
    ];
  if (code === "MLTMLS-BS")
    return [
      rule(
        "mlt",
        laboratory,
        "MLT to MLS pathway",
        "MLT 转 MLS 衔接",
        "Apply for the term in which you will start MEDLBS courses. Autumn is recommended because of the sequence. This track offers no summer MEDLBS classes.",
        "按开始修 MEDLBS 课程的学期提交申请。因课程顺序，建议秋季开始，此路径暑期不开 MEDLBS 课程。",
      ),
    ];
  const notes: EntryRule[] = [];
  if (code === "RADSCI-BS")
    notes.push(
      rule(
        "radiology",
        radiology,
        "Imaging or therapy application",
        "影像或放疗方向申请",
        "For autumn entry, submit the application including 8 hours of clinical observation in the selected specialty by January 31. Check the program’s documentation form.",
        "秋季入读须在 1 月 31 日前提交申请及所选方向的 8 小时临床观摩证明。请核对项目指定表格。",
      ),
    );
  if (code === "HSPROG-BS")
    notes.push(
      rule(
        "health-sciences",
        hrs + "health-sciences/traditional-program-admissions",
        "In-person Health Sciences deadlines",
        "线下健康科学申请截止日",
        "Apply by October 1 for spring, February 1 for summer or May 1 for autumn (priority January 31). International deadlines are one month earlier. A 2.50 cumulative GPA is required.",
        "春季、夏季、秋季入读分别于 10 月 1 日、2 月 1 日、5 月 1 日截止（秋季优先截止日为 1 月 31 日）。国际生截止日提前一个月，累计 GPA 须达 2.50。",
      ),
    );
  if (code === "HIMS-BS")
    notes.push(
      rule(
        "hims",
        directory + "76",
        "Health Information Management and Systems",
        "健康信息管理与系统",
        "Apply online by January 31. Competitive applicants are invited to interview. Finish prerequisites at C− or higher by the end of the summer before professional courses begin.",
        "须在 1 月 31 日前网申，入围者会获邀面试。专业课程开始前的暑期结束前须完成先修课，成绩至少 C−。",
      ),
    );
  if (code === "RESPTHR-BS")
    notes.push(
      rule(
        "respiratory",
        hrs + "respiratory-therapy/admissions-details",
        "Respiratory Therapy application",
        "呼吸治疗申请",
        "College applicants apply by January 31 and report completed, current and planned prerequisites. The admissions committee uses these to determine the start of the major sequence.",
        "大学在读申请人须在 1 月 31 日前申请，列出已修、在修和计划修读的先修课。录取委员会据此确定专业课程起始学期。",
      ),
    );
  if (code === "MEDLBS-BS")
    notes.push(
      rule(
        "laboratory",
        laboratory,
        "Medical Laboratory Science tracks",
        "医学检验科学方向",
        "Check the application and deadline for your specific track. Apply for the term you will start MEDLBS coursework. Plan around the lack of summer MEDLBS courses.",
        "请按具体方向核对申请和截止日，并按实际开始修读 MEDLBS 的学期申请。暑期不开 MEDLBS 课程。",
      ),
    );
  const general = rule(
    "hrs",
    "https://hrs.osu.edu/future-students/how-to-apply/undergraduate-students",
    "HRS secondary application",
    "健康与康复科学学院二次申请",
    "Regional students must start campus change with a regional advisor. Unless directly admitted, apply separately to the HRS program after most or all prerequisites and the required GPA. Interviews or observation may apply.",
    "分校生须与分校顾问启动转校区流程。除已直录者外，达到 GPA 要求并完成大部分或全部先修课后，须另行申请 HRS 专业。部分项目要求面试或观摩。",
  );
  const session = rule(
    "hrs-session",
    declaration,
    "Switching to an HRS pre-major in Columbus",
    "在 Columbus 转入 HRS 预专业",
    "OSU lists a 2.5 OSU GPA and a short online information session to declare an HRS pre-major. Follow the school’s instructions before booking major courses.",
    "OSU 列出的预专业申报步骤包括 OSU GPA 达 2.5 和完成简短的线上说明会。安排专业课前请核对学院流程。",
  );
  return [...notes, ...(regional ? [general, session] : [session, general])];
}

function nursingEntry(code: string) {
  switch (code) {
    case "NURSING-BS":
      return [
        rule(
          "pre-nursing",
          "https://nursing.osu.edu/academics/undergraduate/pre-nursing",
          "Traditional BSN priority consideration",
          "传统 BSN 优先审核",
          "The college lists 12 college credits and a 3.2 OSU GPA. EXP specifies 12 OSU credits for Columbus changes. Check transfer hours with advising. For priority, declare by the first Friday of spring. Regional students contact their local advisor.",
          "学院列出 12 个大学学分和 OSU GPA 3.2，EXP 对主校转入列出 12 个 OSU 学分。涉及转学分请核实。春季首个周五前申报可获优先审核，分校生联系当地顾问。",
        ),
        rule(
          "bsn",
          "https://nursing.osu.edu/degrees-programs/second-year-enrollment",
          "Autumn 2027 BSN second-year entry",
          "2027 年秋季 BSN 二年级录取",
          "Without direct admission, apply by February 1, 2027. Check the age rule, combined GPA of 3.2, 30 credits and seven prerequisites at C+ or above. Transcripts are due May 18. Transfer courses must be direct equivalents.",
          "未获直录者须于 2027 年 2 月 1 日前另行申请。请核对年龄要求、合并 GPA 3.2、30 学分及七门先修课至少 C+。成绩单 5 月 18 日截止，转学分必须直接等效。",
        ),
      ];
    case "RNNURS-BS":
      return [
        rule(
          "rn-bsn",
          transfers,
          "RN to BSN applicants",
          "RN 转 BSN 申请",
          "OSU lists a 2.0 GPA and an accredited associate degree in nursing for a direct application. Confirm licensure and program requirements separately.",
          "OSU 列出的直接申请条件包括 GPA 2.0 和获认证项目的护理副学士学位。另须核对执照和项目要求。",
        ),
      ];
    case "LPNNURS-BS":
      return [
        rule(
          "lpn",
          admissions + "0357",
          "LPN to BSN bridge",
          "LPN 转 BSN 衔接",
          "This pathway is for applicants who already hold an LPN license. Use the bridge program application.",
          "此路径针对已有 LPN 执照的申请人，请使用衔接项目申请入口。",
        ),
      ];
    case "ACCLNUR-BS":
      return [
        rule(
          "accelerated",
          admissions + "0356",
          "Accelerated BSN",
          "加速 BSN",
          "Use the Accelerated Option application. Check the prior degree, prerequisites and deadlines listed for this pathway.",
          "请使用加速项目申请入口，核对此路径要求的前置学位、先修课和截止日期。",
        ),
      ];
    default:
      return [];
  }
}

export function healthEntry(
  college: string,
  code: string,
  regional: boolean,
): EntryRule[] {
  switch (college) {
    case "Undergraduate Medicine":
      return code === "BIOMSCI-BS"
        ? [
            rule(
              "biomed",
              "https://medicine.osu.edu/education/undergraduate/biomedical-science/admissions/faqs",
              "Biomedical Science entry restriction",
              "生物医学科学转入限制",
              "Only incoming first-year students can apply through the separate Biomedical Science application. The four-year cohort accepts neither major changes nor transfers.",
              "仅限即将入学的大一新生另行申请。该项目按四年固定班级推进，不接收校内转专业或校外转学。",
            ),
          ]
        : [];
    case "Health & Rehabilitation Sci":
      return hrsEntry(code, regional);
    case "Nursing":
      return nursingEntry(code);
    case "Pharmacy":
      return [
        rule(
          "bsps",
          "https://pharmacy.osu.edu/education/undergraduate-programs/bachelor-science-pharmaceutical-sciences-bsps/admissions-1",
          "Transferring into Pharmaceutical Sciences",
          "转入药学科学 BSPS",
          "A 2.5 cumulative GPA applies to major changes, campus changes and external transfers into BSPS. Contact BSPS advising for the next steps and review posted transfer credit.",
          "校内转专业、转校区或外校转入 BSPS 均须累计 GPA 达 2.5。请联系 BSPS 顾问办理并核对转入学分。",
        ),
      ];
    case "Dental Hygiene":
      return code === "DNHBDCP-BS"
        ? [
            rule(
              "rdh",
              "https://online.osu.edu/frequently-asked-questions/how-long-does-the-ohio-states-online-rdh-to-bsdh-program-take-to-complete/",
              "RDH to BSDH completion",
              "RDH 转 BSDH 学位衔接",
              "Check Ohio State Online’s RDH to BSDH completion route and confirm your professional credentials before planning the remaining courses.",
              "请查看 OSU 在线 RDH 转 BSDH 衔接路径，确认专业资格后再安排余下课程。",
            ),
          ]
        : [
            rule(
              "dental",
              directory + "44",
              "Dental Hygiene professional application",
              "口腔卫生专业阶段申请",
              "Normally apply in sophomore autumn for junior autumn entry. Complete prerequisites, general education and at least 20 hours observing dental hygienists. Admission is competitive.",
              "通常在大二秋季另行申请，大三秋季进入专业。须完成先修课、通识课及至少 20 小时牙科卫生师工作观摩，择优录取。",
            ),
            rule(
              "dental-pre",
              declaration,
              "Changing to pre-Dental Hygiene in Columbus",
              "在 Columbus 转入口腔卫生预专业",
              "Earn at least 12 graded OSU hours and a 2.7 OSU GPA before switching to the pre-major.",
              "转入预专业前须取得至少 12 个 OSU 计分学分且 OSU GPA 达 2.7。",
            ),
          ];
    case "Public Health": {
      const campus = rule(
        "public-health-campus",
        "https://cph.osu.edu/students/undergraduate/student-handbook/admissions",
        "Public Health campus change and transfer",
        "公共卫生转校区与转学",
        "The handbook lists 30 OSU hours and 2.5 OSU GPA for a campus change, and PUBHLTH 2010 at C or higher for direct major entry. Transfer guidance differs from central admissions. Confirm major versus pre-major with CPH.",
        "学院手册列出转校区需 30 个 OSU 学分及 OSU GPA 2.5，直接进入专业还需 PUBHLTH 2010 达 C。外校转学说明与招生办口径有差异，请向学院确认正式专业或预专业身份。",
      );
      const current = rule(
        "public-health",
        "https://cph.osu.edu/future-students/undergraduate-admissions",
        "Changing to Public Health",
        "校内转入公共卫生",
        "Meet a CPH advisor. Changing directly requires 12 graded hours, a 2.5 GPA and C or better in PUBHLTH 2010. Students in good standing who fall short can enter the pre-major.",
        "请预约 CPH 顾问。直接转入须 12 个计分学分、GPA 2.5 及 PUBHLTH 2010 达 C。学业状态良好但未达标者可先进入预专业。",
      );
      return regional ? [campus, current] : [current, campus];
    }
    case "Social Work":
      return [
        ...(code === "SWKONL-BS"
          ? [
              rule(
                "social-online",
                "https://online.osu.edu/bachelors-degree/bs-social-work/",
                "Online Social Work entry",
                "在线社会工作专业申请",
                "Apply with at least 30 post-high-school hours and 2.0 cumulative GPA. External transfers must receive OSU admission before filing the BS SW Declaration Form.",
                "须有高中毕业后至少 30 学分及累计 GPA 2.0。外校转学生须先获 OSU 录取，才能交 BS SW 专业申报表。",
              ),
            ]
          : []),
        rule(
          "social-work",
          "https://csw.osu.edu/wp-content/uploads/2024/10/BSSW-Handbook-25.pdf",
          "Social Work declaration",
          "社会工作专业申报",
          "Confirm the declaration deadline with Social Work. Its BSSW handbook lists a 2.0 cumulative and 2.0 pre-major GPA, including SOCWORK 1100 or equivalent, 1120, 1130, 3301, sociology, psychology and writing requirements.",
          "请向学院核实申报截止日。BSSW 手册列出累计及预专业 GPA 均须达到 2.0，涉及 SOCWORK 1100 或等效课、1120、1130、3301，以及社会学、心理学与写作要求。",
        ),
      ];
    default:
      return [];
  }
}
