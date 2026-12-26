"use client";
import {
  supportedView,
  readStudyView,
  rememberStudyView,
} from "@/lib/planning/study-display";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  CourseChoiceButton,
  CourseChoiceTools,
} from "@/components/ui/course-choices";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  fitsPool,
  studyBundles,
  type StudyPool,
  type StudyEdit,
} from "@/lib/planning/study-adjustments";
import { text, type Locale } from "@/lib/i18n";
import { SubjectMark } from "./semester-visuals";

export type TryStudyEdit = (
  edit: StudyEdit,
  pool?: StudyPool,
) => Promise<string | null>;
type Props = {
  pool: StudyPool;
  locale: Locale;
  code: string;
  adjust: TryStudyEdit;
  busy: boolean;
};
export function StudyChoices(props: Props) {
  const { locale, code, pool } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [open, setOpen] = useState(false);
  const multi =
    pool.theme ||
    pool.active.length > 1 ||
    pool.count > 1 ||
    pool.items.some((i) => !i.disabled && i.hours && i.hours < pool.hours);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <CourseChoiceButton
        label={t("Alternatives for " + code, code + " 的备选课")}
        count={pool.items.filter((i) => !i.disabled).length}
      >
        {multi
          ? t("Swap or bundle", "换课 / 拼好课")
          : t("Alternatives", "备选课")}
      </CourseChoiceButton>
      <SheetContent className="w-full max-w-lg gap-0 bg-white">
        {open && (
          <Picker {...props} multi={multi} close={() => setOpen(false)} />
        )}
      </SheetContent>
    </Sheet>
  );
}
function Picker({
  pool,
  locale,
  code,
  adjust,
  busy,
  multi,
  close,
}: Props & { multi: boolean; close: () => void }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [query, search] = useState("");
  const [mode, setMode] = useState(() => {
    const selected = readStudyView("studyChoices", "all");
    if (selected === "bundle" && !multi) return "all";
    if (selected === "observed" && !pool.items.some((i) => i.published))
      return "all";
    return selected;
  });
  function filter(value: string) {
    if (!supportedView("studyChoices", value)) return;
    rememberStudyView("studyChoices", value);
    setMode(value);
  }
  const [limit, more] = useState(20);
  const [error, fail] = useState("");
  const [codes, select] = useState(pool.active);
  const chosen = pool.items.filter((i) => codes.includes(i.code));
  const hours = chosen.reduce((n, i) => n + (i.hours ?? 0), 0);
  const previous = pool.items.filter((i) => pool.active.includes(i.code));
  const delta =
    previous.length === pool.active.length &&
    chosen.length === codes.length &&
    [...previous, ...chosen].every((i) => i.hours != null)
      ? Number(
          (
            hours - previous.reduce((sum, i) => sum + (i.hours ?? 0), 0)
          ).toFixed(3),
        )
      : null;
  const published = chosen.filter((i) => i.published).length;
  const fits =
    fitsPool(pool, chosen) &&
    !chosen.some((_, n) =>
      fitsPool(
        pool,
        chosen.filter((_, i) => i !== n),
      ),
    );
  const same =
    codes.length === pool.active.length &&
    codes.every((c) => pool.active.includes(c));
  const update = (next: string[]) => {
    fail("");
    select(next);
  };
  const needle = query.toLowerCase().replaceAll(/\s/g, "");
  const bundles = mode === "bundle" ? studyBundles(pool, needle) : [];
  const items = pool.items.filter(
    (i) =>
      (i.code + " " + (i.title ?? ""))
        .toLowerCase()
        .replaceAll(/\s/g, "")
        .includes(needle) &&
      (mode !== "official" || !i.disabled) &&
      (mode !== "observed" || i.published) &&
      (mode !== "bundle" || (!i.disabled && (!pool.theme || i.hours === 3))),
  );
  const filters = [
    ["all", t("All", "全部")],
    ...(multi ? [["bundle", t("Bundles", "拼好课")]] : []),
    [
      "official",
      pool.official
        ? t("Listed options", "规则允许")
        : t("GE candidates", "通识候选"),
    ],
    ...(pool.items.some((i) => i.published)
      ? [["observed", t("Published", "当期开课")]]
      : []),
  ];
  const target = pool.theme
    ? t(
        "One 4-credit HIP or two 3-credit courses in different subjects",
        "1 门 4 学分高影响力课程，或不同学科各 3 学分",
      )
    : (pool.hours
        ? (pool.exactHours ? "" : "≥ ") + pool.hours + t(" cr", " 学分")
        : "") +
      (pool.count > 1 || !pool.hours
        ? " " +
          pool.count +
          t(pool.count === 1 ? " course" : " courses", " 门课")
        : "");
  return (
    <>
      <SheetHeader className="gap-1 pb-2 max-[600px]:pt-0">
        <SheetTitle className="text-section-title">
          {multi
            ? t("Build a bundle", "自选拼好课")
            : t("Alternatives for " + code, code + " 的备选课")}
        </SheetTitle>
        <SheetDescription>
          {pool.title} · {target}
        </SheetDescription>
        {multi && (
          <div className="mt-1 grid gap-2 rounded-xl bg-violet-50 p-3 text-control text-[#503889]">
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span className="inline-flex items-center gap-2">
                <Iconify iconify="lucide:layers" size={16} />
                {hours}
                {t(" cr selected", " 学分已选")}
              </span>
              <button
                type="button"
                className="min-h-8 px-2 text-meta"
                onClick={() => update([])}
                disabled={busy}
              >
                {t("Clear", "清空")}
              </button>
            </div>
            {!!codes.length && (
              <div className="flex max-h-20 flex-wrap gap-1 overflow-auto">
                {codes.map((c) => (
                  <button
                    type="button"
                    key={c}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md bg-white px-2 text-meta font-semibold"
                    onClick={() => update(codes.filter((a) => a !== c))}
                    disabled={busy}
                  >
                    {c}
                    <Iconify iconify="lucide:x" size={14} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <CourseChoiceTools
          {...{ query, search, filters, mode, filter, more, locale }}
          count={pool.items.length}
        />
      </SheetHeader>
      <div className="grid min-h-0 content-start gap-2 overflow-y-auto overscroll-contain px-4 pb-3">
        {!!bundles.length && (
          <div className="grid gap-2">
            <strong className="text-control text-[#503889]">
              {t("Suggested bundles", "自动拼课建议")}
            </strong>
            {bundles.slice(0, limit).map((group) => {
              const values = group.map((i) => i.code);
              return (
                <button
                  key={values.join()}
                  type="button"
                  disabled={busy}
                  data-study-bundle={values.join("|")}
                  onClick={() => update(values)}
                  className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-left text-control font-semibold text-[#503889] hover:border-violet-600"
                >
                  <span>{values.join(" + ")}</span>
                  <span>
                    {group.reduce((sum, i) => sum + (i.hours ?? 0), 0)}
                    {t(" cr", " 学分")}
                  </span>
                </button>
              );
            })}
            <strong className="mt-1 text-control">
              {t("Build your own", "自由搭配")}
            </strong>
          </div>
        )}
        {!items.length && (
          <p role="status">{t("No matching courses", "没有匹配课程")}</p>
        )}
        {items.slice(0, limit).map((i) => {
          const checked = codes.includes(i.code);
          const note =
            i.disabled === "used"
              ? t("Already scheduled", "已计入课表")
              : i.disabled === "unavailable"
                ? t("No verified offering", "开课资料待核实")
                : i.disabled
                  ? t("Honors eligibility", "荣誉资格待确认")
                  : i.published
                    ? t("Published", "已发布")
                    : t("Seasonal forecast", "同季预测");
          return (
            <button
              type="button"
              key={i.code}
              disabled={!!i.disabled || busy}
              aria-pressed={checked}
              data-study-choice={i.code}
              onClick={() =>
                update(
                  checked
                    ? codes.filter((c) => c !== i.code)
                    : !multi || (pool.theme && i.hours === 4)
                      ? [i.code]
                      : [
                          ...codes.filter(
                            (c) =>
                              !pool.theme ||
                              pool.items.find((a) => a.code === c)?.hours === 3,
                          ),
                          i.code,
                        ],
                )
              }
              className="grid min-w-0 grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl border border-border p-3 text-left text-control hover:border-teal-700 disabled:opacity-60 aria-pressed:border-teal-700 aria-pressed:bg-teal-50"
            >
              <SubjectMark subject={i.code.split(" ")[0]} size={32} />
              <span className="grid min-w-0 gap-1 wrap-anywhere">
                <strong>{i.code}</strong>
                <span className="text-meta">{i.title}</span>
                <span className="text-meta text-muted-foreground">
                  {note}
                  {i.hours !== null && " · " + i.hours + t(" cr", " 学分")}
                </span>
              </span>
              <Iconify
                iconify={checked ? "lucide:circle-check" : "lucide:circle"}
                size={19}
                className={checked ? "text-teal-800" : "text-muted-foreground"}
              />
            </button>
          );
        })}
        {(items.length > limit || bundles.length > limit) && (
          <Button
            type="button"
            variant="outline"
            onClick={() => more(limit + 20)}
          >
            {t("More options", "更多备选课")}
          </Button>
        )}
      </div>
      <div className="mt-auto grid gap-2 border-t border-border bg-white p-4 text-meta">
        {!same && (
          <div
            role="status"
            data-study-choice-diff=""
            className="grid min-w-0 gap-0.5 text-meta wrap-anywhere tabular-nums"
          >
            <strong className="font-medium">
              {pool.title} · {t("Estimated change", "预计变化")}{" "}
              {delta === null
                ? t("Unknown", "待核")
                : (delta > 0 ? "+" : "") + delta + t(" cr", " 学分")}
            </strong>
            <span className="text-muted-foreground">
              {t(
                `${published} of ${codes.length} appear in published terms. Sections still need review. Rechecks the full schedule.`,
                `已发布学期内有 ${published}/${codes.length} 门开课记录。班次待核，整份课表会重算。`,
              )}
            </span>
          </div>
        )}
        {error ? (
          <p className="m-0 text-[#9a301d]" role="alert">
            {error}
          </p>
        ) : (
          (!fits || same) && (
            <p className="m-0 text-muted-foreground">
              {!fits
                ? t(
                    "Adjust the selection to meet the group requirement.",
                    "请按本组要求调整所选课程。",
                  )
                : t(
                    "Recheck prerequisites and term limits before replacing the preview.",
                    "将复核先修、开课和学期上限，通过后更新预览。",
                  )}
            </p>
          )
        )}
        <Button
          type="button"
          data-study-apply=""
          className="min-h-11"
          disabled={busy || same || !fits}
          onClick={async () => {
            const problem = await adjust(
              { kind: "pool", path: pool.path, codes },
              pool,
            );
            if (problem) fail(problem);
            else close();
          }}
        >
          {busy
            ? t("Checking schedule…", "正在复核课表…")
            : t("Update preview", "更新预览")}
        </Button>
      </div>
    </>
  );
}
