"use client";

import { useId, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { semesterLabel } from "@/lib/planning/workspace";

function Glyph({ name, size = 16 }: { name: string; size?: number }) {
  return <Iconify iconify={`lucide:${name}`} size={size} aria-hidden="true" className="shrink-0" />;
}

export type AssistantPanel = "requirements" | "search" | "suggestions";

export interface PlanningAssistantFrameProps {
  locale: Locale;
  terms: readonly string[];
  targetTerm: string;
  onTargetTermChange: (term: string) => void;
  /** Pass the host's existing <CatalogTermSelect ... /> with its original onChange. */
  catalogPicker: ReactNode;
  panel: AssistantPanel;
  onPanelChange: (panel: AssistantPanel) => void;
  /** The host renders its existing requirements, search or recommendation panel. */
  children: ReactNode;
}

export function PlanningAssistantFrame({
  locale, terms, targetTerm, onTargetTermChange, catalogPicker, panel, onPanelChange, children,
}: PlanningAssistantFrameProps) {
  const zh = locale === "zh";
  const termId = useId();
  const bodyId = useId();
  // The board's default can be an upcoming summer term outside its autumn/spring list.
  const termOptions = targetTerm && !terms.includes(targetTerm) ? [targetTerm, ...terms] : terms;
  const tabs: { key: AssistantPanel; title: string; icon: string }[] = [
    { key: "requirements", title: zh ? "学业要求" : "Requirements", icon: "git-branch" },
    { key: "search", title: zh ? "搜索课程" : "Search", icon: "search" },
    { key: "suggestions", title: zh ? "推荐课程" : "Suggested", icon: "sparkles" },
  ];
  return (
    <section aria-label={zh ? "学期选课助手" : "Semester course assistant"} className="grid min-w-0 gap-2">
      <div className="grid min-w-0 gap-0.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <label htmlFor={termId} className="text-meta font-medium text-muted-foreground">{zh ? "加入学期" : "Add courses to"}</label>
          <ChoiceSelect id={termId} value={targetTerm} onValueChange={onTargetTermChange} disabled={!termOptions.length}
            className="w-fit border-0 bg-transparent px-1 text-control font-semibold text-primary hover:bg-muted">
            {termOptions.map((term) => <option key={term} value={term}>{semesterLabel(term, locale)}</option>)}
          </ChoiceSelect>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="text-meta font-medium text-muted-foreground">{zh ? "课程目录" : "Course catalog"}</span>
          {catalogPicker}
        </div>
      </div>
      <div role="group" aria-label={zh ? "选择工具" : "Choose a tool"} className="grid min-w-0 grid-cols-3 gap-1 border-b border-border">
        {tabs.map(({ key, title, icon }) => (
          <Button key={key} type="button" variant="ghost" size="sm" aria-pressed={panel === key}
            aria-controls={bodyId} onClick={() => onPanelChange(key)}
            className="h-auto min-h-11 min-w-0 flex-wrap gap-x-1 gap-y-0 rounded-none has-[>svg]:px-1 border-b-2 border-transparent px-1 py-1 text-center text-meta whitespace-normal aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary">
            <Glyph name={icon} size={14} />{title}
          </Button>
        ))}
      </div>
      <div id={bodyId} className="min-w-0">{children}</div>
    </section>
  );
}
