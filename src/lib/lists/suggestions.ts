import type { Locale } from "../i18n";

export type AudienceField = "major" | "career" | "year" | "term" | "session";
type Choice = readonly [en: string, zh: string, aliases?: string];
// Editorial suggestions, not an official program or degree inventory.
const majors: Choice[] = [
  ["Computer Science and Engineering", "计算机科学与工程", "CSE CS 计算机"],
  ["Information Systems", "信息系统", "IS MIS Fisher 商科"],
  ["Data Analytics", "数据分析", "DA"],
  ["Business Administration", "工商管理", "Fisher 商科"],
  ["Engineering", "工程学", "ENGR"],
  ["Mathematics", "数学", "MATH"],
  ["Statistics", "统计学", "STAT"],
  ["Accounting", "会计学", "ACCTMIS Fisher"],
  ["Finance", "金融学", "BUSFIN Fisher"],
  ["Marketing", "市场营销", "BUSML Fisher"],
  ["Economics", "经济学", "ECON"],
  ["Psychology", "心理学", "PSYCH"],
  ["Biology", "生物学", "BIO"],
  ["Chemistry", "化学", "CHEM"],
  ["Physics", "物理学"],
  ["Electrical and Computer Engineering", "电子与计算机工程", "ECE"],
  ["Mechanical Engineering", "机械工程", "MECHENG"],
  ["Civil Engineering", "土木工程", "CIVILEN"],
  ["Biomedical Engineering", "生物医学工程", "BME"],
  ["Aerospace Engineering", "航空航天工程", "AEROENG"],
  ["Computer and Information Science", "计算机与信息科学", "CIS"],
  ["Industrial and Systems Engineering", "工业与系统工程", "ISE"],
  ["Communication", "传播学", "COMM"],
  ["Design", "设计"],
  ["Architecture", "建筑学", "ARCH"],
  ["Art", "艺术"],
  ["Music", "音乐"],
  ["English", "英语"],
  ["History", "历史学"],
  ["Public Health", "公共卫生"],
  ["Education", "教育学"],
  ["Nursing", "护理学"],
  ["Exploration", "未定专业", "Undecided"],
];
const topics: Choice[] = [
  ["First year", "新生指南", "freshman 大一"],
  ["General education", "通识课", "GE"],
  ["Light workload", "轻松水课", "easy 水课"],
  ["Watch out", "避雷提醒", "caution"],
  ["Projects", "项目实践", "project"],
  ["Labs", "实验课", "laboratory"],
  ["Major core", "专业核心课", "必修"],
  ["Electives", "选修课"],
  ["Exam heavy", "考试多"],
  ["Few exams", "考试少"],
  ["Writing", "写作"],
  ["Presentations", "课堂展示"],
  ["Teamwork", "小组合作"],
  ["Independent study", "独立学习"],
  ["Online", "网课", "远程"],
  ["In person", "线下课"],
  ["Asynchronous", "异步课程"],
  ["Morning", "早八"],
  ["No early classes", "无早课"],
  ["Evening", "晚课"],
  ["Honors", "荣誉课程"],
  ["Research", "科研"],
  ["Internships", "实习"],
  ["Studios", "工作室"],
  ["Portfolio", "作品集"],
  ["Programming", "编程"],
  ["STEM", "理科基础"],
  ["Humanities", "人文"],
  ["Outdoors", "户外"],
  ["Prerequisites", "先修课"],
  ["Minor", "辅修"],
  ["Graduation", "毕业季"],
  ["Transfer", "转学生"],
  ["International", "国际学生"],
];
const presets: Record<Exclude<AudienceField, "term"> | "tags", Choice[]> = {
  major: majors,
  tags: topics,
  career: [
    ["Undergraduate", "本科", "UG undergrad"],
    ["Graduate", "研究生", "GR grad"],
    ["Master’s", "硕士", "Masters"],
    ["Doctoral", "博士", "PhD"],
    ["Professional", "专业学位"],
    ["Non-degree", "非学位"],
  ],
  year: [
    ["Year 1", "大一", "1 first freshman"],
    ["Year 2", "大二", "2 second sophomore"],
    ["Year 3", "大三", "3 third junior"],
    ["Year 4", "大四", "4 fourth senior"],
    ["Year 5+", "第五年及以上", "5"],
    ["First graduate year", "研一", "1"],
    ["Second graduate year", "研二", "2"],
    ["Final year", "毕业年级", "senior"],
  ],
  session: [
    ["Full term", "全学期", "semester"],
    ["7-week session 1", "前 7 周", "session 1"],
    ["7-week session 2", "后 7 周", "session 2"],
    ["12-week session", "12 周学段"],
    ["8-week session 1", "8 周学段 1"],
    ["8-week session 2", "8 周学段 2"],
    ["6-week session 1", "6 周学段 1"],
    ["6-week session 2", "6 周学段 2"],
    ["4-week session 1", "4 周学段 1"],
    ["4-week session 2", "4 周学段 2"],
    ["4-week session 3", "4 周学段 3"],
  ],
};
export function normalized(value: string) {
  return value.normalize("NFKC").trim().toLowerCase();
}
function terms(year: number) {
  return [year, year + 1, year + 2, year - 1].flatMap((y): Choice[] => [
    [`Autumn ${y}`, `${y} 秋季`, `AU${y} fall`],
    [`Spring ${y}`, `${y} 春季`, `SP${y}`],
    [`Summer ${y}`, `${y} 夏季`, `SU${y}`],
  ]);
}
export function suggestions(
  field: AudienceField | "tags",
  query: string,
  locale: Locale,
  year = new Date().getFullYear(),
) {
  const pool = field === "term" ? terms(year) : presets[field];
  const words = normalized(query).split(/\s+/);
  return pool
    .filter((row) =>
      words.every((word) => normalized(row.join(" ")).includes(word)),
    )
    .map(([en, zh]) => ({
      value: locale === "zh" ? zh : en,
      alt: locale === "zh" ? en : zh,
    }));
}
