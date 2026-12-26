import { downloadFilename, exportSite } from "./export-name.ts";
import { localizedCampus, text } from "../i18n.ts";
import { semesterLabel } from "../planning/workspace.ts";
import {
  clockTime,
  courseInk,
  timeSlot,
  weekdayNames,
  weekRange,
} from "./week.ts";
import { sheetLayout, type SheetOptions } from "./sheet.ts";
const width = 1100,
  height = 850; // landscape US Letter, 100 logical units / inch
const scale = 2;
export const canvasPage = () => {
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  ctx.scale(scale, scale);
  return { canvas, ctx };
};

export function pageFont(size: number, bold = false) {
  return (
    (bold ? "600 " : "400 ") +
    size +
    'px "Segoe UI", "Noto Sans CJK SC", sans-serif'
  );
}

export function pageLine(
  ctx: CanvasRenderingContext2D,
  content: string,
  x: number,
  y: number,
  w: number,
  size = 14,
  bold = false,
  color = "#252130",
  align: "left" | "right" = "left",
) {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.font = pageFont(size, bold);
  if (ctx.measureText(content).width > w) {
    const chars = Array.from(content);
    while (chars.length && ctx.measureText(chars.join("") + "…").width > w)
      chars.pop();
    content = chars.join("") + "…";
  }
  ctx.fillText(content, x, y, w);
}

function renderPages(options: SheetOptions) {
  const { week, locale, table, busyOnly, wholeTerm } = options;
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
    pageLine(ctx, content, x, y, w, size, bold, color);
  }
  const grey = "#526170",
    ink = "#1f2933",
    red = "#ba0c2f",
    rule = "#d6dee5",
    soft = "#f4f7f9";
  const { credits, columns, rows, sidebar } = sheetLayout(options);
  const margin = 34,
    total = width - 2 * margin;
  function fontWidth(s: string, size: number, bold = false) {
    ctx.font = pageFont(size, bold);
    return ctx.measureText(s).width;
  }
  function centered(
    content: string,
    x: number,
    y: number,
    w: number,
    size: number,
    bold = false,
    color = ink,
  ) {
    line(
      content,
      x + Math.max(0, (w - fontWidth(content, size, bold)) / 2),
      y,
      w,
      size,
      bold,
      color,
    );
  }
  function wrap(value: string, max: number, size: number, bold = false) {
    const parts: string[] = [];
    let rest = value.trim();
    while (rest && parts.length < 8) {
      if (fontWidth(rest, size, bold) <= max) {
        parts.push(rest);
        break;
      }
      let end = 1;
      while (
        end < rest.length &&
        fontWidth(rest.slice(0, end + 1), size, bold) <= max
      )
        end++;
      const space = rest.lastIndexOf(" ", end);
      if (space > end * 0.58) end = space;
      parts.push(rest.slice(0, end));
      rest = rest.slice(end).trim();
    }
    return parts;
  }
  const sizedRows = rows.map((row) => {
    const cells = row.map((values, index) =>
      (values.length ? values : ["—"]).flatMap((s) =>
        wrap(s, columns[index].w - 15, 11.5, index === 0),
      ),
    );
    return { cells, h: Math.max(...cells.map((c) => c.length)) * 14 + 10 };
  });
  function startPage(result = canvasPage()) {
    pages.push(result.canvas);
    ctx = result.ctx;
    box(0, 0, width, height, "white");
    const period =
      busyOnly && !wholeTerm ? "" : semesterLabel(table.term, locale);
    const title = busyOnly
      ? t("Busy times", "忙碌时段")
      : t("Class Schedule", "课程表");
    line(
      [period, title].filter(Boolean).join(" "),
      margin,
      53,
      775,
      26,
      true,
      ink,
    );
    const campus = busyOnly
      ? ""
      : [
          ...new Set(
            table.courses.map((c) => localizedCampus(c.campus, locale)),
          ),
        ].join(" / ");
    const subtitle = [
      !busyOnly && table.independent ? t("Independent plan", "独立方案") : "",
      !busyOnly && table.preview ? t("Preview", "预排") : "",
      campus,
      wholeTerm ? "" : weekRange(week.monday, locale),
      t("Eastern time", "美东时间"),
      !busyOnly && !table.academicAvailable
        ? t("Calendar unavailable", "校历缺失")
        : "",
    ]
      .filter(Boolean)
      .join("  ·  ");
    line(subtitle, margin, 75, 795, 13, false, grey);
    line(exportSite, margin, height - 12, 340, 12, true, grey);
    const right = (
      s: string,
      y: number,
      size: number,
      bold: boolean,
      color: string,
    ) =>
      line(
        s,
        width - margin - Math.min(220, fontWidth(s, size, bold)),
        y,
        220,
        size,
        bold,
        color,
      );
    if (credits !== null)
      right(credits + t(" credits", " 学分"), 51, 18, true, red);
    if (rows.length)
      right(
        rows.length + t(rows.length === 1 ? " course" : " courses", " 门课"),
        73,
        13,
        true,
        ink,
      );
    box(margin, 86, total, 3, red);
    if (pages.length > 1) right(String(pages.length), 834, 11, false, grey);
  }
  startPage(firstPage);
  const n = week.days,
    side = sidebar.length ? 238 : 0;
  const chart = total - side,
    left = margin + 56,
    each = (chart - 56) / n;
  const capacity =
    height - margin - 44 - sizedRows.reduce((acc, r) => acc + r.h, 0);
  const top = 165,
    bottom = busyOnly
      ? height - margin
      : Math.min(574, Math.max(473, capacity));
  const unit = (bottom - top) / (week.end - week.start);
  const panelTop = 104;
  const panel = (x: number, w: number, label: string) => {
    box(x, panelTop, w, bottom - panelTop + 1, rule, 8);
    box(x + 1, panelTop + 1, w - 2, bottom - panelTop - 1, "#fff", 7);
    box(x + 1, panelTop + 1, w - 2, 30, soft, 7);
    box(x + 1, panelTop + 18, w - 2, 13, soft);
    line(label, x + 11, panelTop + 21, w - 22, 13, true, ink);
    box(x, panelTop + 31, w, 1, rule);
  };
  panel(
    margin,
    chart,
    busyOnly ? t("Busy", "忙碌") : t("Weekly schedule", "每周课表"),
  );
  for (let j = 0; j < n; j++) {
    const x = left + j * each;
    if (j % 2 === 0 || week.closed[j])
      box(
        x,
        top,
        each - 1,
        bottom - top,
        week.closed[j] ? "#f6f4ef" : "#fafcfd",
      );
    box(x, 136, 1, bottom - 136, rule);
    centered(
      names[j] +
        (wholeTerm ? "" : "  " + week.dates[j].slice(5).replace("-", "/")),
      x,
      156,
      each,
      12.5,
      true,
    );
    if (week.closed[j])
      centered(t("No classes", "停课"), x, top + 25, each, 12, true, grey);
  }
  for (let m = week.start; m <= week.end; m += 60) {
    const y = top + unit * (m - week.start);
    box(
      left,
      y,
      chart - 56,
      1,
      m === week.start || m === week.end ? rule : "#e4e9ee",
    );
    centered(
      clockTime(m),
      margin,
      Math.max(top + 12, Math.min(bottom - 5, y + 4)),
      56,
      11.5,
      false,
      grey,
    );
  }
  const dense: string[] = [];
  for (const block of week.meetings) {
    const { start, end, day, lane, lanes, code, campus } = block;
    const [accent, color, fill] = busyOnly
      ? ["#59636d", ink, "#eaf0f4"]
      : courseInk(table, code, campus);
    const w = each / lanes - 6,
      x = left + day * each + (lane * each) / lanes + 3,
      y = top + (start - week.start) * unit + 1,
      h = Math.max(2, (end - start) * unit - 2);
    if (w < 2) continue;
    box(x, y, w, h, fill, Math.min(5, h / 3));
    box(x, y, Math.min(4, w), h, accent, 1.5);
    const label = busyOnly ? t("Busy", "忙碌") : code;
    const time = timeSlot(block);
    const detail = busyOnly
      ? ""
      : block.online
        ? t("Online", "线上")
        : options.details
          ? block.location
          : "";
    const size = w < 115 ? 10 : 11.5;
    const small = w < 92 || h < 25;
    if (small && busyOnly) dense.push(names[day] + "  " + time);
    if (h < 12 || w < 28) continue;
    const lines = small ? 1 : detail && h >= 34 ? 3 : 2;
    const step = Math.min(12, h / lines);
    const first = y + (h - lines * step) / 2 + step * 0.8;
    line(
      small ? (busyOnly ? time : (code.split(" ").at(-1) ?? code)) : label,
      x + 7,
      first,
      w - 10,
      size,
      true,
      color,
    );
    if (lines >= 2) line(time, x + 7, first + step, w - 10, 10.5, false, ink);
    if (lines === 3)
      line(detail, x + 7, first + step * 2, w - 10, 10.5, false, grey);
  }
  if (sidebar.length) {
    const x = margin + chart + 14,
      w = side - 14;
    const hasPending = sidebar.some((s) => s.pending);
    panel(
      x,
      w,
      hasPending
        ? sidebar.every((s) => s.pending)
          ? t("Time to confirm", "时间待确认")
          : t("Online & pending", "线上与待确认")
        : t("Online courses", "线上课程"),
    );
    const slots = Math.min(6, sidebar.length);
    const card = Math.min(
      88,
      (bottom - 148 - (sidebar.length > slots ? 18 : 0)) / slots - 6,
    );
    sidebar.slice(0, slots).forEach(({ course: c, pending, summary }, i) => {
      const y = 145 + (card + 6) * i;
      box(x + 9, y, w - 18, card, pending ? "#fff5dc" : "#eef3f7", 6);
      line(c.code, x + 19, y + 18, w - 38, 13, true, ink);
      if (c.title !== c.code && card >= 54) {
        const lines = wrap(c.title, w - 38, 11.5);
        line(
          lines.length > 1 && card < 72 ? c.title : lines[0],
          x + 19,
          y + 34,
          w - 38,
          11.5,
          false,
          ink,
        );
        if (lines.length > 1 && card >= 72)
          line(
            lines.slice(1).join(" "),
            x + 19,
            y + 48,
            w - 38,
            11.5,
            false,
            ink,
          );
      }
      line(
        pending ? t("Time to confirm", "时间待确认") : summary,
        x + 19,
        y + card - 8,
        w - 38,
        11,
        false,
        pending ? "#8d4800" : grey,
      );
    });
    if (sidebar.length > slots)
      line(
        "+" + (sidebar.length - slots),
        x + 15,
        bottom - 9,
        w - 20,
        12,
        true,
      );
  }
  let y = bottom + 15;
  function headings() {
    box(margin, y, total, 28, soft, 5);
    let x = margin;
    for (const { label, w } of columns) {
      line(label, x + 7, y + 18, w - 14, 11.5, true, ink);
      x += w;
    }
    box(margin, y + 27, total, 1, rule);
    y += 28;
  }
  if (sizedRows.length) headings();
  for (const [index, { cells, h }] of sizedRows.entries()) {
    if (y + h > height - margin) {
      startPage();
      y = panelTop;
      headings();
    }
    if (index % 2) box(margin, y, total, h, "#fafcfd");
    const course = table.courses[index];
    box(
      margin,
      y + 4,
      3,
      h - 8,
      courseInk(table, course.code, course.campus)[0],
      1,
    );
    let x = margin;
    cells.forEach((parts, i) => {
      const w = columns[i].w;
      parts.forEach((part, j) =>
        line(
          part,
          x + 7,
          y + 16 + 14 * j,
          w - 14,
          11.5,
          i === 0,
          i === cells.length - 1 ? grey : ink,
        ),
      );
      x += w;
    });
    y += h;
    box(margin, y - 1, total, 1, rule);
  }
  for (let i = 0; i < dense.length; i += 5) {
    if (y + 26 > height - margin) {
      startPage();
      y = panelTop;
    }
    line(
      dense.slice(i, i + 5).join("     "),
      margin,
      y + 18,
      total,
      14,
      true,
      ink,
    );
    y += 26;
  }
  return pages;
}
export function pageImage(page: HTMLCanvasElement) {
  const image = page.toDataURL("image/png");
  if (!image.startsWith("data:image/png")) throw Error("Image unavailable");
  return image;
}

export async function renderSchedule(options: SheetOptions) {
  await document.fonts.ready;
  const pages = renderPages(options);
  try {
    const images = pages.map(pageImage);
    const file =
      (options.busyOnly ? "Busy" : "Schedule") +
      "-" +
      (options.wholeTerm ? options.table.term : options.week.monday);
    return { images, file };
  } finally {
    for (const page of pages) page.width = page.height = 0;
  }
}
export function saveBlob(blob: Blob, file: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.download = downloadFilename(file);
  anchor.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  anchor.click();
}

export async function saveSchedule(
  preview: Awaited<ReturnType<typeof renderSchedule>>,
  format: "png" | "pdf",
  page: number,
) {
  const { file, images } = preview;
  if (format === "png") {
    const anchor = document.createElement("a");
    anchor.download = downloadFilename(
      file + (images.length > 1 ? "-" + (page + 1) : "") + ".png",
    );
    anchor.href = images[page];
    anchor.click();
  } else {
    const pdf = (await import("pdfmake/build/pdfmake")).default;
    const fonts = (await import("pdfmake/build/vfs_fonts")).default;
    pdf.addVirtualFileSystem(fonts);
    const blob = await pdf
      .createPdf({
        info: { title: file },
        pageSize: "LETTER",
        pageOrientation: "landscape",
        pageMargins: [0, 0, 0, 0],
        content: images.map((image, i) => ({
          image,
          width: 791.9,
          ...(i ? { pageBreak: "before" as const } : {}),
        })),
      })
      .getBlob();
    saveBlob(blob, file + ".pdf");
  }
}
