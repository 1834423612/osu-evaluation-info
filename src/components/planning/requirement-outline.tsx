import {
  useId,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/utils";

// Shorten a repeated family heading only when every listed alternative
// names a more specific course. Callers keep the original in source details.
export function branchTitle(
  title: string,
  parent: string | undefined,
  options: string[],
) {
  const prefix = title.match(/^[A-Z][A-Z& ]+ \d{4}(?=\s)/)?.[0];
  if (
    !prefix ||
    !parent?.startsWith(prefix + " ") ||
    !options.length ||
    !options.every((code) => code.startsWith(prefix + "."))
  )
    return title;
  return title.slice(prefix.length).trim() || title;
}

export function OutlineSearch({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (query: string) => void;
}) {
  return (
    <label className="flex min-h-11 min-w-0 flex-[1_1_14rem] items-center gap-2 rounded-md border border-border bg-card px-3 text-muted-foreground focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
      <Iconify iconify="lucide:search" size={16} className="shrink-0" />
      <SearchField
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onValueChange={onChange}
        className="min-h-10 w-full min-w-0 border-0 bg-transparent p-0 text-control text-foreground focus-visible:outline-none"
      />
    </label>
  );
}

// These are nested disclosures, not a tree widget. Keep the normal tab order
// for Add, source details and other controls embedded in an expanded branch.
function moveFocus(event: KeyboardEvent<HTMLUListElement>) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !(event.target instanceof HTMLElement)
  )
    return;
  const selector = "button[data-tree-nav]:not(:disabled)";
  const current = event.target.closest<HTMLButtonElement>(selector);
  if (!current || !event.currentTarget.contains(current)) return;
  const expanded = current.getAttribute("aria-expanded");
  let target: HTMLElement | null | undefined;
  switch (event.key) {
    case "ArrowDown":
    case "ArrowUp":
    case "Home":
    case "End": {
      const buttons = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>(selector),
      );
      if (event.key === "Home") target = buttons[0];
      else if (event.key === "End") target = buttons.at(-1);
      else
        target =
          buttons[
            buttons.indexOf(current) + (event.key === "ArrowDown" ? 1 : -1)
          ];
      break;
    }
    case "ArrowRight": {
      if (expanded === null) return;
      if (expanded === "false") current.click();
      else {
        const panel = current.ownerDocument.getElementById(
          current.getAttribute("aria-controls") ?? "",
        );
        target =
          panel?.querySelector<HTMLElement>(selector) ??
          panel?.querySelector<HTMLElement>("button:not(:disabled), a[href]") ??
          panel?.querySelector<HTMLElement>("summary");
      }
      break;
    }
    case "ArrowLeft":
      if (expanded === "true") current.click();
      else
        target = current
          .closest("li")
          ?.parentElement?.closest("li")
          ?.querySelector<HTMLButtonElement>(selector);
      break;
    default:
      return;
  }
  event.preventDefault();
  target?.focus();
}

export function RequirementOutline({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <ul
      onKeyDown={moveFocus}
      aria-label={label}
      className="@container/outline m-0 min-w-0 list-none p-0"
    >
      {children}
    </ul>
  );
}

// The incoming line inherits the parent's hue. Stop it at the final sibling,
// even when that sibling has a long list of children of its own.
export function OutlineItem({
  depth,
  nodeId,
  children,
}: {
  depth: number;
  nodeId?: string;
  children: ReactNode;
}) {
  return (
    <li
      data-tree-node={nodeId}
      className={cn(
        "relative m-0 min-w-0 list-none",
        !depth
          ? "not-first:mt-3"
          : "ps-(--twig) pt-1 [--rail-height:100%] last:[--rail-height:1.625rem]",
        depth > 0 &&
          (depth < 4
            ? "[--twig:0.5rem] @min-[540px]/outline:[--twig:1rem]"
            : depth < 8
              ? "[--twig:0.25rem] @min-[540px]/outline:[--twig:0.5rem]"
              : "[--twig:0.125rem]"),
      )}
    >
      {depth > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute start-0 top-0 h-(--rail-height) w-(--twig) border-s border-current text-[oklch(72%_0.04_var(--tree-hue))] after:absolute after:inset-x-0 after:top-[1.625rem] after:border-t after:border-current"
        />
      )}
      {children}
    </li>
  );
}

export function OutlineEvidence({
  label,
  title,
  open,
  children,
}: {
  label: string;
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/source">
      <summary
        className="absolute end-0 top-0 grid size-11 cursor-pointer list-none place-items-center rounded-sm text-muted-foreground group-open/source:text-primary hover:text-primary [&::-webkit-details-marker]:hidden"
        aria-label={label + " · " + title}
        title={label}
      >
        <Iconify iconify="lucide:info" size={16} />
      </summary>
      <div className="grid min-w-0 gap-1 px-3 py-2 text-meta wrap-anywhere text-muted-foreground [&_p]:m-0">
        {children}
      </div>
    </details>
  );
}

type BranchProps = {
  nodeId: string;
  depth: number;
  title: ReactNode;
  metadata?: ReactNode;
  status?: ReactNode;
  match?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  evidence?: ReactNode;
  details?: ReactNode;
  children?: ReactNode;
};

export function OutlineBranch({
  nodeId,
  depth,
  title,
  metadata,
  status,
  match,
  expanded,
  onToggle,
  evidence,
  details,
  children,
}: BranchProps) {
  const id = useId();
  const headerId = id + "-header";
  const panelId = id + "-panel";
  const isStatic = expanded === undefined;
  const Row = isStatic ? "div" : "button";
  // Spread adjacent levels around the hue wheel. Lightness stays constant so
  // level color never competes with the separate progress indicator.
  const tone = { "--tree-hue": (145 + depth * 137.5) % 360 } as CSSProperties;
  return (
    <OutlineItem nodeId={nodeId} depth={depth}>
      <div className="relative min-w-0" style={tone}>
        <Row
          {...(!isStatic && {
            type: "button" as const,
            "data-tree-nav": "",
            "data-rule-id": nodeId,
            "aria-controls": panelId,
          })}
          id={headerId}
          aria-expanded={expanded}
          onClick={onToggle}
          className={cn(
            "grid min-h-11 w-full min-w-0 scroll-mt-32 grid-cols-[1rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-sm border px-2 py-2 text-start text-[oklch(35%_0.06_var(--tree-hue))]",
            depth
              ? "border-[oklch(89%_0.025_var(--tree-hue))] bg-[oklch(96.5%_0.016_var(--tree-hue))]"
              : "border-[#cdd8ce] bg-[#f4f6f2]",
            !isStatic &&
              "hover:border-current focus-visible:outline-2 focus-visible:outline-ring",
            status &&
              "grid-cols-[1rem_auto_minmax(0,1fr)] @min-[540px]/outline:grid-cols-[1rem_minmax(0,1fr)_auto_auto]",
            match && "border-current",
            status && "@min-[540px]/outline:pe-11",
            expanded && evidence && "pe-11",
          )}
        >
          <Iconify
            iconify={
              isStatic
                ? "lucide:book-open"
                : expanded
                  ? "lucide:chevron-down"
                  : "lucide:chevron-right"
            }
            size={16}
            strokeWidth={2.25}
            className={cn(
              "mt-1 self-start",
              status && "row-span-2 @min-[540px]/outline:row-span-1",
            )}
          />
          <span className="col-start-2 col-end-[-1] flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 wrap-anywhere @min-[540px]/outline:col-end-3">
            <span
              className={cn(
                "min-w-0",
                depth
                  ? "text-control font-medium"
                  : "text-card-title font-semibold",
              )}
            >
              {title}
            </span>
            {metadata && (
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-meta text-muted-foreground">
                {metadata}
              </span>
            )}
          </span>
          {status}
        </Row>
        {!isStatic && (
          <div id={panelId} hidden={!expanded}>
            {expanded && (
              <>
                {evidence}
                {details}
                {children && (
                  <ul
                    aria-labelledby={headerId}
                    className={cn(
                      "m-0 min-w-0 list-none p-0",
                      depth < 3
                        ? "ms-2 @min-[540px]/outline:ms-4"
                        : depth < 7
                          ? "ms-1 @min-[540px]/outline:ms-2"
                          : "ms-0",
                    )}
                  >
                    {children}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </OutlineItem>
  );
}
