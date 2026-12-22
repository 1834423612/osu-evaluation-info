import { type Locale, text } from "../i18n.ts";
import type { Timetable } from "../calendar/timetable.ts";
import { semesterLabel } from "../planning/workspace.ts";
import {
  clockTime,
  courseInk,
  timeSlot,
  weekdayNames,
  weekRange,
  type Week,
} from "./week.ts";

type Options = {
  table: Timetable;
  week: Week;
  locale: Locale;
  busyOnly: boolean;
  format: "png" | "pdf";
};
const width = 1100,
  height = 850; // landscape US Letter, 100 logical units / inch
const scale = 2;
const canvasPage = () => {
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  ctx.scale(scale, scale);
  return { canvas, ctx };
};
function renderPages({ week, locale, table, busyOnly }: Options) {
  const t = (a: string, b: string) => text(locale, a, b),
    names = weekdayNames(locale);
  const pages: HTMLCanvasElement[] = [];
  const firstPage = canvasPage();
  let ctx = firstPage.ctx;
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    radius = 0,
  ) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = bg;
    ctx.fill();
  }
  function line(
    content: string,
    x: number,
    y: number,
    w: number,
    size = 14,
    bold = false,
    color = "#252130",
  ) {
    ctx.fillStyle = color;
    ctx.font =
      (bold ? "600 " : "400 ") +
      size +
      'px "Segoe UI", "Noto Sans CJK SC", sans-serif';
    if (ctx.measureText(content).width > w) {
      const chars = Array.from(content);
      while (chars.length && ctx.measureText(chars.join("") + "…").width > w)
        chars.pop();
      content = chars.join("") + "…";
    }
    ctx.fillText(content, x, y, w);
  }
  const grey = "#635d69",
    ink = "#282331";
  const warning =
    table.courses.some((c) => c.unresolved) ||
    (!table.academicAvailable && !!table.term);
  const heading = busyOnly
    ? t("Busy times", "忙碌时段")
    : t("Class schedule", "课程表");
  function startPage(result = canvasPage()) {
    pages.push(result.canvas);
    ctx = result.ctx;
    box(0, 0, width, height, "#ffffff");
    box(42, 37, 6, 47, "#ba0c2f", 3);
    line(heading, 62, 63, 470, 28, true);
    line(
      [
        busyOnly ? "" : semesterLabel(table.term, locale),
        weekRange(week.monday, locale),
        busyOnly ? week.monday.slice(0, 4) : "",
      ]
        .filter(Boolean)
        .join("   /   "),
      62,
      86,
      650,
      15,
      false,
      grey,
    );
    line(
      t("Eastern time · New York", "美东时间 · 纽约"),
      850,
      61,
      220,
      16,
      true,
    );
    line(
      t("Weekly snapshot", "单周课表快照") +
        "   ·   " +
        String(pages.length).padStart(2, "0"),
      850,
      84,
      210,
      14,
      false,
      grey,
    );
    box(42, 791, 1016, 1, "#ded8d1");
    line(
      warning
        ? t(
            "Check missing sections or university closures before relying on these times.",
            "部分班次或校历信息缺失，使用前请核对。",
          )
        : t(
            "For planning only. Confirm any changes with your instructor.",
            "供安排时间参考，临时变动请向任课教师确认。",
          ),
      42,
      814,
      765,
      13,
      false,
      grey,
    );
    line("WahO!   /   " + week.monday, 894, 814, 168, 13, true, grey);
  }
  startPage(firstPage);
  const n = week.days,
    left = 96,
    each = (1058 - left) / n;
  const top = 148,
    bottom = 613,
    unit = (bottom - top) / (week.end - week.start);
  box(42, 108, 1016, 40, "#f3f1ed", 8);
  for (let j = 0; j < n; j++) {
    const x = left + j * each;
    line(
      names[j] + "   " + week.dates[j].slice(5).replace("-", "/"),
      x + 10,
      134,
      each - 13,
      16,
      true,
    );
    if (week.closed[j]) {
      box(x, top, each, bottom - top, "#f6f4ef");
      line(t("No classes", "停课"), x + 8, top + 27, each - 16, 14, true, grey);
    }
    box(x, top, 1, bottom - top, "#e9e6e3");
  }
  for (let m = week.start; m <= week.end; m += 60) {
    const y = top + unit * (m - week.start);
    box(left, y, 1058 - left, 1, "#e9e6e3");
    line(clockTime(m), 42, y + 5, 51, 13, false, grey);
  }
  const footnotes: string[] = [];
  for (const block of week.meetings) {
    const { start, end, day, lane, lanes, code, campus } = block;
    const [accent, color, fill] = busyOnly
      ? ["#4e536f", "#292c48", "#e7e9f6"]
      : courseInk(table, code, campus);
    const w = each / lanes - 4,
      x = left + day * each + (lane * each) / lanes + 2,
      y = top + (start - week.start) * unit + 1,
      h = Math.max(3, (end - start) * unit - 2);
    box(x, y, w, h, fill, Math.min(6, h / 3));
    box(x, y, 3, h, accent, 1);
    const label = busyOnly ? t("Busy", "忙碌") : code;
    if (h < 29 || w < 105) {
      footnotes.push(names[day] + "  " + timeSlot(block) + "   " + label);
      if (h >= 12 && w > 20)
        line(
          "#" + footnotes.length,
          x + 5,
          y + h / 2 + 3,
          w - 6,
          11,
          true,
          color,
        );
    } else {
      line(label, x + 8, y + h / 2 - 1, w - 12, 13, true, color);
      line(
        timeSlot(block) +
          (!busyOnly && block.online ? t("  ·  Online", "  ·  线上") : ""),
        x + 8,
        y + h / 2 + 12,
        w - 12,
        12,
        false,
        color,
      );
    }
  }
  const entries: {
    summary: string;
    title: string;
    accent: string;
    color: string;
  }[] = [];
  if (!busyOnly)
    for (const c of table.courses) {
      const same = (m: { code: string; campus: string }) =>
        c.code === m.code && c.campus === m.campus;
      const sections = table.unscheduled.filter(same);
      const [accent, color] = courseInk(table, c.code, c.campus);
      const status = [
        sections.some((s) => s.online)
          ? t("Online · no fixed time", "线上 · 无固定时间")
          : "",
        c.unresolved || sections.some((s) => !s.online)
          ? t("Time to confirm", "时间待确认")
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      entries.push({
        accent,
        color,
        summary: c.code,
        title: [status, c.title].filter(Boolean).join("  /  "),
      });
    }
  footnotes.forEach((title, i) =>
    entries.push({ accent: grey, color: ink, summary: "#" + (i + 1), title }),
  );
  let y = 639;
  if (!entries.length)
    line(
      t(
        "Busy times only. Other commitments are not shown.",
        "仅列出课表中的忙碌时段，未含其他安排。",
      ),
      42,
      y,
      900,
      15,
      false,
      grey,
    );
  else
    line(
      busyOnly
        ? t("Short or overlapping times", "短时段及重叠时段")
        : t("Term courses", "本学期课程"),
      42,
      y,
      900,
      16,
      true,
    );
  for (let j = 0; j < entries.length; j++) {
    if (j % 2 === 0) {
      y += 33;
      if (y > 772) {
        startPage();
        y = 131;
      }
    }
    const row = entries[j],
      x = 42 + (j % 2) * 514;
    box(x, y - 13, 4, 16, row.accent, 2);
    line(row.summary, x + 11, y, 145, 13, true, row.color);
    ctx.font = '400 13px "Segoe UI", "Noto Sans CJK SC", sans-serif';
    const chars = Array.from(row.title);
    let end = chars.length;
    while (end > 1 && ctx.measureText(chars.slice(0, end).join("")).width > 342)
      end--;
    if (end < chars.length) {
      const lastSpace = chars.slice(0, end + 1).lastIndexOf(" ");
      if (lastSpace > end * 0.6) end = lastSpace;
      line(
        chars.slice(end).join("").trim(),
        x + 158,
        y + 14,
        343,
        13,
        false,
        ink,
      );
    }
    line(chars.slice(0, end).join(""), x + 158, y, 343, 13, false, ink);
  }
  return pages;
}
export async function downloadWeek(options: Options) {
  await document.fonts.ready;
  const pages = renderPages(options);
  const file =
    (options.busyOnly ? "Busy" : "Schedule") +
    "-" +
    options.week.monday +
    "." +
    options.format;
  let blob: Blob;
  if (options.format === "pdf") {
    const pdf = (await import("pdfmake/build/pdfmake")).default;
    const fonts = (await import("pdfmake/build/vfs_fonts")).default;
    pdf.addVirtualFileSystem(fonts);
    blob = await pdf
      .createPdf({
        info: { title: file },
        pageSize: "LETTER",
        pageOrientation: "landscape",
        pageMargins: [0, 0, 0, 0],
        content: pages.map((page, i) => ({
          image: page.toDataURL("image/png"),
          width: 791.9,
          ...(i ? { pageBreak: "before" as const } : {}),
        })),
      })
      .getBlob();
  } else {
    const target =
      pages.length === 1 ? pages[0] : document.createElement("canvas");
    if (pages.length > 1) {
      target.width = pages[0].width;
      target.height = pages[0].height * pages.length;
      const ctx = target.getContext("2d");
      if (!ctx) throw Error("Canvas unavailable");
      pages.forEach((page, i) => ctx.drawImage(page, 0, i * page.height));
    }
    blob = await new Promise<Blob>((resolve, reject) =>
      target.toBlob(
        (b) => (b ? resolve(b) : reject(Error("No image"))),
        "image/png",
      ),
    );
  }
  const anchor = document.createElement("a");
  anchor.download = file;
  anchor.href = URL.createObjectURL(blob);
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 60000);
}
