import type {
  Content,
  ContentText,
  TDocumentDefinitions,
  TableCell,
} from "pdfmake/interfaces";
import {
  courseStatus,
  termPalette,
  type ScheduleDocument,
  type ScheduleTerm,
} from "./semester-export.ts";

import { displayTitle } from "./export-titles.ts";
import { exportSite } from "../timetable/export-name.ts";
type Unit = { render: () => Content; height: number };
type Section = {
  head: Unit;
  again: Unit;
  rows: Unit[];
  whole: boolean;
  ownPage?: boolean;
};
const unit = (render: () => Content): Unit => ({ render, height: 0 });
const latin = "WahoStudy",
  cjk = "WahoStudySC";
const ink = "#282331",
  muted = "#615a64",
  teal = "#165c59",
  accent = "#ba0c2f";
const margin = 36,
  top = 44,
  bottom = 44,
  bodyHeight = 792 - top - bottom - 2;
const han = /[\p{Script=Han}\u3000-\u303f\uff01-\uffef]/u;

export function needsStudyCjk(doc: ScheduleDocument) {
  return (
    doc.locale === "zh" ||
    (doc.program && han.test(doc.program.title + doc.program.version)) ||
    doc.terms.some(
      (t) =>
        han.test(t.label) ||
        t.courses.some((c) => c.title && han.test(c.title)),
    ) ||
    doc.notes.some((n) => han.test(n.title + n.detail))
  );
}
function text(
  value: string,
  style: Partial<ContentText> & { id?: string } = {},
): ContentText {
  return {
    text: value,
    wordBreak: /\S{26}/u.test(value) ? "break-all" : "normal",
    ...style,
  };
}

function table(cells: TableCell[], padding: number): Content {
  return {
    table: { widths: [103, "*", 42, 50, 106], body: [cells] },
    layout: {
      hLineWidth: (i: number) => (i ? 0.45 : 0),
      vLineWidth: () => 0,
      hLineColor: () => "#e5e0da",
      paddingLeft: () => 5,
      paddingRight: () => 5,
      paddingTop: () => padding,
      paddingBottom: () => padding,
    },
  };
}

function termSection(row: ScheduleTerm, doc: ScheduleDocument): Section {
  const zh = doc.locale === "zh";
  const color = termPalette(row.term);
  const head = (continued: boolean) =>
    unit(() => {
      const label =
        row.label + (continued ? (zh ? " · 续" : " · continued") : "");
      const load =
        row.totalLoad === null || row.totalLoad !== row.knownCredits
          ? (zh ? "预计总负荷 " : "Projected load ") +
            (row.totalLoad ?? (zh ? "待核" : "pending"))
          : row.totalLoad +
            (zh ? " 学分" : row.totalLoad === 1 ? " credit" : " credits");
      const stats = [
        row.homeCampus,
        row.courses.length +
          (zh ? " 门课" : row.courses.length === 1 ? " course" : " courses"),
        row.totalLoad === row.knownCredits || !row.knownCredits
          ? ""
          : (zh ? "确认学分 " : "Known ") + row.knownCredits,
        load,
      ]
        .filter(Boolean)
        .join("    ·    ");
      const columns = zh
        ? ["课程", "名称", "校区", "学分", "安排"]
        : ["Course", "Title", "Campus", "Credits", "Status"];
      return {
        stack: [
          {
            columns: [
              {
                ...text(label, { fontSize: 13, bold: true, color: color.ink }),
                width: "auto",
              },
              text(stats, {
                fontSize: 9.6,
                bold: true,
                color: color.ink,
                alignment: "right",
                margin: [8, 3, 0, 0],
              }),
            ],
            margin: [0, 12, 0, 5],
          },
          table(
            columns.map((label, i) => ({
              ...text(label, {
                bold: true,
                fontSize: 8.5,
                color: color.ink,
                alignment: i === 3 ? "right" : "left",
              }),
              fillColor: color.fill,
            })),
            4,
          ),
        ],
      };
    });
  const rows = row.courses.map((c, i) =>
    unit(() => {
      const credits =
        c.credits !== null
          ? String(c.credits)
          : c.estimatedHours !== null
            ? "~" + c.estimatedHours
            : "—";
      const status =
        courseStatus(c.status, doc.locale) + (c.needsReview ? " *" : "");
      const related = c.needsReview
        ? doc.notes.findIndex(
            (note) =>
              note.kind === "check" &&
              note.detail.split(/[,·]/).some((s) => s.trim() === c.code),
          )
        : -1;
      const fillColor = i % 2 ? "#fcfbf8" : "#ffffff";
      return table(
        [
          {
            ...text(c.code, {
              font: latin,
              bold: true,
              fontSize:
                c.code.length > 18 ? 6.65 : c.code.length > 15 ? 7.5 : 9.2,
              margin: [0, c.code.length > 15 ? 2 : 0, 0, 0],
              noWrap: true,
            }),
            fillColor,
          },
          {
            ...text(displayTitle(c, doc.locale), {
              color: c.title ? ink : muted,
            }),
            fillColor,
          },
          {
            ...text(c.campus ?? (zh ? "未注明" : "Unknown"), {
              font: c.campus ? latin : undefined,
              color: c.campus && c.campus !== row.homeCampus ? accent : muted,
            }),
            fillColor,
          },
          {
            ...text(credits, {
              font: latin,
              alignment: "right",
              bold: true,
              color: c.credits === null ? "#864508" : ink,
            }),
            fillColor,
          },
          {
            ...text(status, {
              fontSize: 8.7,
              color:
                c.status === "completed"
                  ? teal
                  : c.status === "suggested"
                    ? "#38578b"
                    : muted,
              ...(related >= 0 && { linkToDestination: "check" + related }),
            }),
            fillColor,
          },
        ],
        zh ? 5.5 : 6.5,
      );
    }),
  );
  if (!rows.length)
    rows.push(
      unit(() =>
        text(zh ? "本学期没有排课。" : "No courses planned.", {
          margin: [5, 6, 0, 0],
          color: muted,
        }),
      ),
    );
  return { head: head(false), again: head(true), rows, whole: true };
}

function intro(doc: ScheduleDocument): Unit {
  const zh = doc.locale === "zh";
  const { program, degreeTarget, termCreditLimit } = doc;
  const meta = [
    program?.code,
    program?.career,
    program?.version,
    degreeTarget
      ? (zh ? "学分目标 " : "Credit target ") + degreeTarget.credits
      : "",
    termCreditLimit ? (zh ? "学期上限 " : "Term limit ") + termCreditLimit : "",
  ].filter(Boolean);
  return unit(() => ({
    stack: [
      text(program?.title || (zh ? "学期规划" : "Semester plan"), {
        fontSize: 20,
        bold: true,
        margin: [0, 0, 0, 5],
      }),
      ...(meta.length
        ? [
            text(meta.join("   ·   "), {
              fontSize: 9.5,
              color: muted,
              margin: [0, 0, 0, 5],
            }),
          ]
        : []),
      {
        columns: [
          text(
            [
              doc.terms.length + (zh ? " 个学期" : " terms"),
              doc.terms.reduce((count, r) => count + r.courses.length, 0) +
                (zh ? " 门课程" : " courses"),
              doc.scope === "with-completed"
                ? zh
                  ? "含已修"
                  : "Includes completed courses"
                : "",
            ]
              .filter(Boolean)
              .join("    ·    "),
            { fontSize: 10, bold: true, color: teal },
          ),
          ...(doc.notes.length
            ? [
                text(
                  (zh ? "规划须知" : "Planning notes") +
                    "   /   " +
                    doc.notes.length,
                  {
                    linkToDestination: "check0",
                    color: teal,
                    bold: true,
                    alignment: "right",
                    decoration: "underline",
                  },
                ),
              ]
            : []),
        ],
      },
      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 7,
            x2: 540,
            y2: 7,
            lineWidth: 1.6,
            lineColor: accent,
          },
        ],
        margin: [0, 0, 0, 3],
      },
    ],
  }));
}

function notesSection(doc: ScheduleDocument): Section {
  const zh = doc.locale === "zh";
  const title = zh ? "规划须知" : "Planning notes";
  const heading = (continued: boolean) =>
    unit(() =>
      text(title + (continued ? (zh ? " · 续" : " · continued") : ""), {
        bold: true,
        color: ink,
        fontSize: 17,
        margin: [0, 3, 0, 10],
      }),
    );
  const rows = doc.notes.map((note, i) =>
    unit(() => {
      const accentNote = note.kind === "campus" || note.kind === "entry";
      const tone = accentNote ? teal : "#355685";
      const name = {
        entry: zh ? "学院手续" : "College",
        campus: zh ? "校区" : "Campus",
        check: zh ? "选课" : "Registration",
        scenario: zh ? "试算" : "Scenario",
      }[note.kind];
      return {
        table: {
          widths: [78, "*"],
          body: [
            [
              {
                ...text(String(i + 1).padStart(2, "0") + "   " + name, {
                  bold: true,
                  fontSize: 9,
                  color: tone,
                }),
                fillColor: accentNote ? "#e1f5ee" : "#ebf1fc",
              },
              {
                stack: [
                  text(note.title, {
                    id: "check" + i,
                    bold: true,
                    fontSize: 10.5,
                  }),
                  ...(note.detail
                    ? [
                        text(note.detail, {
                          fontSize: 9.5,
                          margin: [0, 3, 0, 0],
                          color: muted,
                        }),
                      ]
                    : []),
                  ...(note.url
                    ? [
                        text(zh ? "学院指引" : "College guidance", {
                          link: note.url,
                          color: teal,
                          decoration: "underline",
                          fontSize: 9,
                          margin: [0, 4, 0, 0],
                        }),
                      ]
                    : []),
                ],
                fillColor: "#faf9f6",
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: () => 0,
          paddingTop: () => 8,
          paddingBottom: () => 8,
          paddingLeft: () => 8,
          paddingRight: () => 8,
        },
        margin: [0, 0, 0, 6],
      };
    }),
  );
  return {
    head: heading(false),
    again: heading(true),
    rows,
    whole: false,
    ownPage: true,
  };
}

// First measure the real glyphs and wrapped table cells on an unbounded page.
// pdfmake annotates its inputs, so every render supplies a fresh object tree.
function measuredCover(cover: Unit, sections: Section[], font: string) {
  const units = [
    cover,
    ...sections.flatMap((s) => [s.head, s.again, ...s.rows]),
  ];
  const markers: number[] = [];
  const marker = (i: number) => ({
    text: ".",
    id: "measure" + i,
    fontSize: 1,
    lineHeight: 0.05,
  });
  const defaultStyle = { font, fontSize: 9.2, color: ink, lineHeight: 1.03 };
  const measure: TDocumentDefinitions = {
    pageSize: { width: 612, height: "auto" },
    pageMargins: [margin, 0, margin, 0],
    defaultStyle,
    content: [
      ...units.flatMap((u, i) => [marker(i), u.render()]),
      marker(units.length),
    ],
    pageBreakBefore(node) {
      if (node.id?.startsWith("measure"))
        markers[Number(node.id.slice(7))] = node.startPosition.top;
      return false;
    },
  };
  function paginate() {
    units.forEach((u, i) => {
      u.height = markers[i + 1] - markers[i];
      if (!(u.height > 0)) throw Error("study_pdf_measurement");
    });
    const pages: Content[][] = [[cover.render()]];
    let available = bodyHeight - cover.height;
    function advance() {
      pages.push([]);
      available = bodyHeight;
    }
    for (const section of sections) {
      if (section.ownPage && pages.at(-1)!.length) advance();
      const { rows, head, again } = section;
      const full = head.height + rows.reduce((n, r) => n + r.height, 0);
      if (section.whole && full <= bodyHeight && full > available) advance();
      let start = 0;
      while (start < rows.length) {
        const heading = start ? again : head;
        const firstRows = rows[start].height + (rows[start + 1]?.height ?? 0);
        if (heading.height + firstRows > available && pages.at(-1)!.length)
          advance();
        let end = start;
        let size = heading.height;
        while (end < rows.length && size + rows[end].height <= available)
          size += rows[end++].height;
        if (end === start) size += rows[end++].height;
        // Move a pair together when the last page would contain a lone row.
        if (
          end - start >= 3 &&
          end === rows.length - 1 &&
          again.height + rows[end - 1].height + rows[end].height <= bodyHeight
        )
          size -= rows[--end].height;
        pages
          .at(-1)!
          .push(
            heading.render(),
            ...rows.slice(start, end).map((r) => r.render()),
          );
        available -= size;
        start = end;
        if (start < rows.length) advance();
      }
    }
    return pages.map((stack, i): Content => ({
      stack,
      pageBreak: i ? "before" : undefined,
    }));
  }
  return { measure, paginate, defaultStyle };
}

export function studyPdfLayout(doc: ScheduleDocument) {
  const zh = doc.locale === "zh";
  const title = doc.program
    ? zh
      ? "学业规划"
      : "Study plan"
    : zh
      ? "学期规划"
      : "Semester plan";
  const parts = doc.terms.map((t) => termSection(t, doc));
  if (doc.notes.length) parts.push(notesSection(doc));
  const { measure, paginate, defaultStyle } = measuredCover(
    intro(doc),
    parts,
    needsStudyCjk(doc) ? cjk : latin,
  );
  const range = [...new Set([doc.terms[0]?.label, doc.terms.at(-1)?.label])]
    .filter(Boolean)
    .join(" – ");
  function finish(): TDocumentDefinitions {
    return {
      pageSize: "LETTER",
      pageMargins: [margin, top, margin, bottom],
      defaultStyle,
      info: { title: "WahO! " + title },
      header: {
        columns: [
          text((zh ? "蛙O！" : "WahO!") + "   /   " + title, {
            bold: true,
            color: accent,
          }),
          text(range, { alignment: "right", color: muted }),
        ],
        margin: [margin, 18, margin, 0],
        fontSize: 9,
      },
      footer: (page, count) => ({
        columns: [
          text(
            zh
              ? "规划草案    ·    * 选课前核对条件    ·    ~ 预计负荷    ·    — 暂无数据"
              : "Planning draft    ·    * Check before enrolling    ·    ~ Estimated load    ·    — Unavailable",
          ),
          {
            ...text(exportSite, {
              color: teal,
              bold: true,
              alignment: "right",
              font: latin,
            }),
            width: 100,
          },
          {
            ...text(page + " / " + count, { alignment: "right", bold: true }),
            width: 54,
          },
        ],
        margin: [margin, 12, margin, 0],
        fontSize: 8.5,
        color: muted,
      }),
      content: paginate(),
    };
  }
  return { measure, finish };
}
