import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { useRef } from "react";
import Link from "next/link";
import { Community } from "@/components/community/community";
import { SubjectMark } from "@/components/planning/semester-visuals";
import { Button } from "@/components/ui/button";
import {
  DialogContentLayer,
  useDialogLayer,
} from "@/components/ui/dialog-layer";
import { Iconify } from "@/components/ui/icons";
import {
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import { itemLink } from "@/lib/lists/editor";
import type { SectionItem } from "@/lib/lists/sections";
import type { ListDetail } from "@/lib/lists/model";
import { CourseFacts } from "./course-heading";

export function CoursePanel({
  row,
  item,
  targetTerm,
  locale,
  onClosed,
}: {
  row: ListDetail;
  item: SectionItem;
  targetTerm: string;
  locale: Locale;
  onClosed: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const layer = useDialogLayer(8400);
  const switched = !!targetTerm && targetTerm !== item.term;
  const planned = item.planned ?? item.placement;
  const code = item.subject + " " + item.catalogNumber;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <SheetContent
      className="rr-block w-full max-w-md gap-0 bg-[#fffdf8]"
      data-telemetry-private
      data-dialog-feedback={row.visibility === "public" ? "inline" : undefined}
      style={{ zIndex: layer.content }}
      overlayZIndex={layer.overlay}
      showCloseButton={false}
      onOpenAutoFocus={(event) => {
        if (close.current) {
          event.preventDefault();
          close.current.focus({ preventScroll: true });
        }
      }}
      onCloseAutoFocus={onClosed}
    >
      <SheetHeader className="shrink-0 flex-row items-center justify-between gap-3 border-b border-border p-4 max-[600px]:pt-0 sm:px-6">
        <SheetTitle className="flex min-w-0 items-center gap-3 text-section-title font-bold wrap-anywhere">
          <SubjectMark subject={item.subject} size={40} />
          {code}
        </SheetTitle>
        <SheetClose asChild>
          <Button
            ref={close}
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("Close", "关闭")}
          >
            <Iconify iconify="lucide:x" className="size-5" />
          </Button>
        </SheetClose>
      </SheetHeader>
      <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div>
          <SheetDescription className="mb-2 text-course-title font-semibold wrap-anywhere text-foreground">
            {item.title}
          </SheetDescription>
          <CourseFacts item={item} locale={locale} original={switched} />
        </div>
        {planned && (
          <dl className="grid gap-2 text-control wrap-anywhere">
            {[
              [t("Requirements", "修读要求"), planned.requirement],
              [t("Alternatives", "备选课程"), planned.options.join(", ")],
              [t("Follow-up courses", "后续课程"), planned.next.join(", ")],
            ].map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt className="font-medium">{label}</dt>
                    <dd className="whitespace-pre-wrap text-muted-foreground">
                      {value}
                    </dd>
                  </div>
                ),
            )}
          </dl>
        )}
        {item.score && (
          <p className="flex items-center gap-2 text-control font-medium">
            {t("Creator rating", "作者评分")}
            <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
              <Iconify
                iconify="lucide:star"
                size={17}
                style={ratingPaint("star")}
                className="text-[var(--rating-line)] [&_path]:fill-[var(--rating-fill)]"
              />
              {item.score}/5
            </span>
          </p>
        )}
        {item.note && (
          <section className="rounded-xl bg-[#fff3d8] p-4 text-[#674517]">
            <h3 className="mb-2 flex items-center gap-2 text-control font-semibold">
              <Iconify iconify="lucide:pencil" size={16} />
              {t("Creator note", "作者批注")}
            </h3>
            <p className="text-body wrap-anywhere whitespace-pre-wrap">
              {item.note}
            </p>
          </section>
        )}
        {!item.planned && row.visibility === "public" && (
          <DialogContentLayer.Provider value={layer.content}>
            <Community
              target={{
                kind: "list-item",
                id: row.id + ":" + item.id,
                label: code + " " + item.title,
              }}
            />
          </DialogContentLayer.Provider>
        )}
      </div>
      {!item.planned?.code.startsWith("@") && (
        <SheetFooter className="shrink-0 gap-2 border-t border-border pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          {switched && (
            <p className="text-meta text-muted-foreground">
              {t("Catalog semester", "查课学期")} ·{" "}
              {localizedTermCode(targetTerm, locale)}
            </p>
          )}
          <Button asChild className="min-h-11 w-full rounded-xl">
            <Link href={itemLink(item, targetTerm)} prefetch={false}>
              {switched
                ? t("Search selected term", "查询所选学期")
                : item.classNumber
                  ? t("View section", "查看班次")
                  : t("View course", "查看课程")}
              <Iconify iconify="lucide:arrow-up-right" />
            </Link>
          </Button>
        </SheetFooter>
      )}
    </SheetContent>
  );
}
