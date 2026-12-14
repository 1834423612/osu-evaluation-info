import type { Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import type { EducationResults } from "@/lib/planning/education-model";
import { termLabel } from "./education-rules";

const roles: Record<string, [string, string]> = {
  catalog: ["Catalog tag", "目录标签"],
  standard: ["Listed", "指南列出"],
  two_courses: ["Two-course route", "双课路径"],
  one_course: ["Single-course route", "单课路径"],
  standalone_list: ["Standalone list", "独立课程清单"],
  language_offered: ["Language only", "仅为语言名称"],
  lecture_pair: ["Lecture with lab", "讲座配实验"],
  lab: ["Lab only", "仅实验课"],
  sequence: ["Sequence", "序列课程"],
  recommended: ["Recommended only", "仅为推荐"],
};
const pairs: Record<string, [string, string]> = {
  designated_lab_verify: ["Check designated lab", "核对指定实验课"],
  same_term_all: ["Take in the same term", "须同学期修读"],
  both_courses: ["Check both courses", "核对两门课程"],
  prior_course: ["Prior course", "先修课程"],
  sequence_review: ["Check sequence", "核对课程顺序"],
};
export function roleLabel(role: string, locale: Locale) {
  return (roles[role] ?? ["Review", "待核对"])[locale === "zh" ? 1 : 0];
}
export function EducationRow({
  row,
  guide,
  locale,
  open,
  planned,
}: {
  row: EducationResults["rows"][number];
  locale: Locale;
  guide?: string | null;
  open: (code: string) => void;
  planned: boolean;
}) {
  const t = (en: string, cn: string) => (locale === "zh" ? cn : en);
  const label = row.code ?? row.line;
  const page = /^p(\d+)/.exec(row.locator)?.[1];
  const available = row.state === "published";
  const partner = row.partner;
  return (
    <li className="grid min-w-0 gap-2 py-3 text-control wrap-anywhere sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <strong>{label}</strong>
          {planned && (
            <span className="text-meta text-muted-foreground">
              {t("In my plan", "计划中")}
            </span>
          )}
          {row.title && <span>{row.title}</span>}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-meta text-muted-foreground">
          {row.role !== "catalog" && <span>{roleLabel(row.role, locale)}</span>}
          {available ? (
            <>
              <span>
                {row.credits !== null
                  ? t(`${row.credits} credits`, `${row.credits} 学分`)
                  : row.variable
                    ? t("Variable credits", "学分可变")
                    : t("Credits unverified", "学分待核对")}
              </span>
              <span>
                {row.tag === true
                  ? t("Category tag present", "有对应标签")
                  : row.tag === false
                    ? t("Category tag not found", "未见对应标签")
                    : t("Tags unavailable", "无标签数据")}
              </span>
            </>
          ) : (
            row.state !== "reference" && (
              <span>
                {row.state === "ambiguous"
                  ? t("Multiple identities", "课程身份不唯一")
                  : row.state === "unavailable"
                    ? t("Offering unverified", "开课待核对")
                    : t("No exact active offering", "未找到精确匹配的有效开课")}
              </span>
            )
          )}
          {page && guide ? (
            <a
              href={guide + "#page=" + page}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4"
            >
              {t("Guide p. ", "指南第 ") + page + t("", " 页")} ↗
            </a>
          ) : (
            row.locator && <span>{row.locator}</span>
          )}
        </div>
        {partner && (
          <p className="text-control">
            {
              (pairs[row.relation ?? ""] ?? ["Verify with", "需搭配核对"])[
                locale === "zh" ? 1 : 0
              ]
            }{" "}
            ·{" "}
            {row.partnerOffered ? (
              <button
                type="button"
                className="min-h-8 font-medium text-primary underline underline-offset-4"
                onClick={() => open(partner)}
              >
                {partner}
              </button>
            ) : (
              <span>
                {partner} · {t("Offering unverified", "开课待核对")}
              </span>
            )}
          </p>
        )}
        {row.flags.some((flag) =>
          /review|annotation|check_full_lab|exception|unparsed/.test(flag),
        ) && (
          <p className="text-meta text-amber-900">
            {t(
              "Verify the exception or annotation in the original guide.",
              "请核对原指南的注释或例外条件。",
            )}
          </p>
        )}
        {row.flags.includes("companion_not_ge") && (
          <p>
            {t(
              "Companion course itself is not GE.",
              "搭配课程本身不计入通识。",
            )}
          </p>
        )}
        {row.flags.includes("second_course_only_ge") && (
          <p>
            {t(
              "Only the second course is designated.",
              "仅序列第二门标记为通识课。",
            )}
          </p>
        )}
        {(row.first || row.last || (row.window === "review" && row.code)) && (
          <p className="text-meta text-amber-900">
            {row.window === "outside"
              ? t("Outside listed dates", "超出清单时间范围")
              : row.window === "review"
                ? t("Verify timing", "核对时间范围")
                : t("Listed dates", "清单时间范围")}{" "}
            ·{" "}
            {[
              row.first && t("From ", "自 ") + termLabel(row.first, locale),
              row.last && t("Through ", "截至 ") + termLabel(row.last, locale),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {row.qualifier && (
          <p lang="en" className="text-meta text-muted-foreground">
            {row.qualifier}
          </p>
        )}
      </div>
      {available && row.code && (
        <Button
          size="sm"
          variant="outline"
          className="min-h-10 justify-self-start sm:self-center"
          aria-label={t("View course", "查看课程") + " " + row.code}
          onClick={() => open(row.code!)}
        >
          {t("View course", "查看课程")}
        </Button>
      )}
    </li>
  );
}
