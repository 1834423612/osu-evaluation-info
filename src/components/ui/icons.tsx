"use client";
import { Icon, type IconProps } from "@iconify/react";
import type { CSSProperties, FC } from "react";
import { coreIcons } from "./icon-data";

export type AppIconProps = Omit<IconProps, "icon"> & {
  iconify?: string;
  icon?: string;
  size?: number | string;
  strokeWidth?: number;
  absoluteStrokeWidth?: boolean;
};
export type LucideIcon = FC<AppIconProps>;
export type LucideProps = AppIconProps;
/** One Iconify integration. Any collection:name string loads on demand; core UI renders offline. */
export function Iconify({
  iconify,
  icon,
  size = 20,
  width,
  height,
  strokeWidth = 1.75,
  absoluteStrokeWidth: _absoluteStrokeWidth,
  style,
  ...props
}: AppIconProps) {
  void _absoluteStrokeWidth;
  const name = iconify ?? icon ?? "lucide:circle";
  return (
    <Icon
      ssr={Boolean(coreIcons[name])}
      icon={coreIcons[name] ?? name}
      width={width ?? size}
      height={height ?? size}
      aria-hidden={
        props["aria-label"] || props["aria-labelledby"] ? undefined : true
      }
      {...props}
      style={{ "--icon-stroke-width": strokeWidth, ...style } as CSSProperties}
    />
  );
}
function namedIcon(name: string): LucideIcon {
  const Component: LucideIcon = (props) => (
    <Iconify {...props} iconify={name} />
  );
  Component.displayName = name;
  return Component;
}
// Compatibility for controls that pass an icon component as data. New views use Iconify with a name.
export const Bilibili = namedIcon("simple-icons:bilibili");
export const Activity = namedIcon("lucide:activity");
export const AlertCircle = namedIcon("lucide:alert-circle");
export const AlertTriangle = namedIcon("lucide:alert-triangle");
export const AlignLeft = namedIcon("lucide:align-left");
export const ArrowDownRight = namedIcon("lucide:arrow-down-right");
export const ArrowLeft = namedIcon("lucide:arrow-left");
export const ArrowRight = namedIcon("lucide:arrow-right");
export const ArrowRightLeft = namedIcon("lucide:arrow-right-left");
export const ArrowUp = namedIcon("lucide:arrow-up");
export const ArrowUpCircle = namedIcon("lucide:arrow-up-circle");
export const ArrowUpRight = namedIcon("lucide:arrow-up-right");
export const BadgeCheck = namedIcon("lucide:badge-check");
export const BarChart3 = namedIcon("lucide:bar-chart3");
export const Bell = namedIcon("lucide:bell");
export const BookOpen = namedIcon("lucide:book-open");
export const Bookmark = namedIcon("lucide:bookmark");
export const BriefcaseBusiness = namedIcon("lucide:briefcase-business");
export const Bug = namedIcon("lucide:bug");
export const Building2 = namedIcon("lucide:building2");
export const CalendarClock = namedIcon("lucide:calendar-clock");
export const CalendarDays = namedIcon("lucide:calendar-days");
export const Check = namedIcon("lucide:check");
export const CheckCircle2 = namedIcon("lucide:check-circle2");
export const CheckIcon = namedIcon("lucide:check-icon");
export const ChevronDown = namedIcon("lucide:chevron-down");
export const ChevronDownIcon = namedIcon("lucide:chevron-down-icon");
export const ChevronLeft = namedIcon("lucide:chevron-left");
export const ChevronRight = namedIcon("lucide:chevron-right");
export const ChevronUp = namedIcon("lucide:chevron-up");
export const ChevronUpIcon = namedIcon("lucide:chevron-up-icon");
export const Circle = namedIcon("lucide:circle");
export const CircleAlert = namedIcon("lucide:circle-alert");
export const CircleCheck = namedIcon("lucide:circle-check");
export const CircleHelp = namedIcon("lucide:circle-help");
export const CircleMinus = namedIcon("lucide:circle-minus");
export const CircleSlash = namedIcon("lucide:circle-slash");
export const Clock3 = namedIcon("lucide:clock3");
export const Cloud = namedIcon("lucide:cloud");
export const CloudAlert = namedIcon("lucide:cloud-alert");
export const CloudOff = namedIcon("lucide:cloud-off");
export const Copy = namedIcon("lucide:copy");
export const Database = namedIcon("lucide:database");
export const Download = namedIcon("lucide:download");
export const ExternalLink = namedIcon("lucide:external-link");
export const Eye = namedIcon("lucide:eye");
export const EyeOff = namedIcon("lucide:eye-off");
export const FileChartColumn = namedIcon("lucide:file-chart-column");
export const FileDown = namedIcon("lucide:file-down");
export const FileText = namedIcon("lucide:file-text");
export const FileUp = namedIcon("lucide:file-up");
export const Fingerprint = namedIcon("lucide:fingerprint");
export const FlaskConical = namedIcon("lucide:flask-conical");
export const Folder = namedIcon("lucide:folder");
export const FolderInput = namedIcon("lucide:folder-input");
export const FolderOpen = namedIcon("lucide:folder-open");
export const FolderOutput = namedIcon("lucide:folder-output");
export const FolderPen = namedIcon("lucide:folder-pen");
export const FolderPlus = namedIcon("lucide:folder-plus");
export const Gauge = namedIcon("lucide:gauge");
export const GitBranch = namedIcon("lucide:git-branch");
export const GitCommitHorizontal = namedIcon("lucide:git-commit-horizontal");
export const GitCompareArrows = namedIcon("lucide:git-compare-arrows");
export const Globe2 = namedIcon("lucide:globe2");
export const GraduationCap = namedIcon("lucide:graduation-cap");
export const GripVertical = namedIcon("lucide:grip-vertical");
export const HardDrive = namedIcon("lucide:hard-drive");
export const Hash = namedIcon("lucide:hash");
export const Heart = namedIcon("lucide:heart");
export const History = namedIcon("lucide:history");
export const Info = namedIcon("lucide:info");
export const KeyRound = namedIcon("lucide:key-round");
export const Languages = namedIcon("lucide:languages");
export const LaptopMinimal = namedIcon("lucide:laptop-minimal");
export const Layers = namedIcon("lucide:layers");
export const Layers3 = namedIcon("lucide:layers3");
export const LayoutGrid = namedIcon("lucide:layout-grid");
export const Library = namedIcon("lucide:library");
export const LibraryBig = namedIcon("lucide:library-big");
export const Link = namedIcon("lucide:link");
export const Link2 = namedIcon("lucide:link2");
export const List = namedIcon("lucide:list");
export const ListChecks = namedIcon("lucide:list-checks");
export const ListFilter = namedIcon("lucide:list-filter");
export const ListTree = namedIcon("lucide:list-tree");
export const LoaderCircle = namedIcon("lucide:loader-circle");
export const LockKeyhole = namedIcon("lucide:lock-keyhole");
export const LogOut = namedIcon("lucide:log-out");
export const Mail = namedIcon("lucide:mail");
export const MapPin = namedIcon("lucide:map-pin");
export const Maximize2 = namedIcon("lucide:maximize2");
export const MessageCircle = namedIcon("lucide:message-circle");
export const MessageSquare = namedIcon("lucide:message-square");
export const MessageSquareText = namedIcon("lucide:message-square-text");
export const Minimize2 = namedIcon("lucide:minimize2");
export const Minus = namedIcon("lucide:minus");
export const Monitor = namedIcon("lucide:monitor");
export const MonitorPlay = namedIcon("lucide:monitor-play");
export const Pause = namedIcon("lucide:pause");
export const Pencil = namedIcon("lucide:pencil");
export const Play = namedIcon("lucide:play");
export const Plus = namedIcon("lucide:plus");
export const Radar = namedIcon("lucide:radar");
export const ReceiptText = namedIcon("lucide:receipt-text");
export const RefreshCw = namedIcon("lucide:refresh-cw");
export const RotateCcw = namedIcon("lucide:rotate-ccw");
export const Route = namedIcon("lucide:route");
export const Save = namedIcon("lucide:save");
export const Search = namedIcon("lucide:search");
export const SearchX = namedIcon("lucide:search-x");
export const Send = namedIcon("lucide:send");
export const Settings2 = namedIcon("lucide:settings2");
export const Share2 = namedIcon("lucide:share2");
export const ShieldCheck = namedIcon("lucide:shield-check");
export const SlidersHorizontal = namedIcon("lucide:sliders-horizontal");
export const Smartphone = namedIcon("lucide:smartphone");
export const Sparkles = namedIcon("lucide:sparkles");
export const Square = namedIcon("lucide:square");
export const SquareDashed = namedIcon("lucide:square-dashed");
export const Star = namedIcon("lucide:star");
export const ThumbsDown = namedIcon("lucide:thumbs-down");
export const ThumbsUp = namedIcon("lucide:thumbs-up");
export const Trash2 = namedIcon("lucide:trash2");
export const TrendingUp = namedIcon("lucide:trending-up");
export const TriangleAlert = namedIcon("lucide:triangle-alert");
export const Upload = namedIcon("lucide:upload");
export const UploadCloud = namedIcon("lucide:upload-cloud");
export const UserRound = namedIcon("lucide:user-round");
export const Users = namedIcon("lucide:users");
export const UsersRound = namedIcon("lucide:users-round");
export const WandSparkles = namedIcon("lucide:wand-sparkles");
export const WholeWord = namedIcon("lucide:whole-word");
export const Wrench = namedIcon("lucide:wrench");
export const X = namedIcon("lucide:x");
export const XCircle = namedIcon("lucide:x-circle");
export const XIcon = namedIcon("lucide:x-icon");
