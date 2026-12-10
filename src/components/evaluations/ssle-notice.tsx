"use client";
import { useRouter } from "next/navigation";
import { SSLECourseNoticeStrip } from "@/components/ssle/SSLEWorkspaceV2";
import { getSSLECourseNotice } from "@/lib/calendar/ssle-lifecycle";
import { SSLEDirectoryLink } from "@/components/ssle/presentation";
import { useSSLECourse } from "@/components/ssle/provider";
import type { Locale } from "@/lib/i18n";

export function SSLEDetailNotice({
  id,
  term,
  locale,
}: {
  id: string;
  term: string;
  locale: Locale;
}) {
  const data = useSSLECourse(id);
  const router = useRouter();
  return (
    <div className="mb-3">
      {data &&
      getSSLECourseNotice(data.course, data.lifecycle, data.now).visible ? (
        <SSLECourseNoticeStrip
          {...data}
          onSchedule={() => router.push(`/ssle?term=${term}`)}
        />
      ) : (
        <SSLEDirectoryLink locale={locale} term={term} />
      )}
    </div>
  );
}
