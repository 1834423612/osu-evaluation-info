import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import type { ReportSource } from "@/lib/planning/report-sources";
import { semesterLabel } from "@/lib/planning/workspace";
import { CloudBackup } from "./cloud-backup";
import { PlanningDialog } from "./planning-surface";

type Props = {
  account: string | null;
  locale: Locale;
  plan: Plan;
  title: string;
  sources: ReportSource[];
  disabled: boolean;
  backup: () => void;
  onRemove: (expected: Plan, id: string | null) => void;
};

function sourceLabel(row: ReportSource, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const kind = {
    student: row.transferTranscript
      ? t("Transfer transcript", "转学成绩单")
      : t("Student Plan", "学生计划"),
    official: t("Official audit", "正式审核"),
    planned: t("Planned audit", "规划审核"),
    other: t("Audit type unknown", "审核类型待核对"),
    manual: t("Manual entries", "手动记录"),
    reference: t("Program reference", "参考项目"),
  }[row.kind];
  const format = {
    "student-plan": "",
    "expanded-audit": t("Expanded", "展开版"),
    "standard-audit": t("Standard", "标准版"),
    "compact-audit": t("Compact", "精简版"),
    manual: "",
  }[row.source];
  return "#" + row.index + " " + kind + (format ? " · " + format : "");
}

function sourceScope(row: ReportSource, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const terms = row.terms.map((term) => semesterLabel(term, locale));
  const range =
    terms.length > 2
      ? terms[0] +
        " – " +
        terms.at(-1) +
        t(" (" + terms.length + " terms)", "（" + terms.length + " 学期）")
      : terms.join(" / ");
  const catalog = row.catalogTerm && semesterLabel(row.catalogTerm, locale);
  const sameTerm = catalog && range === catalog;
  return [
    catalog &&
      (sameTerm
        ? t("Catalog & courses ", "目录与课程学期 ")
        : t("Catalog ", "目录学期 ")) + catalog,
    !sameTerm && range,
    row.courses > 0 &&
      t(
        row.courses === 1 ? "1 course" : row.courses + " courses",
        row.courses + " 门课",
      ),
    row.requirements > 0 &&
      t(
        row.requirements === 1
          ? "1 requirement"
          : row.requirements + " requirements",
        row.requirements + " 项要求",
      ),
    row.notes > 0 &&
      t(
        row.notes === 1 ? "1 personal result" : row.notes + " personal results",
        row.notes + " 条结课或成绩记录",
      ),
    row.links > 0 &&
      t(
        row.links === 1 ? "1 link" : row.links + " links",
        row.links + " 项关联",
      ),
  ]
    .filter(Boolean)
    .join(" · ");
}

const sourceIcons = {
  student: "lucide:graduation-cap",
  official: "lucide:clipboard-list",
  planned: "lucide:list-tree",
  other: "lucide:circle-help",
  manual: "lucide:pencil",
  reference: "lucide:book-open",
};

function SourceEvidence({
  row,
  locale,
}: {
  row: ReportSource;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const scope = sourceScope(row, locale);
  return (
    <div className="space-y-1 text-meta wrap-anywhere">
      {!!row.programs.length && <p>{row.programs.slice(0, 2).join(" / ")}</p>}
      {row.programs.length > 2 && (
        <details>
          <summary className="w-fit cursor-pointer rounded-sm py-1 text-primary hover:underline">
            {t("More programs", "更多项目")} ({row.programs.length - 2})
          </summary>
          <ul className="space-y-1">
            {row.programs.slice(2).map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </details>
      )}
      {scope && <p className="text-muted-foreground tabular-nums">{scope}</p>}
      {!scope && !row.programs.length && (
        <p className="text-muted-foreground">
          {t("No courses or requirements listed", "没有列出的课程或要求")}
        </p>
      )}
    </div>
  );
}

function SourceRow({
  row,
  locale,
  disabled,
  remove,
}: {
  row: ReportSource;
  locale: Locale;
  disabled: boolean;
  remove?: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label = sourceLabel(row, locale);
  return (
    <li
      data-report-source={row.kind}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)_auto] sm:items-center sm:gap-x-4"
    >
      <div className="flex min-h-9 min-w-0 items-center gap-2">
        <Iconify
          iconify={sourceIcons[row.kind]}
          size={17}
          className={
            row.kind === "other"
              ? "shrink-0 text-warning"
              : "shrink-0 text-muted-foreground"
          }
          aria-hidden="true"
        />
        <strong className="text-control font-semibold wrap-anywhere">
          {label}
        </strong>
      </div>
      <div className="col-span-full min-w-0 space-y-1 text-meta wrap-anywhere max-sm:pl-6 sm:col-span-1 sm:col-start-2 sm:row-start-1">
        <SourceEvidence row={row} locale={locale} />
        {!remove && (
          <p className="text-muted-foreground">
            {row.kind === "manual"
              ? t(
                  "Edit individual courses in your semester plan.",
                  "请在学期计划中逐门编辑课程。",
                )
              : t(
                  "Kept to protect linked records and notes.",
                  "为保护关联记录和备注，暂不能单独移除。",
                )}
          </p>
        )}
      </div>
      {remove && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-remove-source
          aria-haspopup="dialog"
          aria-label={t("Remove ", "移除 ") + label}
          className="col-start-2 row-start-1 text-muted-foreground hover:bg-destructive/5 hover:text-destructive sm:col-start-3"
          onClick={remove}
          disabled={disabled}
        >
          <Iconify iconify="lucide:trash2" aria-hidden="true" />
          {t("Remove", "移除")}
        </Button>
      )}
    </li>
  );
}

type Removal = { plan: Plan; title: string; row: ReportSource | null };

export function ReportManager({
  account,
  locale,
  plan,
  title,
  sources,
  disabled,
  backup,
  onRemove,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [expanded, setExpanded] = useState(false);
  // Re-importing may reuse the same document id. Confirm against the exact
  // plan reviewed by the user, even if the parent has since received a sync.
  const [pending, setPending] = useState<Removal | null>(null);
  const panel = useId();
  const references = sources.filter((row) => row.kind === "reference").length;
  const manual = sources.filter((row) => row.kind === "manual").length;
  const reports = sources.length - references - manual;
  const summary = [
    reports &&
      t(reports === 1 ? "1 report" : reports + " reports", reports + " 份报告"),
    references &&
      t(
        references === 1 ? "1 reference" : references + " references",
        references + " 个参考项目",
      ),
    manual && t("Manual entries", "手动记录"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      className="rr-block mt-4 min-w-0 rounded-xl border border-border bg-card text-foreground"
      data-telemetry-private
      data-report-manager
    >
      <button
        type="button"
        data-source-toggle
        aria-expanded={expanded}
        aria-controls={panel}
        onClick={() => setExpanded(!expanded)}
        className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-4"
      >
        <Iconify
          iconify="lucide:folder-open"
          size={18}
          className="shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <strong className="text-control font-semibold">
            {t("Sources & backup", "来源与备份")}
          </strong>
          <span className="text-meta text-muted-foreground tabular-nums max-sm:hidden">
            {summary || t("No sources yet", "暂无来源")}
          </span>
          <span className="text-meta text-muted-foreground tabular-nums sm:hidden">
            {sources.length}
          </span>
        </span>
        <Iconify
          iconify="lucide:chevron-down"
          size={17}
          aria-hidden="true"
          className={expanded ? "shrink-0 rotate-180" : "shrink-0"}
        />
      </button>
      <div id={panel} hidden={!expanded}>
        {expanded && (
          <div className="border-t border-border px-3 sm:px-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-2.5 pb-2">
              <h3 className="mr-auto min-w-0 text-card-title font-semibold wrap-anywhere max-sm:basis-full">
                {title}
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-backup-plan
                onClick={backup}
                disabled={disabled}
              >
                <Iconify iconify="lucide:download" aria-hidden="true" />
                {t("Export backup", "导出备份")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-clear-plan
                aria-haspopup="dialog"
                disabled={disabled}
                className="text-destructive hover:bg-destructive/5 hover:text-destructive"
                onClick={() => setPending({ plan, title, row: null })}
              >
                {t("Clear this plan", "清空本方案")}
              </Button>
            </div>
            {sources.length > 0 && (
              <ul className="divide-y divide-border border-t border-border">
                {sources.map((row) => (
                  <SourceRow
                    key={row.id}
                    row={row}
                    locale={locale}
                    disabled={disabled}
                    remove={
                      row.removable && row.kind !== "manual"
                        ? () => setPending({ plan, title, row })
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <CloudBackup locale={locale} account={account} expanded={expanded} />
      <PlanningDialog
        open={!!pending}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
        title={
          pending?.row
            ? t("Remove this source?", "移除此来源？")
            : t("Clear this plan?", "清空本方案？")
        }
        description={pending?.title ?? title}
        closeLabel={t("Close", "关闭")}
        guard={false}
        detectFormChanges={false}
      >
        {pending && (
          <div
            className="space-y-3 text-control wrap-anywhere"
            data-telemetry-private
          >
            {pending.row && (
              <div className="space-y-1">
                <strong className="font-semibold">
                  {sourceLabel(pending.row, locale)}
                </strong>
                <SourceEvidence row={pending.row} locale={locale} />
              </div>
            )}
            <p>
              {!pending.row
                ? t(
                    "All reports, courses, requirements, grades and notes in this plan will be deleted. Shared calendars and your other plans stay intact.",
                    "将清空本方案的报告、课程、要求、手动成绩和备注。共享日历和其他方案会保留。",
                  )
                : pending.row.kind === "reference"
                  ? t(
                      "Only the program rules and their links will be removed. Scheduled courses stay in your plan.",
                      "只移除参考项目的规则和对应关联，已排入的课程会保留。",
                    )
                  : t(
                      "This removes the report’s course records, requirements and links. Manual course completions and grade notes stay in your plan.",
                      "将移除这份报告的课程记录、要求和关联。手动结课记录与成绩备注会保留。",
                    )}
            </p>
            <p className="text-meta text-muted-foreground">
              {account &&
                t(
                  "This change may sync to your other devices. ",
                  "此次更改可能同步到你的其他设备。",
                )}
              {t(
                "Export a backup first if you need a copy.",
                "如需保留副本，请先导出备份。",
              )}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                data-cancel-remove
                onClick={() => setPending(null)}
              >
                {t("Cancel", "取消")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                data-confirm-remove
                disabled={disabled}
                onClick={() => {
                  setPending(null);
                  onRemove(pending.plan, pending.row?.id ?? null);
                }}
              >
                {pending.row
                  ? t("Remove source", "移除来源")
                  : t("Clear this plan", "清空本方案")}
              </Button>
            </div>
          </div>
        )}
      </PlanningDialog>
    </section>
  );
}
