import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { CollectionIcon } from "@/components/saved/collection-icon";
import {
  text,
  countLabel,
  localizedTerm,
  localizedCampus,
  type Locale,
} from "@/lib/i18n";
import { inlineMarks, safeImage, type Candidate } from "@/lib/lists/editor";
import type { ListSummary } from "@/lib/lists/model";
import { NotebookPrint } from "./notebooks";
import { explain } from "./client";

export function listHref(id: string) {
  return ("/lists/" + encodeURIComponent(id)) as `/lists/${string}`;
}

export function Problem({
  code,
  locale,
  retry,
}: {
  code: string;
  locale: Locale;
  retry?: () => void;
}) {
  const account = ["unauthorized", "institution_required"].includes(code);
  return (
    <div
      role={account ? "status" : "alert"}
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-y border-dashed border-[#d9c8b9] bg-[#fff6e6] px-4 py-3 text-control text-[#533523]"
    >
      <Iconify
        iconify={account ? "lucide:lock-keyhole" : "lucide:circle-alert"}
        className="shrink-0"
      />
      <span className="min-w-0 flex-1 basis-44">{explain(code, locale)}</span>
      {account ? (
        <Button variant="link" asChild>
          <Link href="/account">{text(locale, "My account", "我的账号")}</Link>
        </Button>
      ) : (
        retry && (
          <Button variant="link" onClick={retry}>
            {text(locale, "Retry", "重试")}
          </Button>
        )
      )}
    </div>
  );
}

export function Cover({
  value,
  size = 84,
  fluid = false,
}: {
  value: ListSummary["cover"];
  size?: number;
  fluid?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const symbol = value.kind === "icon" ? value.icon : "lucide:book-open";
  return (
    <span
      aria-hidden
      className="relative isolate grid aspect-square shrink-0 place-items-center overflow-hidden rounded-[3px] bg-[#6d3d58] text-white shadow-[0_2px_3px_#2913151a,0_8px_16px_-9px_#29131555] outline-1 -outline-offset-1 outline-black/10"
      style={{
        width: fluid ? "100%" : size,
        ...(value.kind === "icon"
          ? { color: value.color, backgroundColor: value.background }
          : {}),
      }}
    >
      {value.kind === "url" && safeImage(value.url) && failed !== value.url ? (
        // External covers must not pass through the server's image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={value.url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          width={size}
          height={size}
          onError={() => setFailed(value.url)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <>
          <NotebookPrint icon={symbol} />
          <CollectionIcon
            icon={symbol}
            className="relative left-[2%] size-[43%]"
            size={Math.round(size * 0.43)}
          />
        </>
      )}
    </span>
  );
}

export function RichText({ value }: { value: string }) {
  const rows = value.split(/\r?\n/);
  return (
    <div className="max-w-[68ch] space-y-1 text-control leading-relaxed wrap-anywhere whitespace-pre-wrap text-[#453d43]">
      {rows.map((row, i) => {
        const bullet = row.startsWith("- ");
        return (
          <div key={i} className={bullet ? "pl-5 -indent-4" : undefined}>
            {bullet ? "•  " : null}
            {inlineMarks(bullet ? row.slice(2) : row).map((part, j) =>
              part.kind === "strong" ? (
                <strong key={j}>{part.value}</strong>
              ) : part.kind === "em" ? (
                <em key={j}>{part.value}</em>
              ) : (
                part.value
              ),
            )}
            {!row && <br />}
          </div>
        );
      })}
    </div>
  );
}

export function itemContext(row: Candidate, locale: Locale) {
  const term = row.term.replace(
    /^1(\d{2})([248])$/,
    (_, year: string, season: string) =>
      (season === "2" ? "Spring" : season === "4" ? "Summer" : "Autumn") +
      " 20" +
      year,
  );
  return [
    localizedTerm(term, locale),
    localizedCampus(row.campus, locale),
    row.classNumber && "#" + row.classNumber,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ListByline({
  row,
  locale,
  columns = false,
}: {
  row: ListSummary;
  locale: Locale;
  columns?: boolean;
}) {
  return (
    <span
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta wrap-anywhere tabular-nums ${columns ? "lg:grid lg:w-[21rem] lg:grid-cols-[minmax(0,1fr)_5rem_6rem]" : ""}`}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
        <Iconify iconify="lucide:user-round" className="shrink-0" size={15} />
        {row.author || text(locale, "Anonymous", "匿名")}
      </span>
      <span className="inline-flex items-center gap-1">
        <Iconify iconify="lucide:list" size={15} />
        {countLabel(locale, row.itemCount, "item", "items", "项")}
      </span>
      <span className="inline-flex items-center gap-1">
        <Iconify
          iconify="lucide:bookmark"
          className={row.following ? "[&_path]:fill-current" : undefined}
          size={14}
        />
        {countLabel(locale, row.followers, "save", "saves", "人收藏")}
      </span>
      {row.archived ? (
        <span>{text(locale, "Archived", "已归档")}</span>
      ) : (
        row.visibility === "private" && (
          <span className="inline-flex items-center gap-1">
            <Iconify iconify="lucide:lock-keyhole" size={14} />
            {text(locale, "Private", "私有")}
          </span>
        )
      )}
    </span>
  );
}

export function audience(row: ListSummary, locale: Locale) {
  return (
    [
      row.major,
      row.career,
      row.year &&
        (/^\d+$/.test(row.year)
          ? text(locale, "Year " + row.year, "第 " + row.year + " 年")
          : row.year),
      row.term
        ? localizedTerm(row.term, locale)
        : "content" in row &&
            (row as import("@/lib/lists/model").ListDetail).content?.study
          ? text(locale, "Semester plan", "分学期编排")
          : text(locale, "Any term", "不限学期"),
      row.session,
    ]
      .filter(Boolean)
      .join(" · ") || text(locale, "Any term", "不限学期")
  );
}

export function ListLink({
  row,
  locale,
  compact = false,
  gallery = false,
}: {
  row: ListSummary;
  locale: Locale;
  compact?: boolean;
  gallery?: boolean;
}) {
  if (gallery)
    return (
      <Link
        href={listHref(row.id)}
        prefetch={false}
        className="group flex h-full min-w-0 flex-col outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="relative block motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover:-translate-y-1">
          <Cover value={row.cover} size={240} fluid />
          {row.owned && row.lineage && (
            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-[#fcf9f3]/95 px-2 py-1 text-meta font-semibold text-[#393145] shadow-sm">
              <Iconify
                iconify={
                  row.lineage === "fork"
                    ? "lucide:git-branch"
                    : "lucide:book-open"
                }
                size={14}
              />
              {row.lineage === "fork"
                ? text(locale, "Copy", "副本")
                : text(locale, "Original", "主课单")}
            </span>
          )}
          <span className="absolute right-2 bottom-3 flex items-center gap-1 rounded-sm bg-[#19141b]/85 px-1.5 py-0.5 text-meta font-medium text-white tabular-nums sm:right-3 sm:bottom-4 sm:px-2 sm:py-1">
            <Iconify iconify="lucide:list" size={14} />
            {countLabel(locale, row.itemCount, "item", "items", "项")}
          </span>
        </span>
        <span className="mt-3 line-clamp-2 text-card-title font-bold text-balance wrap-anywhere group-hover:text-primary">
          {row.title}
        </span>
        <span className="mt-1 line-clamp-2 text-meta wrap-anywhere text-muted-foreground">
          {audience(row, locale)}
        </span>
        <span className="mt-auto flex items-center gap-1 pt-2 text-meta text-[#5d5660]">
          {row.archived ? (
            <span>{text(locale, "Archived", "已归档")}</span>
          ) : (
            row.visibility === "private" && (
              <Iconify
                iconify="lucide:lock-keyhole"
                className="shrink-0"
                aria-label={text(locale, "Private", "私有")}
                size={14}
              />
            )
          )}
          <span className="truncate font-medium">
            {row.author || text(locale, "Anonymous", "匿名")}
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 tabular-nums">
            <Iconify
              iconify="lucide:bookmark"
              size={14}
              className={
                row.following ? "text-primary [&_path]:fill-primary" : undefined
              }
              aria-label={text(locale, "Saves", "收藏数")}
            />
            {row.followers}
          </span>
        </span>
      </Link>
    );
  return (
    <Link
      href={listHref(row.id)}
      prefetch={false}
      className="group flex min-w-0 flex-1 basis-60 items-center gap-3 py-2 hover:bg-[#f7f2e9] focus-visible:outline-2 focus-visible:outline-ring sm:gap-4"
    >
      <Cover value={row.cover} size={compact ? 52 : 82} />
      <span
        className={
          compact
            ? "grid min-w-0 flex-1 gap-1 wrap-anywhere"
            : "grid min-w-0 flex-1 gap-1.5 wrap-anywhere md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-x-6"
        }
      >
        <span className="line-clamp-2 text-card-title font-bold text-pretty group-hover:text-primary">
          {row.owned && row.lineage && !compact && (
            <span className="mr-2 rounded bg-[#e7f2ee] px-1.5 py-0.5 align-middle text-meta font-medium text-[#235950]">
              {row.lineage === "fork"
                ? text(locale, "Copy", "副本")
                : text(locale, "Original", "主课单")}
            </span>
          )}
          {row.title}
        </span>
        {!compact && (
          <span className="line-clamp-2 text-meta text-muted-foreground md:col-start-1">
            {audience(row, locale)}
            {!!row.tags?.length && (
              <span className="ml-2 font-medium text-[#7a3643]">
                {row.tags.map((tag) => "#" + tag).join("  ")}
              </span>
            )}
          </span>
        )}
        <span
          className={
            compact
              ? "text-muted-foreground"
              : "text-muted-foreground md:col-start-2 md:row-span-2 md:row-start-1 md:max-w-sm md:[&>span]:justify-end"
          }
        >
          <ListByline row={row} locale={locale} columns={!compact} />
        </span>
      </span>
    </Link>
  );
}
