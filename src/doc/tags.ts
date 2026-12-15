/**
 * The `x-*` tag pre-pass. CommonMark ends an HTML block at the first blank line, so markdown-it
 * cannot nest Markdown inside custom tags; this pass finds the tags first and builds a tree.
 * Fenced code blocks and inline code spans are skipped, so tags shown as code stay code.
 */
import { type Diagnostic, LineIndex } from "../diagnostics.ts";

export interface Range {
  start: number;
  end: number;
}

export interface TextNode {
  type: "text";
  value: string;
  start: number;
  end: number;
}

export type Attrs = Record<string, string | true>;

export interface ElementNode {
  type: "element";
  name: string;
  attrs: Attrs;
  children: Node[];
  /** Source between the tags, set for raw-children tags (their children stay empty). */
  raw?: string;
  selfClosing: boolean;
  /** Offset of `<x-…`. */
  start: number;
  /** Offset just past the closing tag (or the self-closing tag). */
  end: number;
  contentStart: number;
  contentEnd: number;
  /** True when the tag shares its line(s) with other text, e.g. a badge mid-sentence. */
  inline: boolean;
  line: number;
  col: number;
}

export type Node = TextNode | ElementNode;

export interface TagTree {
  nodes: Node[];
  diagnostics: Diagnostic[];
  /** Fenced code blocks and inline code spans, sorted. */
  codeRanges: Range[];
  /** The `x-*` opening/closing tags themselves, sorted. */
  tagRanges: Range[];
  /** Content of raw-children tags. */
  rawRanges: Range[];
}

export interface ParseOptions {
  /** Raw-children tags: their content is captured verbatim, not scanned for nested tags. */
  isRaw?: (name: string) => boolean;
}

const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const BLANK = /^[ \t]*$/;

/** Fenced code blocks and inline code spans in `src`, sorted by start. */
export function findCodeRanges(src: string): Range[] {
  const ranges: Range[] = [];
  const lines: Range[] = [];
  let s = 0;
  for (;;) {
    const nl = src.indexOf("\n", s);
    if (nl < 0) {
      lines.push({ start: s, end: src.length });
      break;
    }
    lines.push({ start: s, end: nl });
    s = nl + 1;
  }
  let chunkStart = -1;
  let chunkEnd = -1;
  const flush = () => {
    if (chunkStart >= 0) inlineCodeSpans(src, chunkStart, chunkEnd, ranges);
    chunkStart = -1;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const text = src.slice(line.start, line.end);
    const open = FENCE_OPEN.exec(text);
    if (open && !(open[1]![0] === "`" && open[2]!.includes("`"))) {
      flush();
      const marker = open[1]!;
      const close = new RegExp(`^[ \\t]*${marker[0] === "`" ? "`" : "~"}{${marker.length},}[ \\t]*$`);
      let j = i + 1;
      while (j < lines.length && !close.test(src.slice(lines[j]!.start, lines[j]!.end))) j++;
      const end = j < lines.length ? lines[j]!.end : src.length;
      ranges.push({ start: line.start, end });
      i = j;
      continue;
    }
    if (BLANK.test(text)) {
      flush();
      continue;
    }
    if (chunkStart < 0) chunkStart = line.start;
    chunkEnd = line.end;
  }
  flush();
  return ranges;
}

function backtickRun(src: string, p: number, end: number): number {
  let q = p;
  while (q < end && src.charCodeAt(q) === 96) q++;
  return q - p;
}

function inlineCodeSpans(src: string, start: number, end: number, out: Range[]): void {
  let p = start;
  while (p < end) {
    if (src.charCodeAt(p) !== 96) {
      p++;
      continue;
    }
    const n = backtickRun(src, p, end);
    let backslashes = 0;
    while (p - backslashes - 1 >= start && src[p - backslashes - 1] === "\\") backslashes++;
    if (backslashes % 2 === 1) {
      p += n;
      continue;
    }
    let q = p + n;
    let closed = -1;
    while (q < end) {
      if (src.charCodeAt(q) !== 96) {
        q++;
        continue;
      }
      const m = backtickRun(src, q, end);
      if (m === n) {
        closed = q;
        break;
      }
      q += m;
    }
    if (closed < 0) {
      p += n;
      continue;
    }
    out.push({ start: p, end: closed + n });
    p = closed + n;
  }
}

const OPEN_TAG =
  /<x-([a-z][a-z0-9-]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`/]+))?)*)\s*(\/?)>/y;
const CLOSE_TAG = /<\/x-([a-z][a-z0-9-]*)\s*>/y;
const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`/]+)))?/g;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENTITIES[e]!);
}

export function inRanges(ranges: Range[], offset: number): boolean {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid]!;
    if (offset < r.start) hi = mid - 1;
    else if (offset >= r.end) lo = mid + 1;
    else return true;
  }
  return false;
}

export function parseTags(src: string, options: ParseOptions = {}): TagTree {
  const lines = new LineIndex(src);
  const codeRanges = findCodeRanges(src);
  const diagnostics: Diagnostic[] = [];
  const tagRanges: Range[] = [];
  const rawRanges: Range[] = [];
  const root: Node[] = [];
  const stack: ElementNode[] = [];
  const error = (offset: number, code: string, message: string) =>
    diagnostics.push({ severity: "error", code, message, ...lines.position(offset) });
  const current = () => (stack.length > 0 ? stack[stack.length - 1]!.children : root);

  const isBlockBoundary = (start: number, end: number): boolean => {
    const lineStart = src.lastIndexOf("\n", start - 1) + 1;
    const nl = src.indexOf("\n", end);
    const lineEnd = nl < 0 ? src.length : nl;
    return BLANK.test(src.slice(lineStart, start)) && BLANK.test(src.slice(end, lineEnd));
  };
  const finish = (el: ElementNode, contentEnd: number, end: number) => {
    el.contentEnd = contentEnd;
    el.end = end;
    el.inline = !isBlockBoundary(el.start, end);
  };

  let textStart = 0;
  const flushText = (upTo: number) => {
    if (upTo > textStart) current().push({ type: "text", value: src.slice(textStart, upTo), start: textStart, end: upTo });
  };

  const tagStart = /<\/?x-/g;
  let m: RegExpExecArray | null;
  while ((m = tagStart.exec(src))) {
    const at = m.index;
    if (inRanges(codeRanges, at)) continue;

    if (m[0] === "</x-") {
      CLOSE_TAG.lastIndex = at;
      const close = CLOSE_TAG.exec(src);
      if (!close) {
        error(at, "malformed-tag", "Malformed closing tag; expected </x-name>");
        continue;
      }
      const tagEnd = at + close[0].length;
      const name = close[1]!;
      flushText(at);
      tagRanges.push({ start: at, end: tagEnd });
      let idx = stack.length - 1;
      while (idx >= 0 && stack[idx]!.name !== name) idx--;
      if (idx < 0) {
        const top = stack[stack.length - 1];
        error(
          at,
          "mismatched-tag",
          top
            ? `Closing </x-${name}> does not match the open <x-${top.name}> (line ${top.line}:${top.col}); expected </x-${top.name}>`
            : `Closing </x-${name}> has no matching opening tag`,
        );
      } else {
        while (stack.length - 1 > idx) {
          const unclosed = stack.pop()!;
          error(
            unclosed.start,
            "unclosed-tag",
            `<x-${unclosed.name}> is not closed before </x-${name}> at line ${lines.position(at).line}`,
          );
          finish(unclosed, at, at);
        }
        finish(stack.pop()!, at, tagEnd);
      }
      textStart = tagEnd;
      tagStart.lastIndex = tagEnd;
      continue;
    }

    OPEN_TAG.lastIndex = at;
    const open = OPEN_TAG.exec(src);
    if (!open) {
      error(at, "malformed-tag", "Malformed tag; expected <x-name attr=\"value\"> or <x-name />");
      continue;
    }
    const openEnd = at + open[0].length;
    flushText(at);
    tagRanges.push({ start: at, end: openEnd });
    const name = open[1]!;
    const attrs: Attrs = {};
    ATTR.lastIndex = 0;
    let a: RegExpExecArray | null;
    const attrSrc = open[2]!;
    while ((a = ATTR.exec(attrSrc))) {
      const key = a[1]!;
      const value = a[2] ?? a[3] ?? a[4];
      if (key in attrs) error(at, "duplicate-attribute", `<x-${name}> has attribute "${key}" more than once`);
      attrs[key] = value === undefined ? true : decodeEntities(value);
    }
    const el: ElementNode = {
      type: "element",
      name,
      attrs,
      children: [],
      selfClosing: open[3] === "/",
      start: at,
      end: openEnd,
      contentStart: openEnd,
      contentEnd: openEnd,
      inline: false,
      ...lines.position(at),
    };
    current().push(el);
    textStart = openEnd;
    tagStart.lastIndex = openEnd;
    if (el.selfClosing) {
      finish(el, openEnd, openEnd);
      continue;
    }
    if (options.isRaw?.(name)) {
      const closeRe = new RegExp(`</x-${name}\\s*>`, "g");
      closeRe.lastIndex = openEnd;
      const close = closeRe.exec(src);
      if (close) {
        el.raw = src.slice(openEnd, close.index);
        rawRanges.push({ start: openEnd, end: close.index });
        tagRanges.push({ start: close.index, end: close.index + close[0].length });
        finish(el, close.index, close.index + close[0].length);
      } else {
        error(at, "unclosed-tag", `<x-${name}> is never closed; add </x-${name}>`);
        el.raw = src.slice(openEnd);
        rawRanges.push({ start: openEnd, end: src.length });
        finish(el, src.length, src.length);
      }
      textStart = el.end;
      tagStart.lastIndex = el.end;
      continue;
    }
    stack.push(el);
  }
  flushText(src.length);
  while (stack.length > 0) {
    const el = stack.pop()!;
    error(el.start, "unclosed-tag", `<x-${el.name}> is never closed; add </x-${el.name}>`);
    finish(el, src.length, src.length);
  }
  diagnostics.sort((x, y) => x.line - y.line || x.col - y.col);
  tagRanges.sort((x, y) => x.start - y.start);
  return { nodes: root, diagnostics, codeRanges, tagRanges, rawRanges };
}
