import { translationDisplayText } from "../translation/display-text.ts";
import { parseDocument, DomUtils } from "htmlparser2";
import type { SyllabusDocument } from "./types.ts";
import type { TranslationContext } from "../translation/service.ts";
export type SyllabusTranslationMode = "replace" | "bilingual";
export function splitSyllabusText(text: string, max = 3800) {
  const chunks: string[] = [];
  let current = "";
  for (const char of text) {
    if (current.length + char.length > max) {
      chunks.push(current);
      current = "";
    }
    current += char;
  }
  if (current) chunks.push(current);
  return chunks;
}
const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const blockTags = new Set([
  "p",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "td",
  "th",
  "figcaption",
  "caption",
]);
type TranslateLine = (
  text: string,
  context: TranslationContext,
) => Promise<string>;
type TranslationJob = {
  signal: AbortSignal;
  onProgress?: (done: number, total: number) => void;
};

export async function translateSyllabusLines(
  source: SyllabusDocument,
  lines: string[],
  translate: TranslateLine,
  options: TranslationJob,
) {
  if (
    !lines.length ||
    lines.length > 600 ||
    lines.reduce((sum, line) => sum + line.length, 0) > 350000
  ) {
    throw Error("document_budget");
  }
  const context: TranslationContext = {
    kind: "syllabus",
    course:
      `${source.entry?.subject ?? ""} ${source.entry?.catalogNumber ?? ""} ${source.entry?.title ?? ""}`
        .trim()
        .slice(0, 160)
        .replace(/[\u0000-\u001f\u007f]/gu, " "),
    term: source.entry?.termName
      ?.slice(0, 160)
      .replace(/[\u0000-\u001f\u007f]/gu, " "),
  };
  const results: string[] = [];
  let next = 0,
    done = 0;
  options.onProgress?.(0, lines.length);
  async function worker() {
    while (next < lines.length) {
      const index = next++;
      const original = lines[index].trim();
      const parts: string[] = [];
      for (const chunk of splitSyllabusText(original)) {
        options.signal.throwIfAborted();
        parts.push(await translate(chunk, context));
      }
      options.signal.throwIfAborted();
      results[index] = translationDisplayText(parts.join(""), original);
      options.onProgress?.(++done, lines.length);
    }
  }
  await Promise.all([worker(), worker()]);
  return results;
}

export async function translateSyllabus(
  source: SyllabusDocument,
  translate: TranslateLine,
  options: TranslationJob & {
    mode: SyllabusTranslationMode;
    target: "en" | "zh-CN";
  },
) {
  const documents = source.components.map((component) =>
    parseDocument(component.officialHtml ?? component.html),
  );
  const blocks = documents.flatMap((doc) => {
    const preferred = DomUtils.findAll(
      (node) => blockTags.has(node.name),
      doc.children,
    ).filter(
      (node) =>
        !DomUtils.findOne(
          (child) => blockTags.has(child.name),
          node.children,
          true,
        ),
    );
    const nodes = preferred.length
      ? preferred
      : DomUtils.findAll(
          (node) =>
            ["div", "span"].includes(node.name) &&
            !node.children.some((child) => "name" in child),
          doc.children,
        );
    return nodes.filter((node) => {
      let parent = node.parent;
      while (parent) {
        if (
          "name" in parent &&
          ["script", "style", "code", "pre"].includes(parent.name)
        )
          return false;
        parent = parent.parent;
      }
      return /\p{L}{2}/u.test(DomUtils.textContent(node));
    });
  });
  const covered = new Set(blocks);
  for (const doc of documents) {
    const visit = (nodes: typeof doc.children) => {
      for (const node of [...nodes]) {
        if (
          "name" in node &&
          "children" in node &&
          (["script", "style", "code", "pre"].includes(node.name) ||
            covered.has(node))
        )
          continue;
        if (node.type === "text" && /\p{L}{2}/u.test(node.data)) {
          const wrapper = parseDocument(
            "<span>" + escape(node.data) + "</span>",
          ).children[0];
          DomUtils.replaceElement(node, wrapper);
          if ("name" in wrapper && "children" in wrapper) blocks.push(wrapper);
        } else if ("children" in node) visit(node.children);
      }
    };
    visit(doc.children);
  }
  const translatedLines = await translateSyllabusLines(
    source,
    blocks.map((block) => DomUtils.textContent(block)),
    translate,
    options,
  );
  for (const [index, block] of blocks.entries()) {
    const translated =
      '<span class="syllabus-translation" lang="' +
      options.target +
      '"' +
      (options.mode === "bilingual"
        ? ' style="display:block;margin-top:6px"'
        : "") +
      ">" +
      escape(translatedLines[index]).replaceAll("\n", "<br>") +
      "</span>";
    let html: string;
    if (options.mode === "bilingual")
      html =
        DomUtils.getInnerHTML(block, { encodeEntities: "utf8" }) + translated;
    else {
      const assets = DomUtils.findAll((node) => {
        if (node.name === "a" && node.attribs.href) return true;
        if (node.name !== "img") return false;
        let parent = node.parent;
        while (parent && parent !== block) {
          if ("name" in parent && parent.name === "a") return false;
          parent = parent.parent;
        }
        return true;
      }, block.children);
      html =
        translated +
        (assets.length
          ? '<span class="syllabus-translation-references">' +
            assets
              .map((node) =>
                DomUtils.getOuterHTML(node, { encodeEntities: "utf8" }),
              )
              .join(" ") +
            "</span>"
          : "");
    }
    block.children = parseDocument(html).children;
    block.children.forEach((node, index) => {
      node.parent = block;
      node.prev = block.children[index - 1] ?? null;
      node.next = block.children[index + 1] ?? null;
    });
  }
  return {
    ...source,
    translation: { mode: options.mode, target: options.target },
    components: source.components.map((component, index) => ({
      ...component,
      html: DomUtils.getInnerHTML(documents[index], { encodeEntities: "utf8" }),
      officialHtml: DomUtils.getInnerHTML(documents[index]),
    })),
  };
}
