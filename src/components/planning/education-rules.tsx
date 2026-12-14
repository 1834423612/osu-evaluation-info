import type { Locale } from "@/lib/i18n";
import type { EducationIndex, Scope } from "@/lib/planning/education-model";

const zh: Record<string, string> = {
  F1: "写作与信息素养",
  F2: "数学、定量推理或数据分析",
  F3: "文学、视觉与表演艺术",
  F4: "历史与文化研究",
  F5: "自然科学",
  F6: "社会与行为科学",
  F7: "种族、族裔与性别多样性",
  F8: "世界语言（学院要求）",
  T1: "多元公正世界中的公民身份",
  T2: "生活环境",
  T3: "健康与福祉",
  T4: "可持续发展",
  T5: "迁移、流动与不流动",
  T6: "数字、自然与心智",
  T7: "起源与演化",
  T8: "传统、文化与变迁",
  S1: "入门研讨课",
  S2: "反思研讨课",
  CIV: "美国公民素养",
  H1: "海外与跨文化学习",
  H2: "跨学科协作教学",
  H3: "研究与创意探索",
  H4: "服务学习",
};
export function categoryLabel(
  c: EducationIndex["categories"][number],
  locale: Locale,
) {
  return (
    c.id +
    " · " +
    (locale === "zh" ? zh[c.id] : c.label.replace(/^GEN[^:]*: /, ""))
  );
}
export function termLabel(code: string, locale: Locale) {
  const year = "20" + code.slice(1, 3);
  return locale === "zh"
    ? year +
        " 年" +
        (code.endsWith("2") ? "春季" : code.endsWith("4") ? "夏季" : "秋季")
    : (code.endsWith("2")
        ? "Spring "
        : code.endsWith("4")
          ? "Summer "
          : "Autumn ") + year;
}
export function Source({
  href,
  children,
}: {
  href: string | null;
  children: React.ReactNode;
}) {
  return href ? (
    <a
      href={href}
      className="text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-current"
      target="_blank"
      rel="noreferrer"
    >
      {children}
      <span aria-hidden> ↗</span>
    </a>
  ) : (
    <span>{children}</span>
  );
}

// Bilingual reading guide for the pinned release. Keep applicability, grading
// exceptions and timing visible instead of evaluating the student's degree.
export function EducationRules({
  index,
  scope,
  category,
  locale,
}: {
  index: EducationIndex;
  scope: Scope;
  category: string;
  locale: Locale;
}) {
  const t = (en: string, cn: string) => (locale === "zh" ? cn : en);
  const find = (id: string) => index.rules.find((r) => r.id === id);
  const list = index.lists.find((l) => l.scope === scope);
  const civic = category === "CIV";
  const seminars = find("GEN.bookends")?.criteria;
  const entry = find(scope)?.criteria?.entry;
  const grading = find(scope + ".grading")?.criteria;
  const themeLimit = find(scope + ".sharing")?.criteria?.majorThemeLimit;
  const calculus = find("BS.calculus")?.criteria?.calculus;
  const guide =
    category === "F8"
      ? t(
          "World languages are college-specific. A language name alone does not identify an approved course.",
          "世界语言要求因学院而异。语言名称不能直接对应获批课程。",
        )
      : category === "F5"
        ? t(
            "Confirm the lab or approved standalone route. A lecture tag alone does not establish lab completion.",
            "请核对指定实验课或获批的独立课程路径。讲座课标签不能证明已完成实验要求。",
          )
        : civic
          ? t(
              "Check graduation from Spring 2030, the final exam and degree-specific overlap. Autumn 2026 entry affects tracking. ASC BA has a separate foundation rule.",
              "请核对 2030 年春季起毕业的适用条件、期末考试和学位的重复计入规则。2026 年秋季入学影响记录方式，文理学院 BA 另有基础课程要求。",
            )
          : category.startsWith("T")
            ? t(
                "Check T1 plus another theme. Each needs an approved single route or a same-theme pair from different subject areas.",
                "核对 T1 和另一主题。每个主题需选择获批的单课路径，或同主题、不同学科的课程组合。",
              )
            : category.startsWith("S")
              ? t(
                  "Check the opening and closing seminars. The integrated transfer route requires separate eligibility review.",
                  "核对入门与反思研讨课。转学生合并路径需另行确认资格。",
                )
              : category.startsWith("H")
                ? t(
                    "A high-impact practice tag does not establish single-course theme approval.",
                    "高影响力实践标签不能单独证明一门课可满足整个主题。",
                  )
                : t(
                    "The new GE has seven foundation areas (F1–F7). Verify your cohort and major restrictions.",
                    "新版通识包含 F1–F7 七个基础领域。请核对适用年级及专业限制。",
                  );
  return (
    <div className="space-y-2 border-l-2 border-[#85b9ae] bg-[#f1f8f6] px-3 py-2.5 text-control leading-relaxed text-[#214941]">
      <p>{guide}</p>
      {list && (
        <p>
          {t("Arts and Sciences only", "仅适用于文理学院")} · {list.edition} ·{" "}
          {locale === "en"
            ? list.audience
            : scope === "BA"
              ? "文学学士及新闻学文学学士"
              : scope === "BS"
                ? "理学学士，含大气科学和地理信息科学"
                : "艺术专业学位 BAE、BFA、BM、BME、BSD，需核对方向"}{" "}
          · <Source href={list.url}>{t("Degree guide", "学位指南")}</Source>
        </p>
      )}
      <details>
        <summary className="w-fit cursor-pointer py-1 font-semibold">
          {t("Which rules apply?", "怎样核对适用规则？")}
        </summary>
        <ul className="mt-1 grid list-disc gap-2 pl-4">
          <li>
            {t(
              "Check the GE system for your entry term, especially before Autumn 2022. Transfer credentials, accreditation and petitions may change the route. Confirm embedded writing, data and technology requirements in your major.",
              "先核对入学学期适用的通识体系，尤其是 2022 年秋季以前入学者。转学资历、专业认证及申请特例可能影响路径。另请核对专业内的写作、数据和技术素养要求。",
            )}{" "}
            <Source href={find("GEN")?.url ?? null}>
              {t("University guidance", "校级指南")}
            </Source>
          </li>
          <li>
            {t(
              "Check one course in each F1–F7 area and two themes including T1. Major overlap requires permission.",
              "请核对 F1–F7 各一门，以及包含 T1 的两个主题。与专业课程重复计入需获准。",
            )}
          </li>
          {seminars?.seminars && (
            <li>
              {t("Standard seminars", "常规研讨课")} ·{" "}
              {seminars.seminars.join(" + ")}.{" "}
              {t(
                "Check transfer eligibility separately",
                "转学生需另行核对适用资格",
              )}{" "}
              · {seminars.transfer}
            </li>
          )}
          {entry && (
            <li>
              {t("Check regular OSU entry from ", "核对常规入学时间是否自 ")}
              {termLabel(entry, locale)}
              {t(" and any cohort exceptions.", " 起，并确认年级特例。")}
            </li>
          )}
          {grading?.grade && (
            <li>
              {t("Printed minimum grade", "指南所列最低成绩")} · {grading.grade}{" "}
              ·{" "}
              {t(
                "Check transfer exceptions and mandatory S/U grading for ",
                "需核对转学例外及以下课程的强制 S/U 评分规则 ",
              )}
              {grading.gradingExceptions?.join(", ")}
            </li>
          )}
          {themeLimit !== undefined && (
            <li>
              {t(
                "Theme courses shared with the major, subject to approval",
                "经批准可与专业重复计入的主题课上限",
              )}{" "}
              ≤ {themeLimit} · {t("At most one per theme", "每个主题最多一门")}
            </li>
          )}
          {scope !== "UG" && (
            <li>
              {t(
                "ASC guidance also restricts grades, overlap and sequences. Check grading exceptions and department approval with your advisor.",
                "文理学院另有限制成绩、重复计入和课程顺序的规定。请与学业顾问核对评分例外和院系批准情况。",
              )}{" "}
              <Source href={find("ASC")?.url ?? null}>
                {t("ASC requirements", "文理学院要求")}
              </Source>
            </li>
          )}
          {scope === "BS" && (
            <li>
              {t(
                "Verify a separate calculus choice and placement. F2 alone does not establish the BS requirement.",
                "请另行确认微积分选项及分级资格，只有 F2 标签不能证明符合理学学士要求。",
              )}{" "}
              {calculus
                ?.map((pair) => pair.join(" + "))
                .join(t(" or ", " 或 "))}
            </li>
          )}
          {(scope === "BA" || scope === "BS") && (
            <li>
              {t(
                "Check language study through 1103 or documented proficiency.",
                "核对达到 1103 的语言学习经历或有证明的同等能力。",
              )}
            </li>
          )}
          {scope === "PPA" && (
            <li>
              {t(
                "Check program-specific language and degree exceptions, especially Voice and Music History.",
                "请核对专业方向的语言和学位例外，尤其是声乐与音乐史。",
              )}
            </li>
          )}
          {civic &&
            index.rules
              .filter((r) => r.topic === "civic_literacy")
              .map((r) => (
                <li key={r.id}>
                  <Source href={r.url}>{r.label}</Source> ·{" "}
                  {r.label.includes("ASC")
                    ? t("College examples only", "仅为学院示例")
                    : t("Verify university policy", "核对校级政策")}
                </li>
              ))}
        </ul>
      </details>
    </div>
  );
}
