"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { usePreferences } from "@/hooks/use-preferences";
import { ssleTermLabel } from "@/lib/calendar/ssle";
import { SSLEPage } from "./SSLEWorkspaceV2";
import { createSSLECalendarICS } from "@/lib/calendar/ssle-lifecycle";
import { SSLEPreviewControls } from "./preview";
import {
  SSLEDirectoryProvider,
  useSSLEDirectory,
  useSSLESchedule,
} from "./provider";

export function SSLEWorkspace({
  requestedTerm,
  status,
}: {
  requestedTerm?: string;
  status?: string;
}) {
  const [term, setTerm] = useState(requestedTerm);
  return (
    <>
      <AppHeader />
      <SSLEDirectoryProvider term={term}>
        <DirectoryPage onTerm={setTerm} status={status} />
      </SSLEDirectoryProvider>
      <AppFooter />
    </>
  );
}
function DirectoryPage({
  onTerm,
  status,
}: {
  onTerm: (term: string) => void;
  status?: string;
}) {
  const state = useSSLEDirectory()!;
  const { enabled, preview } = useSSLESchedule();
  const router = useRouter();
  const { locale } = usePreferences();
  if (!state.now)
    return (
      <main
        id="main-content"
        aria-busy="true"
        className="mx-auto w-full max-w-[1320px] px-3 py-5 sm:px-6"
      >
        SSLE…
      </main>
    );
  return (
    <>
      {enabled && (
        <SSLEPreviewControls
          cycle={state.lifecycle.cycle}
          courseId={
            state.courses.find((course) =>
              course.sections.some(
                (section) => section.evidence === "verified",
              ),
            )?.id
          }
          now={state.now}
          preview={preview}
          en={locale === "en"}
        />
      )}
      <SSLEPage
        key={state.term}
        courses={state.courses}
        lifecycle={state.lifecycle}
        now={state.now}
        termControl={
          state.terms.length > 0 && (
            <ChoiceSelect
              aria-label={locale === "zh" ? "调查学期" : "Survey term"}
              value={state.term}
              onValueChange={onTerm}
            >
              {state.terms.map((t) => (
                <option value={t} key={t}>
                  {ssleTermLabel(t, locale)}
                </option>
              ))}
            </ChoiceSelect>
          )
        }
        accurateAsOf={state.snapshot?.accurateAsOf}
        dataStatus={state.status}
        onRetry={state.retry}
        initialQuery={status === "updated" ? { status: "updated" } : undefined}
        onExportCalendar={() => {
          const link = document.createElement("a");
          const url = URL.createObjectURL(
            new Blob(
              [createSSLECalendarICS(state.lifecycle.cycle, new Date())],
              {
                type: "text/calendar;charset=utf-8",
              },
            ),
          );
          link.href = url;
          link.download = "SSLE-" + state.lifecycle.cycle.termCode + ".ics";
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}
        onOpenCourse={(c) =>
          router.push(
            `/?${new URLSearchParams({ course: c.id, term: c.termCode, campus: c.campusCode.toLowerCase(), q: c.subject + " " + c.catalogNumber, detailTab: "sections" })}`,
          )
        }
      />
    </>
  );
}
