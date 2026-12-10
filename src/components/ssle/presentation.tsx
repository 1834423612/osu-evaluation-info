import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

export function SSLEDirectoryLink({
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
