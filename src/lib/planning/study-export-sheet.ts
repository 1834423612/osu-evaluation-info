import { displayTitle } from "./export-titles.ts";
import { exportSite } from "../timetable/export-name.ts";
import { localizedCampus, text, type Locale } from "../i18n.ts";
import {
  canvasPage,
  pageFont,
  pageImage,
  pageLine,
} from "../timetable/export.ts";
import {
  courseStatus,
  termPalette,
  type ScheduleDocument,
} from "./semester-export.ts";
import { studyPages } from "./study-export.ts";

// The PNG export retains its landscape Letter canvas.
export async function studyImages(
  plan: ScheduleDocument,
  locale: Locale,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  await document.fonts.ready;
  signal?.throwIfAborted();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { program, degreeTarget, terms, notes } = plan;
  const ink = "#282331",
    muted = "#615a64",
    scarlet = "#ba0c2f",
    amber = "#834613";
  const target =
    degreeTarget &&
    (degreeTarget.basis === "custom"
      ? t("Your target", "自定目标")
      : degreeTarget.basis === "program"
        ? t("Program target", "专业参考目标")
        : t("Estimated target", "估算目标"));
  const { canvas, ctx } = canvasPage();
  try {
    const titles = new Map<string, string[]>();
    ctx.font = pageFont(14);
    const pages = studyPages(terms, (course) => {
      const title = displayTitle(course, locale);
      if (!title || ctx.measureText(title).width <= 418) return 1;
      let split = 1;
      while (
        split < title.length &&
        ctx.measureText(title.slice(0, split + 1)).width <= 418
      )
        split++;
      const space = title.lastIndexOf(" ", split);
      if (space > split / 2) split = space;
      titles.set(title, [title.slice(0, split), title.slice(split).trim()]);
      return 2;
    });
    const notesPages: { title: string; lines: string[]; number: number }[][] =
      [];
    let used = 0;
    for (const [i, note] of notes.entries()) {
      ctx.font = pageFont(15);
      const detail = note.detail;
      const lines: string[] = [];
      let active = "";
      for (const char of detail) {
        if (ctx.measureText(active + char).width > 918) {
          const cut = active.lastIndexOf(" ");
          const end = cut > active.length / 2 ? cut : active.length;
          lines.push(active.slice(0, end));
          active = active.slice(end).trimStart();
        }
        active += char;
      }
      if (active) lines.push(active);
      let start = 0;
      do {
        const part = lines.slice(start, start + 23);
        const height = 54 + part.length * 24;
        if (!notesPages.length || used + height > 655) {
          notesPages.push([]);
          used = 0;
        }
        notesPages.at(-1)!.push({
          number: i + 1,
          title: note.title + (start ? t(" (cont.)", "（续）") : ""),
          lines: part,
        });
        used += height;
        start += part.length;
      } while (start < lines.length);
    }
    const count = pages.length + notesPages.length;
    if (count > 128) throw Error("too_many_schedule_pages");
    return Array.from({ length: count }, (_, index) => {
      signal?.throwIfAborted();
      const sections = pages[index];
      const studyTitle = program
        ? t("Study plan", "学业规划")
        : t("Semester plan", "学期规划");
      const line = pageLine.bind(null, ctx);
      function band(y: number, height: number, color: string) {
        ctx.fillStyle = color;
        ctx.fillRect(34, y, 1032, height);
      }
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1100, 850);
      line(
        sections ? studyTitle : t("Planning notes", "规划须知"),
        34,
        48,
        205,
        27,
        true,
        ink,
      );
      line(
        terms[0].label + " – " + terms[terms.length - 1].label,
        240,
        47,
        380,
        17,
        false,
        muted,
      );
      line(
        program
          ? program.title + "  ·  " + program.code + "  ·  " + program.version
          : terms.length +
              t(" terms", " 个学期") +
              "  ·  " +
              terms.reduce((n, r) => n + r.courses.length, 0) +
              t(" courses", " 门课程"),
        34,
        76,
        650,
        16,
        true,
        ink,
      );
      if (degreeTarget)
        line(
          target + "  " + degreeTarget.credits + t(" credits", " 学分"),
          1066,
          46,
          390,
          18,
          true,
          scarlet,
          "right",
        );
      if (plan.termCreditLimit !== null)
        line(
          t("Term limit", "每学期上限") +
            "  " +
            plan.termCreditLimit +
            t(" credits", " 学分"),
          1066,
          76,
          320,
          14,
          false,
          muted,
          "right",
        );
      band(92, 3, scarlet);
      if (!sections) {
        let y = 120;
        for (const note of notesPages[index - pages.length]) {
          const height = 42 + 24 * note.lines.length;
          band(y, height, "#f7f7f3");
          ctx.fillStyle = "#d7f6e8";
          ctx.fillRect(34, y, 64, height);
          line(
            String(note.number).padStart(2, "0"),
            50,
            y + 26,
            42,
            17,
            true,
            "#165c59",
          );
          line(note.title, 116, y + 26, 925, 16, true, ink);
          note.lines.forEach((s, i) =>
            line(s, 116, y + 50 + 24 * i, 925, 15, false, muted),
          );
          y += height + 12;
        }
      } else {
        const heads = [
          [t("Course", "课程"), 46, 180],
          [t("Catalog title", "目录名称"), 238, 418],
          [t("Campus", "授课校区"), 672, 125],
          [t("Placement", "课程安排"), 810, 130],
        ] as const;
        for (const [name, x, w] of heads)
          line(name, x, 118, w, 13, true, muted);
        line(t("Credits", "学分"), 1054, 118, 102, 13, true, muted, "right");
        let y = 121;
        for (const row of sections) {
          const { totalLoad, knownCredits, homeCampus, courses } = row;
          const { fill, ink: accent } = termPalette(row.term);
          band(y + 10, 38, fill);
          line(
            row.label + (row.continued ? t(" (cont.)", "（续）") : ""),
            46,
            y + 35,
            180,
            16,
            true,
            accent,
          );
          line(
            [
              homeCampus ? localizedCampus(homeCampus, locale) : null,
              courses.length + t(" courses", " 门课"),
            ]
              .filter(Boolean)
              .join("  ·  "),
            238,
            y + 34,
            320,
            14,
            false,
            ink,
          );
          const load =
            totalLoad === null
              ? t("Load to verify", "负荷待核对")
              : totalLoad === knownCredits
                ? totalLoad +
                  t(totalLoad === 1 ? " credit" : " credits", " 学分")
                : (knownCredits
                    ? t("Known ", "已知 ") + knownCredits + "   ·   "
                    : "") +
                  t("Estimated load ", "预估负荷 ") +
                  totalLoad;
          line(
            load,
            1054,
            y + 35,
            452,
            15,
            true,
            totalLoad === null ||
              (plan.termCreditLimit !== null &&
                totalLoad > plan.termCreditLimit)
              ? amber
              : accent,
            "right",
          );
          y += 52;
          if (!courses.length) {
            line(
              row.totalLoad === null
                ? t("Check existing courses", "请核对已有安排")
                : t("No courses scheduled", "本学期未排课"),
              46,
              y + 18,
              960,
              14,
              false,
              muted,
            );
            y += 26;
          }
          for (const c of courses) {
            const source = courseStatus(c.status, locale);
            const amount =
              c.credits !== null
                ? String(c.credits)
                : c.estimatedHours !== null
                  ? "≈ " + c.estimatedHours
                  : "—";
            line(c.code, 46, y + 18, 180, 13.5, true, ink);
            const title = displayTitle(c, locale);
            const parts = titles.get(title) ?? [title];
            parts.forEach((part, i) =>
              line(part, 238, y + 18 + 19 * i, 418, 14, false, ink),
            );
            line(
              c.campus
                ? localizedCampus(c.campus, locale)
                : t("Unknown", "未注明"),
              672,
              y + 18,
              125,
              14,
              c.campus !== homeCampus,
              ink,
            );
            line(
              source + (c.needsReview ? " *" : ""),
              810,
              y + 18,
              130,
              14,
              false,
              c.needsReview ? amber : muted,
            );
            line(
              amount,
              1054,
              y + 18,
              102,
              14,
              true,
              c.credits === null ? amber : ink,
              "right",
            );
            y += 26 * parts.length;
            band(y, 1, "#e5e0db");
          }
        }
        band(714, 1, "#ded8d1");
        line(
          t(
            "* Check conditions before enrolling.   ≈ Estimated workload only.   — Unavailable.",
            "* 选课前请核对条件。   ≈ 仅估算负荷。   — 暂无数据。",
          ),
          34,
          739,
          1010,
          14,
          false,
          ink,
        );
        if (notes.length)
          line(
            t("Planning notes start on page ", "规划须知见第 ") +
              (pages.length + 1) +
              t("", " 页"),
            34,
            768,
            1032,
            14,
            true,
            muted,
          );
      }
      band(791, 1, "#ded8d1");
      line(
        t("WahO!    ·    Planning draft only", "蛙O！   ·   仅供规划参考") +
          "    ·    " +
          exportSite,
        34,
        818,
        800,
        14,
        true,
        muted,
      );
      line(index + 1 + " / " + count, 1066, 818, 145, 14, true, ink, "right");
      return pageImage(canvas);
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
