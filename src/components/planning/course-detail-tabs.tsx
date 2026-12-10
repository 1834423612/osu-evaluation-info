"use client";
import { SSLEDirectoryProvider } from "@/components/ssle/provider";
import dynamic from "next/dynamic";
import { useState } from "react";
import type { CatalogCourse } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import { usePreferences } from "@/hooks/use-preferences";
import { useSectionAvailability } from "@/hooks/use-section-availability";
import {
  CourseFees,
  CourseIdentityFacts,
} from "@/components/catalog/course-facts";
import SectionsPanel from "@/components/catalog/sections-panel";
import { WorkspaceAppearance } from "@/components/catalog/workspace-appearance";
import { EnrollmentWatchControl } from "@/components/catalog/enrollment-watch-control";
import { SeatWatchPanel } from "@/components/catalog/seat-watch-panel";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EvaluationSourcePicker } from "@/components/evaluations/evaluation-source-picker";
const EvaluationPanel = dynamic(
  () => import("@/components/evaluations/evaluation-panel"),
);
const RmpPanel = dynamic(() => import("@/components/rmp/rmp-panel"));
const SyllabusPanel = dynamic(
  () => import("@/components/syllabus/syllabus-panel"),
);
export function CourseDetailTabs({
  course,
  locale,
}: {
  course: CatalogCourse;
  locale: Locale;
}) {
  const [tab, setTab] = useState("sections");
  const [ratingSource, setRatingSource] = useState("official");
  const preferences = usePreferences();
  const watch = useSectionAvailability(course, {
    visible: true,
    open: tab === "sections",
    focused: true,
    watch: preferences.enrollmentWatch,
    intervalSeconds: preferences.enrollmentWatchInterval,
  });
  const current = watch.course;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <section className="waho-detail dw-workspace mt-5 min-w-0 overflow-visible! rounded-none! border-0! text-meta wrap-anywhere shadow-none!">
      <WorkspaceAppearance />
      <CourseIdentityFacts course={current} locale={locale} compact />
      <Tabs value={tab} onValueChange={setTab} swipeable>
        <TabsList
          variant="navigation"
          className="my-2"
          aria-label={t("Course information", "课程信息")}
        >
          <TabsTrigger value="sections">{t("Sections", "班次")}</TabsTrigger>
          <TabsTrigger value="ratings">
            {t("Evaluations", "教学评价")}
          </TabsTrigger>
          <TabsTrigger value="syllabus">{t("Syllabus", "大纲")}</TabsTrigger>
        </TabsList>
        <TabsContent value="sections" className="min-w-0 p-3.5">
          <CourseFees course={current} locale={locale} compact />
          <div className="m-[10px_0] flex flex-wrap gap-[5px]">
            {current.attributes.map((a) => (
              <span
                className="rounded-[5px] p-[4px_7px] text-meta [background:var(--subtle-surface)]"
                key={a}
              >
                {a}
              </span>
            ))}
          </div>
          <EnrollmentWatchControl
            enabled={preferences.enrollmentWatch}
            intervalSeconds={preferences.enrollmentWatchInterval}
            locale={locale}
            onEnabledChange={preferences.setEnrollmentWatch}
            onIntervalChange={preferences.setEnrollmentWatchInterval}
          />
          <SeatWatchPanel
            course={current}
            locale={locale}
            selected={watch.selected}
            onSelect={watch.select}
            running={watch.running}
            onStart={watch.start}
            onStop={watch.stop}
            countdown={watch.countdown}
            intervalSeconds={watch.intervalSeconds}
            enabled={preferences.enrollmentWatch}
          />
          <SectionsPanel
            course={current}
            locale={locale}
            watch={preferences.enrollmentWatch}
            selected={watch.selected}
            onSelect={watch.select}
            onRefresh={() => void watch.refresh()}
            refreshing={watch.loading}
            onRefreshSection={(number) => void watch.refreshSection(number)}
          />
        </TabsContent>
        <TabsContent value="ratings" className="min-w-0 p-3.5">
          <Tabs
            value={ratingSource}
            onValueChange={setRatingSource}
            className="waho-eval we-panel rating-source-tabs mt-[15px] min-w-0 gap-4.5 px-0!"
          >
            <EvaluationSourcePicker course={current} locale={locale} />
            <TabsContent value="official" className="min-w-0">
              <SSLEDirectoryProvider term={current.termCode} catalog={[current]}><EvaluationPanel
                courseId={current.id}
                courseCode={current.subject + " " + current.catalogNumber}
                term={current.termCode || current.term}
                campus={current.campusCode || current.campus}
                summary={current.evaluation}
                locale={locale}
                subject={current.subject}
                className="px-0 py-2.5"
              /></SSLEDirectoryProvider>
            </TabsContent>
            <TabsContent value="rmp" className="min-w-0">
              <RmpPanel course={current} locale={locale} />
            </TabsContent>
          </Tabs>
        </TabsContent>
        <TabsContent value="syllabus" className="min-w-0 p-3.5">
          <SyllabusPanel course={current} locale={locale} />
        </TabsContent>
      </Tabs>
    </section>
  );
}
