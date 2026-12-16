"use client";
import { useState } from "react";
import {
  Cloud,
  Monitor,
  ChevronDown,
  GitCompareArrows,
} from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  text,
  type Locale,
  localizedCampus,
  localizedTermCode,
} from "@/lib/i18n";
import { syncItemTitle, syncItemContext } from "@/lib/sync/items";
import {
  favoriteConflictDetails,
  type SyncDifference,
} from "@/lib/sync/differences";
import type { SyncConflict } from "@/lib/sync/model";
const fields: Record<string, [string, string]> = {
  plan: ["Plan", "规划"],
  planning: ["Planning", "学业规划"],
  primaryGoal: ["Active plan", "主方案"],
  studyGoal: ["Degree goal", "毕业目标"],
  placement: ["Course location", "课程安排"],
  draftCampus: ["Proposed campus", "草稿校区"],
  catalogPlacement: ["Confirmed placement", "已确认安排"],
  studySuggestion: ["Draft course", "课程草稿"],
  homeCampus: ["Home campus", "主修校区"],
  move: ["Start at Columbus", "转入 Columbus"],
  campusApproved: ["Campus change approved", "转校已批准"],
  admission: ["Admission", "专业录取"],
  regional: ["Additional campuses", "允许跨校"],
  regionalFrom: ["Cross-campus start", "跨校起始学期"],
  graduation: ["Graduation", "毕业学期"],
  education: ["General education", "通识版本"],
  tracks: ["Specialization", "培养方向"],
  theme: ["Theme", "主题"],
  summer: ["Summer", "夏季排课"],
  language: ["Language", "语言"],
  honors: ["Honors", "荣誉课程"],
  limit: ["Credits per term", "学期学分上限"],
  target: ["Credit target", "目标学分"],
  forecast: ["Forecast", "开课预测"],
  civicExempt: ["Civic exemption", "公民素养豁免"],
  complete: ["Plan to graduation", "排至毕业"],
  connection: ["Connections course", "衔接课程"],
  recentEarthScience: ["Recent earth science credit", "近期地球科学学分"],
  favorites: ["Favorites", "收藏"],
  appliedVersion: ["Program version", "培养方案版本"],
  programs: ["Programs", "专业"],
  semesters: ["Semesters", "学期"],
  schedule: ["Schedule", "日程"],
  calendars: ["Calendars", "日历"],
  officialCalendarPresentation: ["Official calendar display", "官方校历显示"],
  mode: ["Display mode", "显示模式"],
  events: ["Events", "事件"],
  requirements: ["Requirements", "要求"],
  scenarios: ["Plans", "方案"],
  placements: ["Course placements", "课程安排"],
  allocations: ["Requirement assignments", "要求分配"],
  start: ["Start", "开始"],
  end: ["End", "结束"],
  credits: ["Credits", "学分"],
  status: ["Status", "状态"],
  saved: ["Saved status", "收藏状态"],
  kind: ["Type", "类型"],
  name: ["Name", "名称"],
  title: ["Title", "标题"],
  description: ["Description", "说明"],
  icon: ["Icon", "图标"],
  tags: ["Tags", "标签"],
  members: ["Collection members", "分类成员"],
  sections: ["Sections", "班级"],
  section: ["Section", "班级"],
  meetings: ["Meetings", "上课安排"],
  instructors: ["Instructors", "教师"],
  courses: ["Courses", "课程"],
  startTime: ["Start time", "开始时间"],
  endTime: ["End time", "结束时间"],
  startDate: ["Start date", "开始日期"],
  endDate: ["End date", "结束日期"],
  days: ["Weekdays", "星期"],
  location: ["Location", "地点"],
  catalogNumber: ["Course number", "课程号"],
  classNumber: ["Class number", "班号"],
  sectionIdentifier: ["Section identifier", "教学班编号"],
  subject: ["Subject code", "学科代码"],
  subjectName: ["Subject name", "学科名称"],
  courseLabel: ["Course code", "课程代码"],
  courseTitle: ["Course title", "课程名称"],
  courseId: ["Course ID", "课程标识"],
  courseIds: ["Course IDs", "课程标识"],
  officialCourseId: ["Official course ID", "官方课程标识"],
  courseOfferingNumber: ["Course offering number", "开课编号"],
  termCode: ["Term code", "学期代码"],
  termName: ["Term name", "学期名称"],
  campusCode: ["Campus code", "校区代码"],
  sessionCode: ["Session code", "学期阶段代码"],
  code: ["Syllabus code", "大纲代码"],
  entityId: ["Syllabus entity ID", "大纲实体标识"],
  termId: ["Term ID", "学期标识"],
  subtitle: ["Subtitle", "副标题"],
  visibility: ["Visibility", "可见范围"],
  hasUploads: ["Has attachments", "含附件"],
  sectionsPartial: ["Partial section list", "班级列表不完整"],
  academicCareers: ["Academic careers", "学业层次"],
  reason: ["Archive reason", "归档原因"],
  snapshotAt: ["Snapshot date", "快照日期"],
  label: ["Label", "标签"],
  username: ["Username", "用户名"],
  department: ["Department", "院系"],
  quality: ["Quality rating", "质量评分"],
  difficulty: ["Difficulty rating", "难度评分"],
  reviewCount: ["Review count", "评价数"],
  component: ["Component", "教学形式"],
  instructionMode: ["Instruction mode", "授课方式"],
  session: ["Session", "学期阶段"],
  campus: ["Campus", "校区"],
  term: ["Term", "学期"],
  email: ["Email", "邮箱"],
  creditsMin: ["Minimum credits", "最低学分"],
  creditsMax: ["Maximum credits", "最高学分"],
  academicCareer: ["Academic career", "学业层次"],
  attributes: ["Attributes", "课程属性"],
  acknowledged: ["Acknowledged version", "已确认版本"],
  latest: ["Latest version", "最新版本"],
  createdAt: ["Created at", "创建时间"],
  updatedAt: ["Updated at", "更新时间"],
  checkedAt: ["Last checked", "最近检查时间"],
  savedAt: ["Saved at", "收藏时间"],
  modifiedAt: ["Modified at", "修改时间"],
  snapshotId: ["Snapshot", "快照"],
  entry: ["Syllabus", "课程大纲"],
  course: ["Course", "课程"],
  archive: ["Archive", "归档"],
  rmp: ["RMP profile", "RMP 资料"],
  order: ["Order", "顺序"],
  campuses: ["Campuses", "校区"],
  id: ["ID", "标识"],
};
function fieldLabel(path: string[], locale: Locale) {
  return path
    .map((key) =>
      Object.hasOwn(fields, key) ? text(locale, ...fields[key]) : key,
    )
    .join(" · ");
}
function valueLabel(value: unknown, locale: Locale, saved: boolean): string {
  if (typeof value === "boolean")
    return saved
      ? value
        ? text(locale, "Saved", "已收藏")
        : text(locale, "Not saved", "未收藏")
      : value
        ? text(locale, "Yes", "是")
        : text(locale, "No", "否");
  if (value === undefined)
    return text(locale, "Absent from this version", "此版本无此项");
  if (value === null) return text(locale, "Not set", "未设置");
  if (value === "") return text(locale, "Empty", "空白");
  if (Array.isArray(value))
    return value.length
      ? value.map((entry) => valueLabel(entry, locale, false)).join("\n")
      : text(locale, "None", "无");
  if (typeof value === "object") {
    const entries = Object.entries(value).filter(([key]) => key !== "id");
    return entries
      .map(
        ([key, entry]) =>
          `${fieldLabel([key], locale)} · ${valueLabel(entry, locale, false)}`,
      )
      .join("\n");
  }
  return String(value);
}
export function Difference({
  difference,
  locale,
  sideLabels,
}: {
  difference: SyncDifference;
  locale: Locale;
  sideLabels?: { local: string; cloud: string };
}) {
  const label = fieldLabel(difference.path, locale);
  function display(value: unknown) {
    const field = difference.path.at(-1);
    if (
      (field === "studyGoal" || field === "primaryGoal") &&
      value &&
      typeof value === "object"
    ) {
      const other = (
        value === difference.local ? difference.cloud : difference.local
      ) as Record<string, unknown> | undefined;
      return Object.entries(value)
        .filter(
          ([key, v]) =>
            ["campus", "move", "campusApproved"].includes(key) ||
            JSON.stringify(v) !== JSON.stringify(other?.[key]),
        )
        .map(([key, v]) => {
          const name =
            key === "entry"
              ? text(locale, "Entry term", "入学学期")
              : fieldLabel([key], locale);
          const caption =
            key === "campus" && typeof v === "string"
              ? localizedCampus(v, locale)
              : key === "regional" && Array.isArray(v) && v.length
                ? v.map((c) => localizedCampus(c, locale)).join(", ")
                : key === "move" && v === ""
                  ? text(locale, "No change", "不转校")
                  : typeof v === "string" && /^1\d{2}[248]$/.test(v)
                    ? localizedTermCode(v, locale)
                    : valueLabel(v, locale, false);
          return name + " · " + caption;
        })
        .join("\n");
    }
    if (
      typeof value === "string" &&
      ["checkedAt", "savedAt", "modifiedAt", "updatedAt", "createdAt"].includes(
        field ?? "",
      ) &&
      /^\d{4}-\d{2}-\d{2}T/.test(value)
    ) {
      const date = new Date(value);
      if (Number.isFinite(date.getTime()))
        return (
          <time dateTime={value} title={value}>
            {new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              fractionalSecondDigits: 3,
              hourCycle: "h23",
              timeZone: "UTC",
              timeZoneName: "short",
            }).format(date)}
          </time>
        );
    }
    return valueLabel(value, locale, difference.path[0] === "saved");
  }
  return (
    <div
      className="min-w-0 space-y-1 py-2"
      data-sync-field={difference.path.join(".")}
    >
      <p
        className="text-control font-semibold text-foreground"
        title={difference.recordKeys?.join(" / ")}
      >
        {label}
      </p>
      {difference.path.at(-1) === "primaryGoal" && (
        <p className="mb-2 text-meta text-muted-foreground">
          {text(
            locale,
            "Choose the plan to open. The other stays available as a separate plan.",
            "选择要打开的主方案。另一份将保留为独立方案。",
          )}
        </p>
      )}
      {difference.path.at(-1) === "studyGoal" && (
        <p className="mb-2 text-meta text-muted-foreground">
          {text(
            locale,
            "All goal settings, including the move date and approval, stay together.",
            "整套毕业目标会一起保留，包括转校日期与批准状态。",
          )}
        </p>
      )}
      <dl className="grid min-w-0 grid-cols-2 divide-x divide-border overflow-hidden rounded-md border border-border bg-[#eff4fb] [&>div:first-child]:bg-[#edf7f3]">
        {(["local", "cloud"] as const).map((side) => (
          <div key={side} className="min-w-0 px-2 py-2 sm:px-3">
            <dt className="mb-1 flex flex-wrap items-center gap-1 text-meta font-semibold text-foreground">
              {side === "local" ? (
                <Monitor size={14} aria-hidden />
              ) : (
                <Cloud size={14} aria-hidden />
              )}
              {sideLabels?.[side] ??
                (side === "local"
                  ? text(locale, "This device", "本机")
                  : text(locale, "Cloud", "云端"))}
              {difference.listDifference
                ? text(locale, " · only in this version", " · 此版本独有")
                : ""}
            </dt>
            <dd className="max-h-40 overflow-auto text-control [overflow-wrap:anywhere] break-words whitespace-pre-wrap text-foreground tabular-nums">
              {display(difference[side])}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
function Conflict({
  conflict,
  locale,
  disabled,
  onChoose,
}: {
  conflict: SyncConflict;
  locale: Locale;
  disabled: boolean;
  onChoose?: (
    conflict: SyncConflict,
    choice: "local" | "cloud" | "both",
  ) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const item = conflict.local ?? conflict.remote.item;
  const { changes, timestamps } = favoriteConflictDetails(
    conflict.local,
    conflict.remote.item,
  );
  const visible = expanded ? changes : changes.slice(0, 2);
  const timeOnly = !changes.length && timestamps.length > 0;
  return (
    <article className="my-3 min-w-0 space-y-2 rounded-lg border border-border bg-card p-3 sm:p-4">
      <div className="flex items-start gap-2">
        <GitCompareArrows
          className="mt-0.5 shrink-0 text-[#865415]"
          size={18}
          aria-hidden
        />
        <div className="min-w-0">
          <h4 className="text-card-title font-semibold [overflow-wrap:anywhere] break-words text-foreground">
            {item
              ? syncItemTitle(item)
              : text(locale, "Saved item", "收藏项目")}
          </h4>
          <p
            className="mt-1 text-meta break-words text-muted-foreground"
            title={conflict.key}
          >
            {[
              item?.kind === "syllabus" &&
                text(locale, "Saved syllabus", "已收藏的大纲"),
              item?.kind === "collection"
                ? text(locale, "Collection", "收藏夹")
                : item && syncItemContext(item),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      {timeOnly && (
        <p className="text-control text-foreground">
          {text(
            locale,
            "The course number, class number and syllabus versions match.",
            "两边的课程号、班号和大纲版本一致。",
          )}{" "}
          {timestamps.length === 2
            ? text(
                locale,
                "Only the save and last check times differ.",
                "仅收藏时间和最近检查时间不同。",
              )
            : timestamps[0].path[0] === "checkedAt"
              ? text(
                  locale,
                  "Only the last check time differs.",
                  "仅最近检查时间不同。",
                )
              : text(locale, "Only the save time differs.", "仅收藏时间不同。")}
        </p>
      )}
      <div className="min-w-0">
        {visible.map((difference) => (
          <Difference
            key={difference.path.join(".")}
            difference={difference}
            locale={locale}
          />
        ))}
      </div>
      {changes.length > 2 ? (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown size={14} className={expanded ? "rotate-180" : ""} />
          {expanded
            ? text(locale, "Show fewer fields", "收起字段")
            : text(
                locale,
                `Compare all ${changes.length} fields`,
                `查看全部 ${changes.length} 处差异`,
              )}
        </Button>
      ) : null}
      {!!timestamps.length && (
        <details
          className="text-meta text-muted-foreground"
          open={timeOnly || undefined}
        >
          <summary className="w-fit cursor-pointer rounded-sm py-1 font-medium focus-visible:outline-2 focus-visible:outline-primary">
            {text(locale, "Save and check times", "收藏与检查时间")}
          </summary>
          {timestamps.map((difference) => (
            <Difference
              key={difference.path[0]}
              difference={difference}
              locale={locale}
            />
          ))}
        </details>
      )}
      {onChoose && (
        <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 [&>button]:h-auto [&>button]:min-h-11 [&>button]:px-1 [&>button]:whitespace-normal [&>button:nth-child(3)]:col-span-2">
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => onChoose(conflict, "local")}
          >
            <Monitor size={15} />
            {text(locale, "Keep device", "保留本机")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => onChoose(conflict, "cloud")}
          >
            <Cloud size={15} />
            {text(locale, "Use cloud", "使用云端")}
          </Button>
          {conflict.local?.kind === "collection" &&
          conflict.remote.item?.kind === "collection" ? (
            <Button
              variant="ghost"
              disabled={disabled}
              onClick={() => onChoose(conflict, "both")}
            >
              {text(locale, "Keep both collections", "保留两个分类")}
            </Button>
          ) : null}
        </div>
      )}
    </article>
  );
}
export function SyncConflicts({
  conflicts,
  locale,
  disabled,
  onChoose,
}: {
  conflicts: SyncConflict[];
  locale: Locale;
  disabled: boolean;
  onChoose?: (
    conflict: SyncConflict,
    choice: "local" | "cloud" | "both",
  ) => void;
}) {
  const [limit, setLimit] = useState(3);
  return (
    <section
      className="mt-4 min-w-0 border-t border-border pt-3"
      data-telemetry-private
      aria-label={text(locale, "Sync conflicts", "同步冲突")}
    >
      <h3 className="mb-1 text-card-title font-semibold text-[#865415]">
        {onChoose
          ? text(locale, "Choose a version", "选择保留的版本")
          : text(locale, "Conflicting changes", "冲突改动")}
      </h3>
      <p role="status" className="mb-2 text-meta text-muted-foreground">
        {text(
          locale,
          `${conflicts.length} ${conflicts.length === 1 ? "item" : "items"} to compare`,
          `${conflicts.length} 项收藏待比较`,
        )}
      </p>
      {conflicts.slice(0, limit).map((conflict) => (
        <Conflict
          key={conflict.key}
          conflict={conflict}
          locale={locale}
          disabled={disabled}
          onChoose={onChoose}
        />
      ))}
      {conflicts.length > limit ? (
        <Button variant="outline" onClick={() => setLimit(limit + 3)}>
          {text(
            locale,
            `Show more (${conflicts.length - limit} remaining)`,
            `继续查看（剩余 ${conflicts.length - limit} 项）`,
          )}
        </Button>
      ) : null}
    </section>
  );
}
