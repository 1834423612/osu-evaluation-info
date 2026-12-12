"use client";
import type { ComponentProps } from "react";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Bug,
  Sparkles,
  Pencil,
  AlertTriangle,
  MessageSquareText,
} from "@/components/ui/icons";
import { categories, type Feedback } from "@/lib/feedback/protocol";
import { categoryLabel } from "./labels";
import { usePreferences } from "@/hooks/use-preferences";
type Topic = Feedback["category"];

export function FeedbackDialog(
  props: Omit<ComponentProps<typeof WorkspaceDialog>, "className">,
) {
  return (
    <WorkspaceDialog
      {...props}
      className="border-0! sm:rounded-xl [&>button>[data-slot=drawer-grip]]:bg-white/50! [&>button[data-vaul-handle]]:rounded-none! [&>button[data-vaul-handle]]:bg-[#10274d]! [&>button[data-vaul-handle]]:opacity-100! [&>div:has(>h2)]:bg-[#10274d] [&>div:has(>h2)]:py-4 [&>div:has(>h2)]:text-white max-[600px]:[&>div:has(>h2)]:pt-1 [&>div:has(>h2)>button]:top-1/2 [&>div:has(>h2)>button]:-translate-y-1/2 [&>div:has(>h2)>button:hover]:bg-white/15 [&>div:has(>h2)>button:hover]:text-white [&>div:has(>h2)>p]:mt-1 [&>div:has(>h2)>p]:text-meta [&>div:has(>h2)>p]:wrap-anywhere [&>div:has(>h2)>p]:text-[#c9ddfc] max-[600px]:[&>div:last-child]:pt-3 max-[600px]:[&>div:last-child]:pb-[calc(16px+env(safe-area-inset-bottom))]"
    />
  );
}

export function TopicIcon({
  topic,
  size = 22,
}: {
  topic: Topic;
  size?: number;
}) {
  switch (topic) {
    case "bug":
      return <Bug size={size} className="text-[#c34732]" />;
    case "feature":
      return <Sparkles size={size} className="text-[#7452bd]" />;
    case "correction":
      return <Pencil size={size} className="text-[#047973]" />;
    case "report":
      return <AlertTriangle size={size} className="text-[#a36400]" />;
    case "other":
      return <MessageSquareText size={size} className="text-[#215abf]" />;
  }
}

export function TopicPicker({
  value,
  onChange,
}: {
  value: Topic;
  onChange: (value: Topic) => void;
}) {
  const zh = usePreferences().locale === "zh";
  const short = zh
    ? {
        bug: "问题",
        feature: "建议",
        correction: "纠错",
        report: "举报",
        other: "其他",
      }
    : {
        bug: "Bug",
        feature: "Idea",
        correction: (
          <>
            Fix<span className="@max-[20rem]:hidden"> data</span>
          </>
        ),
        report: "Report",
        other: "Other",
      };
  return (
    <RadioGroup
      value={value}
      onValueChange={(val) => onChange(val as Topic)}
      aria-label={zh ? "反馈类型" : "Category"}
      className="@container grid grid-cols-5 gap-0 border-b border-[#d9e2ee]"
    >
      {categories.map((topic) => (
        <RadioGroupItem
          value={topic}
          key={topic}
          aria-label={categoryLabel(topic, zh)}
          title={categoryLabel(topic, zh)}
          className="group relative flex aspect-auto h-full w-full min-w-0 flex-col items-center gap-1.5 rounded-none border-0 px-1 pt-2 pb-3 text-meta text-slate-600 shadow-none transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-[3px] after:scale-x-0 after:bg-[#165de2] after:transition-transform after:duration-180 hover:bg-[#f4f8fe] focus-visible:z-10 focus-visible:ring-blue-300 data-[state=checked]:bg-linear-to-t data-[state=checked]:from-blue-50 data-[state=checked]:to-transparent data-[state=checked]:font-semibold data-[state=checked]:text-[#074ec5] data-[state=checked]:after:scale-x-100 motion-reduce:after:transition-none"
        >
          <span className="transition-transform duration-180 group-data-[state=checked]:-translate-y-0.5 motion-reduce:transition-none">
            <TopicIcon topic={topic} />
          </span>
          <span className={zh ? "@max-[23rem]:hidden" : "@max-[36rem]:hidden"}>
            {categoryLabel(topic, zh)}
          </span>
          <span className={zh ? "@min-[23rem]:hidden" : "@min-[36rem]:hidden"}>
            {short[topic]}
          </span>
        </RadioGroupItem>
      ))}
    </RadioGroup>
  );
}
