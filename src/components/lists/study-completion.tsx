import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { text, type Locale } from "@/lib/i18n";
import { completeStudy } from "@/lib/lists/study-completion";
import type { Study } from "@/lib/lists/model";
import type { Pathway } from "@/lib/lists/pathway-schedule";

type Change = { before: Study; after: Study };

export function StudyCompletion({
  data,
  versionIndex,
  program,
  locale,
  edit,
}: {
  data: Study;
  versionIndex: number;
  program: Pathway;
  locale: Locale;
  edit: (patch: Partial<Study>) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [last, setLast] = useState<Change>();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const basis = data.versions[versionIndex]?.basis;
  const selected =
    basis?.program === program.code &&
    program.variants.some((v) => v.id === basis.variant)
      ? basis.variant
      : "standard";
  const request = { study: data, versionIndex, program, locale };
  const result = completeStudy({
    ...request,
    variantId: selected,
    replace: confirm,
  });
  if (!result) return null;
  const { matched, skipped, missing, sameCampus, sameEdition, skippedOptions } =
    result;
  const undo =
    last &&
    (Object.keys(last.after) as (keyof Study)[]).every(
      (k) => last.after[k] === data[k],
    );
  function apply(variantId: string, replace = false) {
    const next = completeStudy({ ...request, variantId, replace });
    if (!next) return;
    setLast({ before: data, after: next.study });
    edit(next.study);
    setConfirm(false);
  }
  return (
    <div
      data-study-completion
      className="grid min-w-0 grid-cols-1 gap-2 border-t border-teal-100 pt-3"
    >
      <label className="grid min-w-0 gap-1 font-medium">
        {t("Reference version", "参考版本")}
        <ChoiceSelect
          className="w-full"
          aria-label={t("Reference version", "参考版本")}
          value={selected}
          onValueChange={(id) => apply(id)}
        >
          {program.variants.map((v) => (
            <option value={v.id} key={v.id}>
              {t(v.title, v.titleZh)}
            </option>
          ))}
        </ChoiceSelect>
      </label>
      <div className="text-meta leading-relaxed text-slate-600" role="status">
        <p className="font-medium text-teal-900">
          {t(
            `${matched} matched · ${skipped.length} unmatched · ${missing.length} not added`,
            `匹配 ${matched} 门 · 未匹配 ${skipped.length} 门 · 尚缺 ${missing.length} 门`,
          )}
        </p>
        {!sameCampus ? (
          <p>
            {t(
              "Campus differs. Only shared fields and checks can be filled.",
              "校区不同，仅补充共用信息和专业核对。",
            )}
          </p>
        ) : !sameEdition && !confirm ? (
          <p>
            {t(
              "Edition differs. Review reference values before matching courses.",
              "版本年份不同，请先核对参考版本再校准课程。",
            )}
          </p>
        ) : (
          skipped.length > 0 && (
            <p>
              {t("Unchanged", "保留原样")} · {skipped.slice(0, 4).join(", ")}
              {skipped.length > 4 ? " …" : ""}
            </p>
          )
        )}
        {!!skippedOptions && (
          <p>
            {t(
              `${skippedOptions} conflicting alternatives excluded.`,
              `已排除 ${skippedOptions} 个冲突的备选项。`,
            )}
          </p>
        )}
        {undo && (
          <p>
            {t(
              "Updated this version and shared fields.",
              "已更新当前版本和共用信息。",
            )}
          </p>
        )}
      </div>
      {confirm ? (
        <div className="grid gap-2 rounded-lg bg-amber-50 p-3 text-meta leading-relaxed text-amber-950">
          <p>
            {t(
              "Replace shared degree target, track, edition, sources and assumptions, plus this version’s checks and open questions. Matched courses will use the reference titles, credits, GE, requirements, alternatives, next courses, transfer rules and review flags.",
              "将替换所有版本共用的学分目标、方向、培养计划年份、来源与编排前提，以及当前版本的专业核对和待确认要求。匹配课程将采用参考名称、学分、通识用途、培养要求、备选、后续课、外修和复核状态。",
            )}
          </p>
          <p>
            {t(
              "Keeps your notes, scores, extra courses and semester assignments.",
              "保留个人批注、评分、未匹配课程和学期安排。",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => apply(selected, true)}
            >
              {t("Confirm replacement", "确认校准")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirm(false)}
            >
              {t("Cancel", "取消")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => apply(selected)}
          >
            {t("Fill blanks", "补齐空白")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirm(true)}
          >
            {t("Use reference values", "按参考版本校准")}
          </Button>
          {undo && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                edit(last.before);
                setLast(undefined);
              }}
            >
              {t("Undo changes", "撤销补全")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
