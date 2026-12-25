import { localizedCampus, text, type Locale } from "../i18n.ts";
import {
  canvasPage,
  pageFont,
  pageImage,
  pageLine,
} from "../timetable/export.ts";
import { studyPages, type StudyDocument } from "./study-export.ts";

// The PNG export retains its landscape Letter canvas.
export async function studyImages(
  plan: StudyDocument,
  locale: Locale,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  await document.fonts.ready;
  signal?.throwIfAborted();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { program, degreeTarget, terms, review } = plan;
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
    const pages = studyPages(terms, ({ title }) => {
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
    return pages.map((sections, index) => {
      const line = pageLine.bind(null, ctx);
      function band(y: number, height: number, color: string) {
        ctx.fillStyle = color;
        ctx.fillRect(34, y, 1032, height);
      }
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1100, 850);
      line(t("Study plan", "学业规划"), 34, 48, 205, 27, true, ink);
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
        program.title + "  ·  " + program.code + "  ·  " + program.version,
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
      const heads = [
        [t("Course", "课程"), 46, 180],
        [t("Catalog title", "目录名称"), 238, 418],
        [t("Campus", "授课校区"), 672, 125],
        [t("Placement", "课程安排"), 810, 130],
      ] as const;
      for (const [name, x, w] of heads) line(name, x, 118, w, 13, true, muted);
      line(t("Credits", "学分"), 1054, 118, 102, 13, true, muted, "right");
      let y = 121;
      for (const row of sections) {
        const { totalLoad, knownCredits, homeCampus, courses } = row;
        const [fill, accent] = row.term.endsWith("8")
          ? ["#ffead9", "#843b0b"]
          : row.term.endsWith("2")
            ? ["#d7f6e8", "#155c49"]
            : ["#daedff", "#235899"];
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
            localizedCampus(homeCampus, locale),
            !row.published && t("Unpublished", "未发布"),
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
              ? totalLoad + t(totalLoad === 1 ? " credit" : " credits", " 学分")
              : t("Known ", "已知 ") +
                knownCredits +
                t("   ·   Estimated load ", "   ·   预估负荷 ") +
                totalLoad;
        line(
          load,
          1054,
          y + 35,
          452,
          15,
          true,
          totalLoad === null || totalLoad > plan.termCreditLimit
            ? amber
            : accent,
          "right",
        );
        y += 52;
        if (!courses.length) {
          line(
            row.blocked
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
          const source =
            c.source === "existing"
              ? t("Existing", "已有安排")
              : c.source === "practicum"
                ? t("Field reserve", "实习预留")
                : t("Suggested", "本次建议");
          const amount =
            c.credits !== null
              ? String(c.credits)
              : c.estimatedHours !== null
                ? "≈ " + c.estimatedHours
                : "—";
          line(c.code, 46, y + 18, 180, 13.5, true, ink);
          const title = c.title ?? "—";
          const parts = titles.get(title) ?? [title];
          parts.forEach((part, i) =>
            line(part, 238, y + 18 + 19 * i, 418, 14, false, ink),
          );
          line(
            localizedCampus(c.campus, locale),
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
      const reviewNote = review.blockedByExisting
        ? t(
            "Resolve existing conflicts before using this plan.",
            "请先处理已有课程冲突。",
          )
        : review.limited
          ? t(
              "Search incomplete. Check remaining requirements.",
              "搜索尚未完成，请核对剩余要求。",
            )
          : t(
              "Confirm remaining requirements with your advisor.",
              "请与学业顾问确认剩余要求。",
            );
      line(reviewNote, 34, 762, 1010, 14, false, muted);
      const note = plan.entryGuidance[0];
      if (note) {
        const source =
          note.source.length > 85 ? new URL(note.source).hostname : note.source;
        line(note.title + "   ·   " + source, 34, 785, 1032, 13, false, ink);
      }
      line(
        t("WahO!    ·    Planning draft only", "蛙O！   ·   仅供规划参考"),
        34,
        818,
        800,
        14,
        true,
        muted,
      );
      line(
        index + 1 + " / " + pages.length,
        1066,
        818,
        145,
        14,
        true,
        ink,
        "right",
      );
      return pageImage(canvas);
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
