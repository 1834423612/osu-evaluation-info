import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { localizedCampus, text, type Locale } from "@/lib/i18n";
import type { RosterRow } from "@/lib/calendar/ssle-roster";

export function SsleLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent px-2.5 py-1 text-meta font-semibold text-primary">
      {children}
    </span>
  );
}

export function SsleBanner({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <aside
      aria-label={title}
      className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-l-4 border-border border-l-primary bg-card p-4 sm:p-5"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-primary">
        <Iconify iconify="lucide:calendar-clock" size={24} />
      </span>
      <div className="min-w-0 flex-1 basis-44">
        <h2 className="text-card-title font-semibold">{title}</h2>
        {children}
      </div>
      {actions}
    </aside>
  );
}

export function SsleDirectoryLink({
  locale,
  term,
}: {
  locale: Locale;
  term?: string;
}) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={{ pathname: "/ssle", query: term ? { term } : undefined }}>
        <Iconify iconify="lucide:calendar-days" />
        {text(locale, "SSLE dates & classes", "SSLE 日程与班次")}
      </Link>
    </Button>
  );
}

export function SsleRibbon({ locale }: { locale: Locale }) {
  return (
    <span className="pointer-events-none absolute top-0 left-0 z-[1] size-24 overflow-hidden rounded-tl-[inherit]">
      <span className="absolute top-[28px] -left-[37px] w-40 -rotate-45 bg-primary py-0.5 text-center text-meta font-bold text-primary-foreground">
        {text(locale, "SSLE Open", "SSLE 开放中")}
      </span>
    </span>
  );
}

export function SsleClassCard({
  row,
  locale,
  open,
}: {
  row: RosterRow;
  locale: Locale;
  open: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-card-title font-semibold">
          {row.subject} {row.catalogNumber}
        </h3>
        {open && <SsleLabel>{t("SSLE Open", "SSLE 开放中")}</SsleLabel>}
      </div>
      <p className="text-control">
        {localizedCampus(row.campus, locale)} · {row.component} ·{" "}
        {t("Class", "班次")} {row.classNumber}
      </p>
      <p className="text-control text-muted-foreground">
        {[row.firstName, row.lastName].filter(Boolean).join(" ") ||
          t("Instructor unlisted", "教师未列出")}
      </p>
      <div className="mt-auto border-t border-border pt-3 text-meta">
        <span className="text-muted-foreground">
          {t("Activation date", "启用日期")}
        </span>{" "}
        <time dateTime={row.activationDate}>{row.activationDate}</time>
        {row.comments && (
          <p className="mt-1 wrap-anywhere text-muted-foreground">
            {t("Registrar comments", "注册办公室备注")} · {row.comments}
          </p>
        )}
      </div>
    </article>
  );
}
