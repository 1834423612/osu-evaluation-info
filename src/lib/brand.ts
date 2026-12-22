/** Shared identity for the app shell, browser metadata, and install manifest. */
export const brand = {
  name: "WahO!",
  names: { en: "WahO!", zh: "蛙O！" },
  slogan: {
    en: ["Hop into better classes.", "Leap toward your degree."],
    zh: ["选课不迷路，", "毕业有蛙助。"],
  },
  context: {
    en: "OHIO STATE · COURSES & PROFESSOR RATINGS",
    zh: "OHIO STATE · 课程与教授评价",
  },
  title: "WahO! | OSU Course Atlas",
  description:
    "Explore Ohio State courses, schedules, and professor evaluations. Hop into better classes and leap toward your degree with WahO!",
  themeColor: "#BA0C2F",
  backgroundColor: "#FAF8F6",
  links: {
    repository: "https://github.com/1834423612/osu-evaluation-info",
    mainBranch: "https://github.com/1834423612/osu-evaluation-info/tree/master",
    author: "https://github.com/1834423612",
    website: "https://www.kjch.net",
  },
  assets: {
    portrait: "/brand/mascot/portrait.webp",
    mascot: "/brand/mascot/full.webp",
    expressions: {
      salute: "/brand/mascot/expressions/salute.webp",
      "belly-laugh": "/brand/mascot/expressions/belly-laugh.webp",
      "pointing-laugh": "/brand/mascot/expressions/pointing-laugh.webp",
      "tired-typing": "/brand/mascot/expressions/tired-typing.webp",
    },
    social: "/brand/social/og-image.png",
    icons: {
      app192: "/brand/icons/app-192.png",
      app512: "/brand/icons/app-512.png",
      maskable192: "/brand/icons/maskable-192.png",
      maskable512: "/brand/icons/maskable-512.png",
    },
  },
} as const;

export type MascotExpression =
  "thinking" | keyof typeof brand.assets.expressions;

export function localizedDocumentTitle(locale: "en" | "zh", pathname: string) {
  if (pathname === "/timetable" || pathname.startsWith("/timetable/"))
    return `${locale === "zh" ? "我的课程表" : "Class schedule"} · ${brand.names[locale]}`;
  if (pathname === "/gpa")
    return `${locale === "zh" ? "GPA 计算器" : "GPA calculator"} · ${brand.names[locale]}`;
  if (pathname === "/ssle")
    return `${locale === "zh" ? "SSLE 日程与班次" : "SSLE dates & classes"} · ${brand.names[locale]}`;
  if (pathname === "/calendar")
    return `${locale === "zh" ? "我的日程" : "My calendars"} · ${locale === "zh" ? "蛙O！" : brand.names.en}`;
  if (pathname === "/planning") {
    const home = locale === "zh" ? "蛙O！ | OSU 课程信息汇总" : brand.title;
    return `${locale === "zh" ? "学期规划" : "Schedule planning"} · ${home}`;
  }
  const communityPages: Record<string, [string, string]> = {
    "/lists": ["Course lists", "推荐课单"],
    "/feedback": ["Send feedback", "网站反馈"],
    "/admin/feedback": ["Feedback inbox", "反馈收件箱"],
    "/admin/community": ["Review comments", "评论管理"],
  };
  const page =
    communityPages[pathname.startsWith("/lists/") ? "/lists" : pathname];
  if (page) return page[locale === "zh" ? 1 : 0] + " · " + brand.names[locale];
  const section =
    pathname === "/diagnostics"
      ? locale === "en"
        ? "Browser diagnostics"
        : "浏览器诊断"
      : pathname === "/admin/statistics"
        ? locale === "en"
          ? "Site statistics"
          : "网站统计"
        : pathname === "/popular"
          ? locale === "en"
            ? "Discover courses"
            : "发现好课"
          : pathname.startsWith("/transfer")
            ? locale === "en"
              ? "Temporary transfer"
              : "临时转存"
            : pathname.startsWith("/share")
              ? locale === "zh"
                ? "分享的收藏"
                : "Shared collection"
              : pathname === "/account"
                ? locale === "zh"
                  ? "账号与设备"
                  : "Account & devices"
                : pathname === "/history"
                  ? locale === "zh"
                    ? "最近记录"
                    : "Recent activity"
                  : pathname === "/updates"
                    ? locale === "zh"
                      ? "课程更新"
                      : "Course updates"
                    : pathname.startsWith("/rmp")
                      ? locale === "zh"
                        ? "RMP 教师库"
                        : "RMP faculty library"
                      : pathname.startsWith("/saved")
                        ? locale === "zh"
                          ? "收藏"
                          : "Saved courses"
                        : pathname.startsWith("/methodology")
                          ? locale === "zh"
                            ? "数据与方法"
                            : "Behind the data"
                          : pathname.startsWith("/reference")
                            ? locale === "zh"
                              ? "OSU 课程说明"
                              : "OSU field guide"
                            : null;
  const home = locale === "zh" ? "蛙O！ | OSU 课程信息汇总" : brand.title;
  return section ? `${section} · ${home}` : home;
}
