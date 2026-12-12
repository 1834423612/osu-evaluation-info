"use client";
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

export const feedbackDialogStyle =
  "border-0! sm:rounded-xl [&>button[data-vaul-handle]]:rounded-none! [&>button[data-vaul-handle]]:bg-[#10274d]! [&>button[data-vaul-handle]]:opacity-100! [&>button>[data-slot=drawer-grip]]:bg-white/50! [&>div:has(>h2)]:bg-[#10274d] [&>div:has(>h2)]:py-4 max-[600px]:[&>div:has(>h2)]:pt-1 [&>div:has(>h2)]:text-white [&>div:has(>h2)>button:hover]:bg-white/15 [&>div:has(>h2)>button:hover]:text-white [&>div:has(>h2)>p]:mt-0.5 [&>div:has(>h2)>p]:text-[#c9ddfc]";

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
        correction: "Fix data",
        report: "Report",
        other: "Other",
      };
  return (
    <RadioGroup
      value={value}
      onValueChange={(val) => onChange(val as Topic)}
      aria-label={zh ? "反馈类型" : "Category"}
      className="grid grid-cols-5 gap-0 border-b border-[#d9e2ee]"
    >
      {categories.map((topic) => (
        <RadioGroupItem
          value={topic}
          key={topic}
          aria-label={categoryLabel(topic, zh)}
          title={categoryLabel(topic, zh)}
          className="group relative flex aspect-auto h-full w-full min-w-0 flex-col items-center gap-2 rounded-none border-0 px-0.5 pt-1.5 pb-3 text-meta text-slate-600 shadow-none transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-[3px] after:scale-x-0 after:bg-[#165de2] after:transition-transform after:duration-150 hover:bg-[#f4f8fe] focus-visible:z-10 focus-visible:ring-blue-300 data-[state=checked]:bg-linear-to-t data-[state=checked]:from-blue-50 data-[state=checked]:to-transparent data-[state=checked]:font-semibold data-[state=checked]:text-[#074ec5] data-[state=checked]:after:scale-x-100 motion-reduce:after:transition-none"
        >
          <span className="transition-transform group-data-[state=checked]:-translate-y-0.5 motion-reduce:transition-none">
            <TopicIcon topic={topic} />
          </span>
          <span className="my-auto text-center text-balance max-[460px]:hidden">
            {categoryLabel(topic, zh)}
          </span>
          <span className="min-[461px]:hidden">{short[topic]}</span>
        </RadioGroupItem>
      ))}
    </RadioGroup>
  );
}
