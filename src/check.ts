import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { UTILITIES } from "./chrome/utilities.ts";
import type { Registry } from "./component.ts";
import { type Diagnostic, LineIndex, sortDiagnostics } from "./diagnostics.ts";
import { prepareDoc, type RenderedDoc, type RenderOptions, renderDoc } from "./doc/render.ts";
import { type ElementNode, inRanges, type Range, type TagTree } from "./doc/tags.ts";
import { listThemes } from "./theme/compile.ts";

const HTML_TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const HTML_ATTR = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const MD_LINK = /\]\(\s*(?:<([^>\n]*)>|([^)\s]+))/g;
const MD_REF_DEF = /^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]*)>|(\S+))/gm;
const COLOR_VALUE = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const COLOR_ATTRS: Record<string, true> = { color: true, bgcolor: true, fill: true, stroke: true, background: true, "stop-color": true, "flood-color": true };
const NON_STYLE_ATTRS: Record<string, true> = { href: true, src: true, id: true, name: true, alt: true, title: true, for: true, "aria-label": true };
const UTILITY_SET = new Set<string>(Object.keys(UTILITIES));
const UTILITY_LIST = Object.keys(UTILITIES).join(", ");

function isRelativeDocLink(href: string): boolean {
  return !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("#") && !href.startsWith("/");
}

/** Lints beyond rendering: raw-HTML styling and broken relative `.md` links, in Doc text and in the text Components render as Markdown. */
export function lintDoc(doc: RenderedDoc, docPath?: string): Diagnostic[] {
  const src = doc.body;
  const lines = new LineIndex(src);
  const skip = skipRanges(doc.tree);
  const out: Diagnostic[] = [];
  lintMarkup(src, skip, (i) => lines.position(i), docPath, out);

  if (doc.meta.theme !== undefined && !listThemes().includes(doc.meta.theme)) {
    out.push({
      severity: "error",
      code: "unknown-theme",
      message: `Unknown theme "${doc.meta.theme}"; available: ${listThemes().join(", ")}`,
      ...lines.position(0),
    });
  }

  // Raw-children Components (compare cells, proscons items, …) send parts of their source through
  // `ctx.renderMarkdown`: that text is Doc prose too. Code bodies never go through it, so they stay unlinted.
  for (const { source, tree, element } of doc.fragments) {
    const at = locate(src, source, element);
    if (at >= 0 && !inRanges(skip, at)) continue; // plain Doc text: linted above
    const position = at >= 0 ? (i: number) => lines.position(at + i) : () => ({ line: element.line, col: element.col });
    lintMarkup(source, skipRanges(tree), position, docPath, out);
  }
  return out;
}

function skipRanges(tree: TagTree): Range[] {
  return [...tree.codeRanges, ...tree.rawRanges].sort((a, b) => a.start - b.start);
}

/** Offset of a fragment in the Doc body: inside its element's content first, else anywhere; -1 when the Component changed it. */
export function locate(body: string, fragment: string, element: ElementNode): number {
  const inside = body.indexOf(fragment, element.contentStart);
  if (inside >= 0 && inside + fragment.length <= element.contentEnd) return inside;
  return body.indexOf(fragment);
}

function lintMarkup(
  src: string,
  skip: Range[],
  position: (offset: number) => { line: number; col: number },
  docPath: string | undefined,
  out: Diagnostic[],
): void {
  const report = (offset: number, code: string, message: string) =>
    out.push({ severity: "error", code, message, ...position(offset) });

  const checkLink = (href: string, offset: number) => {
    if (!docPath || !isRelativeDocLink(href)) return;
    const path = href.replace(/[?#].*$/, "");
    if (!path.toLowerCase().endsWith(".md")) return;
    let decoded = path;
    try {
      decoded = decodeURIComponent(path);
    } catch {}
    if (!existsSync(resolve(dirname(docPath), decoded))) {
      report(offset, "broken-link", `Broken link: ${href} does not exist`);
    }
  };

  for (const m of src.matchAll(HTML_TAG)) {
    const at = m.index;
    const name = m[2]!.toLowerCase();
    if (name.startsWith("x-") || inRanges(skip, at)) continue;
    if (m[1] === "" && name === "style") {
      report(at, "style-element", "<style> is not allowed; the Theme owns all styling. Use a Component or a u-* utility class");
      continue;
    }
    const attrSrc = m[3]!;
    const attrBase = at + 1 + m[2]!.length;
    for (const a of attrSrc.matchAll(HTML_ATTR)) {
      const attr = a[1]!.toLowerCase();
      const value = a[2] ?? a[3] ?? a[4] ?? "";
      const attrAt = attrBase + a.index;
      if (attr === "style") {
        report(attrAt, "style-attribute", "style= is not allowed; the Theme owns all styling. Use a Component or a u-* utility class");
      } else if (attr === "class") {
        const unknown = value.split(/\s+/).filter((c) => c !== "" && !UTILITY_SET.has(c));
        if (unknown.length > 0) {
          report(attrAt, "unknown-class", `class "${unknown.join(" ")}" is not a utility class; use only ${UTILITY_LIST}`);
        }
      } else if (COLOR_ATTRS[attr] || (!NON_STYLE_ATTRS[attr] && COLOR_VALUE.test(value))) {
        report(attrAt, "hardcoded-color", `Hardcoded color in ${attr}=; colors come from the Theme`);
      }
      if (name === "a" && attr === "href") checkLink(value, attrAt);
    }
  }

  for (const re of [MD_LINK, MD_REF_DEF]) {
    for (const m of src.matchAll(re)) {
      if (inRanges(skip, m.index)) continue;
      checkLink(m[1] ?? m[2]!, m.index + m[0].indexOf(m[1] ?? m[2]!));
    }
  }
}

export interface CheckResult {
  doc: RenderedDoc;
  diagnostics: Diagnostic[];
}

export function checkSource(source: string, options: RenderOptions): CheckResult {
  const doc = renderDoc(source, options);
  return { doc, diagnostics: sortDiagnostics([...doc.diagnostics, ...lintDoc(doc, options.docPath)]) };
}

export function checkFile(path: string, registry: Registry, diagrams?: RenderOptions["diagrams"]): CheckResult {
  return checkSource(readFileSync(path, "utf8"), { registry, docPath: path, diagrams });
}

/** `checkFile` after running the Doc's async Component preparation (e.g. diagram rendering). */
export async function checkFilePrepared(
  path: string,
  registry: Registry,
  diagrams?: RenderOptions["diagrams"],
): Promise<CheckResult> {
  const source = readFileSync(path, "utf8");
  await prepareDoc(source, { registry, docPath: path, diagrams });
  return checkSource(source, { registry, docPath: path, diagrams });
}
