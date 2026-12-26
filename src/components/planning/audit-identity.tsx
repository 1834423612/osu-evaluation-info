import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import {
  auditPrograms,
  isAuditSupplement,
  programCatalog,
  programRole,
} from "@/lib/planning/audit-groups";
import type { Plan } from "@/lib/planning/model";
import { programStage } from "@/lib/planning/program-stage";
import { semesterLabel } from "@/lib/planning/workspace";

type Program = Plan["programs"][number];
type Identity = { plan: Plan; program: Program; locale: Locale };

const labels = {
  declared: ["Declared at OSU", "学校已认定", "lucide:graduation-cap"],
  intended: ["Intended in BDP", "BDP 自选", "lucide:compass"],
  supplement: ["Major not shown", "未列出专业", "lucide:file-text"],
  reference: ["Program reference", "参考项目", "lucide:book-open"],
  personal: ["Personal entry", "个人记录", "lucide:pencil"],
  unknown: ["Declaration unknown", "申报状态待核对", "lucide:circle-help"],
} as const;

function roleFor(plan: Plan, p: Program) {
  return !p.reference &&
    plan.documents.some((d) => d.id === p.documentId && d.source === "manual")
    ? "personal"
    : programRole(plan, p);
}

const stages = {
  exploration: ["Exploring majors", "探索阶段", "lucide:compass"],
  pre: ["Pre-major", "预专业阶段", "lucide:sprout"],
  undecided: ["Undecided", "专业待定", "lucide:compass"],
} as const;

function identity(plan: Plan, p: Program, locale: Locale) {
  const role = roleFor(plan, p);
  const stage = programStage(p);
  const [en, zh, icon] = labels[role];
  const source = text(locale, en, zh);
  if (stage === "other") return { role, stage, icon, label: source };
  const [name, cn, symbol] = stages[stage];
  const label = text(locale, name, cn);
  return {
    role,
    stage,
    icon: symbol,
    label:
      role !== "declared"
        ? source + " · " + label
        : label +
          (stage === "pre"
            ? text(locale, " · Separate admission", " · 需另行转入正式专业")
            : text(locale, " · Choose a major", " · 需选择毕业专业")),
  };
}

export function AuditRole({ plan, program, locale }: Identity) {
  const { role, stage, icon, label } = identity(plan, program, locale);
  return (
    <span
      data-audit-role={role}
      data-program-stage={stage}
      className={
        "inline-flex max-w-full min-w-0 items-center gap-1 text-meta font-medium " +
        (stage === "other"
          ? "text-muted-foreground data-[audit-role=declared]:text-teal-800 data-[audit-role=intended]:text-indigo-800"
          : "rounded-md bg-[#e5efff] px-2 py-1 text-[#285183] data-[program-stage=pre]:bg-[#fcf0d4] data-[program-stage=pre]:text-[#735116]")
      }
    >
      <Iconify iconify={icon} size={15} className="shrink-0" />
      {label}
    </span>
  );
}

export function auditName(p: Program, locale: Locale) {
  if (isAuditSupplement(p))
    return text(locale, "Degree requirements", "毕业要求");
  return p.title || p.code || text(locale, "Program", "专业");
}

/** Audit type and declaration are independent. Include both when the
 * picker spans reports, and distinguish the same major in different years. */
export function auditChoice(
  plan: Plan,
  p: Program,
  locale: Locale,
  includeReport = false,
) {
  const { label } = identity(plan, p, locale);
  const mode = plan.documents.find((d) => d.id === p.documentId)?.auditMode;
  const catalog = programCatalog(plan, p);
  return [
    auditName(p, locale),
    label,
    p.reference?.label ?? p.appliedVersion,
    p.reference && "#" + p.reference.versionId,
    catalog && semesterLabel(catalog, locale),
    includeReport &&
      mode === "official" &&
      text(locale, "Official", "正式报告"),
    includeReport && mode === "planned" && text(locale, "Planned", "规划报告"),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function AuditSections({ plan, program, locale }: Identity) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const sections = new Set(
    auditPrograms(plan, program)
      .filter(isAuditSupplement)
      .map((p) => {
        const title = p.title ?? "";
        if (
          p.code === "GE" ||
          /General Education Requirements|^Additional GE\b/i.test(title)
        )
          return t("GE", "通识 GE");
        if (/^General World Language Requirement\b/i.test(title))
          return t("World language", "世界语言");
        if (/^General Graduation Requirements\b/i.test(title))
          return t("Graduation rules", "毕业条件");
        if (/^Civic Literacy\b/i.test(title))
          return t("Civic literacy", "公民素养");
        return t("Other requirements", "其他要求");
      }),
  );
  if (!sections.size) return null;
  return (
    <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-meta text-slate-700">
      <span className="inline-flex items-center gap-1 font-medium">
        <Iconify
          size={14}
          className="text-teal-800"
          iconify="lucide:git-branch"
        />
        {t("Includes", "包含")}
      </span>
      {Array.from(sections).map((label, index) => (
        <span key={label} className="whitespace-nowrap">
          {index > 0 && (
            <span className="me-1.5 text-muted-foreground" aria-hidden="true">
              ·
            </span>
          )}
          {label}
        </span>
      ))}
    </p>
  );
}
