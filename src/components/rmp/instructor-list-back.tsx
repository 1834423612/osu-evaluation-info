import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

export function InstructorListBack({
  locale,
  onClick,
}: {
  locale: Locale;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      type="button"
      data-rmp-instructor-back
      onClick={onClick}
    >
      <Iconify iconify="lucide:arrow-left" size={15} />
      {text(locale, "Back to instructors", "返回教师列表")}
    </Button>
  );
}
