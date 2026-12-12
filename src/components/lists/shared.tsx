import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { StateNotice } from "@/components/ui/workspace-panel";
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
  return (
    <StateNotice tone="error">
      {explain(code, locale)}{" "}
      {["unauthorized", "institution_required"].includes(code) ? (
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
    </StateNotice>
  );
}

export function Cover({
  value,
  size = 84,
}: {
  value: ListSummary["cover"];
  size?: number;
}) {
  const [failed, setFailed] = useState("");
  if (value.kind === "url" && safeImage(value.url) && failed !== value.url) {
    // User-selected hosts must not pass through the server's image optimizer.
    return (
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
        className="aspect-square shrink-0 rounded-xl border border-border bg-muted object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-xl border border-black/5 bg-muted text-muted-foreground"
      style={{
        width: size,
        height: size,
        ...(value.kind === "icon"
          ? { color: value.color, backgroundColor: value.background }
          : {}),
      }}
    >
      <CollectionIcon
        icon={value.kind === "icon" ? value.icon : "lucide:book-open"}
        size={Math.round(size * 0.53)}
      />
    </span>
  );
}

export function RichText({ value }: { value: string }) {
  const rows = value.split(/\r?\n/);
  return (
    <div className="max-w-[76ch] text-control leading-relaxed wrap-anywhere whitespace-pre-wrap">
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
}: {
  row: ListSummary;
  locale: Locale;
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta wrap-anywhere text-muted-foreground tabular-nums">
      <span>{row.author || text(locale, "Anonymous", "匿名")}</span>
      <span>{countLabel(locale, row.itemCount, "item", "items", "项")}</span>
      <span className="inline-flex items-center gap-1">
        <Iconify iconify="lucide:bookmark" size={14} />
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
      row.term,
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
}: {
  row: ListSummary;
  locale: Locale;
  compact?: boolean;
}) {
  return (
    <Link
      href={listHref(row.id)}
      prefetch={false}
      className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:gap-4"
    >
      <Cover value={row.cover} size={compact ? 52 : 82} />
      <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
        <span className="line-clamp-2 text-card-title font-semibold group-hover:text-primary">
          {row.title}
        </span>
        {!compact && (
          <span className="line-clamp-2 text-control text-muted-foreground">
            {audience(row, locale)}
          </span>
        )}
        <ListByline row={row} locale={locale} />
      </span>
    </Link>
  );
}
