import { LockKeyhole } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

export function PublicationNotice({
  locale,
  commenting = false,
}: {
  locale: Locale;
  commenting?: boolean;
}) {
  const geo =
    process.env.NEXT_PUBLIC_PUBLICATION_GEO === "1" &&
    process.env.NEXT_PUBLIC_WAHO_SANDBOX !== "1";
  return (
    <div className="my-2 flex min-w-0 items-start gap-1.5 text-meta leading-relaxed text-pretty text-muted-foreground">
      <LockKeyhole aria-hidden className="mt-0.5 shrink-0" size={14} />
      <span>
        {commenting &&
          text(
            locale,
            "Comments are anonymous to readers. Leave out names and contact details. ",
            "评论对读者匿名，请勿留下姓名或联系方式。",
          )}
        {text(
          locale,
          "Security logs include an account or guest ID, IP address and browser details.",
          "安全日志记录账号或访客标识、IP 和浏览器信息。",
        )}
        {geo &&
          text(
            locale,
            " Your browser checks your IP and approximate location with GeoJS and, if needed, ipapi.is.",
            "浏览器会向 GeoJS 查询 IP 和大致位置，必要时再使用 ipapi.is。",
          )}{" "}
        <a
          className="text-link inline-block font-medium underline underline-offset-2 hover:text-foreground"
          href="/legal/privacy"
          target="_blank"
          rel="noreferrer"
        >
          {text(locale, "Privacy", "隐私说明")}
        </a>
      </span>
    </div>
  );
}
