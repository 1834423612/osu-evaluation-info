import { rule, flight, transfers } from "./college-entry-rules.ts";

const enroll =
  "https://advising.engineering.osu.edu/enroll-engineering-program";
const admission =
  "https://advising.engineering.osu.edu/current-students/applying-your-major";
const knowlton = "https://knowlton.osu.edu/changing-your-major";

export function engineeringEntry(code: string, regional: boolean) {
  const cis = code === "CPTRINF-BA" || code === "CPTRINF-BS";
  const tech = code === "ENGTECH-BS";
  const limited = ["AEROENG-BS", "BIOMEDE-BS", "MECHENG-BS"].includes(code);
  const notes = [];
  if (tech)
    notes.push(
      rule(
        "bset",
        "https://undergrad.osu.edu/majors-and-academics/majors/detail/349",
        "Engineering Technology campuses",
        "工程技术开设校区",
        "Plan for Lima, Mansfield, Marion or Newark. OSU offers this degree only at these four regional campuses.",
        "请在 Lima、Mansfield、Marion 或 Newark 规划学业。OSU 只在这四个分校开设该学位。",
      ),
    );
  if (limited)
    notes.push(
      rule(
        "limited-requests",
        enroll,
        "Limited-capacity engineering requests",
        "工程限额专业申请",
        "For Request to Enroll, apply by May 1, no later than your second OSU spring. Regional applicants must also request the major on the campus change form and secure Columbus approval for summer or autumn. Both steps are required.",
        "走 Request to Enroll 流程时，须在 5 月 1 日前提交，最迟为在 OSU 的第二个春季学期。分校生还须在转校区申请中指定专业，并获批在夏季或秋季转到 Columbus。两项申请缺一不可。",
      ),
    );
  if (code === "BIOMEDE-BS")
    notes.push(
      rule(
        "bme-2027",
        enroll,
        "Already in pre-BME",
        "已在生物医学工程预专业",
        "Current BME pre-majors use Admission to Major in spring 2027. Check your cohort before filing a request.",
        "已在 BME 预专业的学生应于 2027 年春季走 Admission to Major 流程。申请前请核对自己的年级要求。",
      ),
    );
  if (cis || code === "CSENG-BS") {
    notes.push(
      rule(
        "computing",
        enroll,
        "Computer science entry route",
        "计算机专业申请路径",
        cis
          ? "Meet a CIS advisor before using Request to Enroll. Engineering Advising lists CIS on the form, while the department still describes pre-major restrictions. Confirm the route for your cohort."
          : "Engineering Advising lists CSE on Request to Enroll, while the department still describes pre-major restrictions. Confirm your route with a CSE advisor before changing programs.",
        cis
          ? "提交 Request to Enroll 前须先与 CIS 顾问面谈。工程学院列出了 CIS 申请路径，系里仍列有预专业限制。请确认自己年级适用的流程。"
          : "工程学院的 Request to Enroll 列有 CSE，系里仍列有预专业限制。转专业前请让 CSE 顾问确认适用流程。",
      ),
    );
    notes.push(
      rule(
        "cs-preadmission",
        "https://cse.osu.edu/undergraduate/admission-major",
        "CSE and CIS transfer review",
        "CSE 与 CIS 转学审核",
        "The department lists pre-major review at 30 or more post-high-school hours, 3.0 transfer GPA and MATH 1151 or higher. Below 30, first-year criteria apply. Verify direct admission with advising.",
        "系里列出的预专业审核条件为高中毕业后至少 30 学分、转学 GPA 达 3.0、MATH 1151 或更高课程。未满 30 学分按新生标准审核。能否直录请向顾问核实。",
      ),
    );
    notes.push(
      rule(
        "cs-major",
        admission,
        "If your cohort uses Admission to Major",
        "若适用 Admission to Major",
        "Computer science pre-majors need CSE 2221 at C− or higher. CIS requires Calculus I. CSE requires Calculus II and engineering fundamentals, with a timing exception for pre-CIS applicants.",
        "计算机预专业须在 CSE 2221 取得 C− 或以上。CIS 要求微积分 I，CSE 要求微积分 II 和工程基础课。预修 CIS 转申 CSE 时可按规定后补工程基础课。",
      ),
    );
  }
  if (regional && !limited && !tech && !cis && code !== "CSENG-BS")
    notes.push(
      rule(
        "open-engineering",
        enroll,
        "Open engineering majors on campus change",
        "转校区时申请非限额工程专业",
        "Indicate the open major on the campus change request. Engineering requires no separate Request to Enroll for this route.",
        "在转校区申请中注明非限额工程专业即可。此路径无需另交 Request to Enroll。",
      ),
    );
  if (code === "AVIATIO-BS") notes.push(flight);
  notes.push(
    rule(
      "engineering-request",
      enroll,
      "Current students using Request to Enroll",
      "校内 Request to Enroll 条件",
      "From outside Engineering/CIS, the request requires a 2.0 OSU GPA, 12 graded OSU hours excluding dual enrollment and Calculus I credit or enrollment at OSU in the first intended term. Engineering students may use Engineering Foundations I instead.",
      "从工程学院或 CIS 以外转入时，须有 OSU 累计 GPA 2.0、12 个 OSU 计分学分（不计高中双学分），并已取得微积分 I 学分或在转入首学期于 OSU 选修。工程学院在读生也可用工程基础 I 学分满足课程条件。",
    ),
  );
  if (!cis)
    notes.push(
      rule(
        "engineering-registration",
        enroll,
        "Access to ENGR courses",
        "工程基础课选课限制",
        "ENGR 1181, 1182, 1186, 1187 and 1188 require engineering enrollment. While your request is pending, join the waitlist. Admission and an available seat are both necessary.",
        "ENGR 1181、1182、1186、1187、1188 限工程项目学生选修。申请处理期间可先加入候补名单，获批且有空位后才能注册。",
      ),
    );
  if (limited)
    notes.push(
      rule(
        "engineering-major",
        admission,
        "If assigned to Admission to Major",
        "若适用 Admission to Major",
        "Review the required science and engineering courses, essays and cancellation deadline for your cohort. Only two reviewed attempts are allowed.",
        "请核对所属年级的理工科先修课、文书和撤回截止日。进入审核的申请最多两次。",
      ),
    );
  if (!cis && code !== "CSENG-BS")
    notes.push(
      rule(
        "engineering-transfer",
        transfers,
        "External engineering transfers",
        "从外校转入工程专业",
        "Admissions lists 30 transferable hours, 3.0 GPA and calculus for major review. Aerospace, biomedical and mechanical engineering start as pre-majors. Below 30 hours, first-year criteria apply. Verify the exact 30-hour boundary with Engineering.",
        "招生办列出 30 个可转学分、GPA 3.0 和微积分学分。航空航天、生物医学和机械工程先进入预专业。不足 30 学分按新生标准审核，恰好 30 学分请向工程学院核实。",
      ),
    );
  return notes;
}

export function architectureEntry(code: string, regional: boolean) {
  const city = code === "CRPLAN-BS";
  const notes = [];
  if (regional && !city)
    notes.push(
      rule(
        "knowlton-campus",
        "https://knowlton.osu.edu/campus-change",
        "Plan the summer studio sequence",
        "提前安排夏季基础课",
        "For a four-year path, Knowlton recommends moving in summer and earning B or higher in KNOW 2300 and 2310 before autumn. Eligible first-year majors can petition for an early spring move through a regional advisor.",
        "若计划四年毕业，学院建议夏季转校区，在秋季前修完 KNOW 2300 和 2310，两门均达 B。符合条件的大一专业生可通过分校顾问申请提前到春季转校区。",
      ),
    );
  notes.push(
    city
      ? rule(
          "planning-major",
          knowlton,
          "City and Regional Planning",
          "城市与区域规划",
          "Current OSU students in good standing with a cumulative GPA of 2.0 or higher can declare at any time.",
          "在 OSU 学业状态良好且累计 GPA 达 2.0 的在校生可随时申报此专业。",
        )
      : rule(
          "architecture",
          knowlton,
          "Competitive studio admission",
          "建筑设计课程申请",
          "Current students need a graded OSU semester, 3.0 GPA and KNOW 2300 and 2310 (in progress accepted). Apply online in spring and respond to the offer by email on time. Landscape Architecture also lists summer review. Allow at least three more years.",
          "校内申请须有一个 OSU 计分学期、GPA 3.0，已修或正在修 KNOW 2300 和 2310。春季在线申请，收到录取邮件后须按时回复。景观建筑还列有夏季审核。录取后至少再预留三年。",
        ),
  );
  notes.push(
    rule(
      "knowlton-transfer",
      transfers,
      "External transfers to Knowlton",
      "从外校转入 Knowlton",
      "With a 3.0 GPA and college algebra, transfers enter City and Regional Planning directly or Architecture and Landscape Architecture as pre-majors. Prior advanced study may qualify for portfolio review.",
      "GPA 3.0 且完成大学代数的转学生可直接进入城市与区域规划，或进入建筑、景观建筑预专业。已在外校深入修读相关课程者可咨询作品集审核途径。",
    ),
  );
  return notes;
}
