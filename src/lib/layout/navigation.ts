/** A single ordering for the header links, menus and current-page indicator. */
export const navigationItems = [
  {
    group: "explore",
    page: "explore",
    href: "/",
    icon: "lucide:search",
    title: ["Course search", "课程搜索"],
    detail: ["Classes, syllabi and ratings", "开课、教学大纲与评分"],
  },
  {
    group: "explore",
    page: "lists",
    href: "/lists",
    icon: "lucide:library-big",
    title: ["Course lists", "推荐课单"],
    detail: ["Major plans and community picks", "专业方案、社区推荐与自建课单"],
  },
  {
    group: "explore",
    page: "popular",
    href: "/popular",
    icon: "lucide:trending-up",
    title: ["Discover courses", "发现好课"],
    detail: [
      "Popular courses, sections and instructors",
      "热门课程、班次与教师",
    ],
  },
  {
    group: "explore",
    page: "rmp",
    href: "/rmp",
    icon: "lucide:message-square",
    title: ["RMP faculty library", "RMP 教师库"],
    detail: ["Teacher profiles and course reviews", "教师档案与课程评价"],
  },
  {
    group: "explore",
    page: "updates",
    href: "/updates",
    icon: "lucide:history",
    title: ["Course updates", "课程更新"],
    detail: ["New offerings and catalog changes", "新增开课与目录变化"],
  },
  {
    group: "explore",
    page: "ssle",
    href: "/ssle",
    icon: "lucide:clipboard-list",
    title: ["SSLE dates & classes", "SSLE 日程与班次"],
    detail: [
      "Course evaluation dates and participation",
      "评教开放时间与参与班次",
    ],
  },
  {
    group: "study",
    page: "timetable",
    href: "/timetable",
    icon: "lucide:calendar-clock",
    title: ["Class schedule", "我的课程表"],
    detail: ["Weekly class times and locations", "每周上课时间与地点"],
  },
  {
    group: "study",
    page: "calendar",
    href: "/calendar",
    icon: "lucide:calendar-days",
    title: ["My calendars", "我的日程"],
    detail: ["Events, assignments and subscriptions", "活动、作业与日历订阅"],
  },
  {
    group: "study",
    page: "planning",
    href: "/planning",
    icon: "lucide:book-open",
    title: ["Semester planning", "学期规划"],
    detail: [
      "Plan semesters and track degree progress",
      "编排学期与查看毕业进度",
    ],
  },
  {
    group: "study",
    page: "gpa",
    href: "/gpa",
    icon: "lucide:calculator",
    title: ["GPA calculator", "GPA 计算器"],
    detail: ["Estimate GPA from grades and credits", "按成绩和学分估算 GPA"],
  },
  {
    group: "saved",
    page: "saved",
    href: "/saved",
    icon: "lucide:bookmark",
    title: ["My saved items", "我的收藏"],
    detail: [
      "Courses, sections, teachers and syllabi",
      "课程、班次、教师与大纲",
    ],
  },
  {
    group: "saved",
    page: "share",
    href: "/share",
    icon: "lucide:link",
    title: ["Open a share code", "打开分享码"],
    detail: ["Preview and save a shared collection", "预览并转存收藏清单"],
  },
  {
    group: "saved",
    page: "transfer",
    href: "/transfer",
    icon: "lucide:arrow-right-left",
    title: ["Temporary transfer", "临时转存"],
    detail: ["Move saved items between devices", "跨设备发送、接收与管理收藏"],
  },
  {
    group: "personal",
    page: "account",
    href: "/account",
    icon: "lucide:user-round",
    title: ["Account & devices", "账号与设备"],
    detail: ["Sign in to sync your favorites", "登录后同步你的收藏"],
  },
  {
    group: "personal",
    page: "history",
    href: "/history",
    icon: "lucide:history",
    title: ["Recent activity", "最近记录"],
    detail: ["Searches and courses viewed", "搜索与浏览过的课程"],
  },
  {
    group: "guides",
    page: "reference",
    href: "/reference",
    icon: "lucide:library",
    title: ["OSU field guide", "OSU 课程说明"],
    detail: ["Class formats and rating scales", "授课方式、班次与评价量表"],
  },
  {
    group: "guides",
    page: "methodology",
    href: "/methodology",
    icon: "lucide:file-chart-column",
    title: ["Behind the data", "数据与方法"],
    detail: ["Sources, matching and calculations", "数据来源、匹配与计算"],
  },
  {
    group: "guides",
    page: "feedback",
    href: "/feedback",
    icon: "lucide:send",
    title: ["Send feedback", "网站反馈"],
    detail: ["Suggest a feature or report an issue", "建议新功能或报告问题"],
  },
  {
    group: "guides",
    page: "diagnostics",
    href: "/diagnostics",
    icon: "lucide:activity",
    title: ["Browser diagnostics", "浏览器诊断"],
    detail: ["Device checks and report preview", "设备检测与报告预览"],
  },
] as const;

export type NavigationItem = (typeof navigationItems)[number];
export type NavigationPage = NavigationItem["page"];
export type NavigationGroup = NavigationItem["group"];

export function navigationPage(path: string, fallback?: NavigationPage) {
  const root = "/" + path.split("/")[1];
  if (root === "/admin") return undefined;
  return navigationItems.find((item) => item.href === root)?.page ?? fallback;
}

export function navigationGroup(
  page: NavigationPage | undefined,
  directLinks: number,
) {
  if (
    (page === "planning" && directLinks >= 1) ||
    (page === "calendar" && directLinks >= 2)
  )
    return undefined;
  return navigationItems.find((item) => item.page === page)?.group;
}
