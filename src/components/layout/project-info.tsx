import type { Locale } from "@/lib/i18n";
import { OpenSourceNotice } from "./open-source-notice";
import { BuildStamp } from "./build-stamp";
export function ProjectInfo({ locale }: { locale: Locale }) {
  return (
    <div
      className="ui-components-layout-project-info-project w-55 max-w-full min-w-0"
      data-project-info
    >
      <OpenSourceNotice locale={locale} />
      <BuildStamp locale={locale} />
    </div>
  );
}
