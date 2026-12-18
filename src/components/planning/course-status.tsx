import {
  Check,
  Clock3,
  CalendarDays,
  SquareDashed,
  CircleHelp,
  CircleSlash,
  XCircle,
  CircleMinus,
  RotateCcw,
  Circle,
} from "@/components/ui/icons";
import type { PlanCourse } from "@/lib/planning/model";
import { text, type Locale } from "@/lib/i18n";
const states = {
  registered: { Icon: Check, en: "Registered", zh: "已注册" },
  "dropped-no-w": {
    Icon: CircleMinus,
    en: "Dropped · no W",
    zh: "退课 · 无 W",
  },
  "withdrawn-w": { Icon: CircleSlash, en: "Withdrawn · W", zh: "退课 · 有 W" },
  completed: { Icon: Check, en: "Completed", zh: "已完成" },
  "in-progress": { Icon: Clock3, en: "In progress", zh: "进行中" },
  planned: { Icon: CalendarDays, en: "Planned", zh: "计划" },
  placeholder: {
    Icon: SquareDashed,
    en: "Choose a course",
    zh: "占位符 · 待选课",
  },
  unknown: { Icon: CircleHelp, en: "Status unavailable", zh: "状态未提供" },
  withdrawn: { Icon: CircleSlash, en: "Withdrawn · W", zh: "退课 · W" },
  dropped: { Icon: CircleMinus, en: "Dropped", zh: "已退选" },
  failed: { Icon: XCircle, en: "Not passed", zh: "未通过" },
  repeated: { Icon: RotateCcw, en: "Retake", zh: "重修" },
  remaining: { Icon: Circle, en: "Remaining", zh: "待完成" },
} as const;
export function CourseStatus({
  status,
  locale,
  iconOnly = false,
  manual = false,
}: {
  status:
    | PlanCourse["status"]
    | NonNullable<PlanCourse["userStatus"]>
    | "placeholder"
    | "repeated"
    | "remaining";
  locale: Locale;
  iconOnly?: boolean;
  manual?: boolean;
}) {
  const { Icon, en, zh } = states[status];
  const label =
    (manual ? text(locale, "Manual · ", "手动 · ") : "") +
    (manual && status === "completed"
      ? text(locale, "Finished", "已结课")
      : text(locale, en, zh));
  return (
    <span
      className="inline-flex w-[fit-content] shrink-0 items-center gap-[5px] rounded-[5px] p-[3px_6px] text-meta leading-[18px] font-medium [color:var(--status-color)] [--status-color:var(--muted)] [background:color-mix(in_srgb,_var(--status-color)_9%,_var(--surface))] [&[data-icon-only='true']]:p-[5px] [&[data-icon-only='true']]:[border:1px_solid_color-mix(in_srgb,_var(--status-color)_45%,_transparent)] [&[data-status='completed']]:[--status-color:var(--positive,_#18866b)] [&[data-status='dropped']]:[--status-color:#7b6385] [&[data-status='dropped-no-w']]:[--status-color:#7b6385] [&[data-status='failed']]:[--status-color:var(--primary)] [&[data-status='in-progress']]:[--status-color:#c56819] [&[data-status='placeholder']]:[--status-color:#946c12] [&[data-status='planned']]:[--status-color:#326cb3] [&[data-status='registered']]:[--status-color:var(--positive,_#18866b)] [&[data-status='remaining']]:[--status-color:var(--accent-foreground)] [&[data-status='repeated']]:[--status-color:#7d56b7] [&[data-status='withdrawn']]:[--status-color:#b54e68] [&[data-status='withdrawn-w']]:[--status-color:#b54e68]"
      data-status={status}
      data-icon-only={iconOnly}
      title={label}
      aria-label={iconOnly ? label : undefined}
    >
      <Icon size={14} aria-hidden="true" />
      {!iconOnly && label}
    </span>
  );
}
