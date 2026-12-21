/**
 * A Doc as plain GitHub-flavored Markdown: every `x-*` tag replaced by its Component's `markdown` output, so the Doc
 * reads well on GitHub, in editors and anywhere else adhd isn't running. Text outside tags is kept as written.
 */
import type { MarkdownItem, Registry } from "../component.ts";
import { splitFrontmatter } from "./frontmatter.ts";
import { type ElementNode, type Node, parseTags } from "./tags.ts";

export interface GfmOptions {
  /** A line put first, such as an HTML comment naming the source file. */
  banner?: string;
}

/** Strips the common indentation and the blank lines around `text`. */
export function dedentText(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && lines[0]!.trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === "") lines.pop();
  let min = Number.POSITIVE_INFINITY;
  for (const l of lines) if (l.trim() !== "") min = Math.min(min, /^[ \t]*/.exec(l)![0].length);
  if (!Number.isFinite(min) || min === 0) return lines.map((l) => l.trimEnd()).join("\n");
  return lines.map((l) => l.slice(Math.min(min, /^[ \t]*/.exec(l)![0].length)).trimEnd()).join("\n");
}

/** A fenced code block whose fence is longer than any backtick run in `code`. */
export function fence(code: string, lang = ""): string {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map((m) => m[0].length));
  const f = "`".repeat(longest + 1);
  return `${f}${lang}\n${code}\n${f}`;
}

/** Prefixes every line of `text` with `prefix` (blank lines get the prefix trimmed). */
export function prefixLines(text: string, prefix: string): string {
  return text
    .split("\n")
    .map((l) => (l.trim() === "" ? prefix.trimEnd() : prefix + l))
    .join("\n");
}

/** A list item: `marker` on the first line, the rest indented under it. */
export function listItem(marker: string, first: string, body = ""): string {
  const indent = " ".repeat(marker.length + 1);
  const rest = body.trim() === "" ? "" : `\n\n${prefixLines(body, indent)}`;
  return `${marker} ${first}${rest}`;
}

/** Text safe inside one table cell. */
export function cell(text: string): string {
  return text.trim().replace(/\|/g, "\\|").replace(/\n+/g, "<br>");
}

/** A GFM table. */
export function table(header: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;
  return [line(header), `| ${header.map(() => "---").join(" | ")} |`, ...rows.map(line)].join("\n");
}

/** A GitHub alert block (`> [!NOTE]`), shown as a plain quote elsewhere. */
export function alert(kind: "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION", body: string): string {
  return `> [!${kind}]\n${prefixLines(body, "> ")}`;
}

/** Joins non-empty parts with `sep`. */
export const joinParts = (parts: (string | undefined | false)[], sep = " · ") => parts.filter((p): p is string => !!p).join(sep);

const FENCE_LINE = /^[ \t]*(`{3,}|~{3,})/;

/** Collapses runs of blank lines to one, outside fenced code. */
function tidy(text: string): string {
  const out: string[] = [];
  let open: string | undefined;
  for (const line of text.split("\n")) {
    const f = FENCE_LINE.exec(line);
    if (f) {
      if (!open) open = f[1]![0]!.repeat(f[1]!.length);
      else if (line.trim().startsWith(open) && line.trim().replace(/[`~]/g, "") === "") open = undefined;
    }
    if (!open && line.trim() === "" && (out.length === 0 || out[out.length - 1]!.trim() === "")) continue;
    out.push(open ? line : line.trimEnd());
  }
  while (out.length > 0 && out[out.length - 1]!.trim() === "") out.pop();
  return `${out.join("\n")}\n`;
}

/** The Doc at `source` as plain GitHub-flavored Markdown. */
export function renderGfm(source: string, registry: Registry, options: GfmOptions = {}): string {
  const { meta, body } = splitFrontmatter(source);
  const isRaw = (name: string) => registry.get(name)?.def.children === "raw";
  const tree = parseTags(body, { isRaw });

  const convert = (nodes: Node[]): string => {
    let out = "";
    for (const n of nodes) {
      if (n.type === "text") {
        out += n.value;
        continue;
      }
      const md = element(n);
      if (n.inline) {
        out += md;
        continue;
      }
      // A block inside an indented context (a list item) keeps that indentation on every line.
      const tail = out.slice(out.lastIndexOf("\n") + 1);
      const indent = /^[ \t]*$/.test(tail) ? tail : "";
      out = out.slice(0, out.length - indent.length) + (indent ? prefixLines(md, indent) : md);
    }
    return out;
  };

  const item = (el: ElementNode): MarkdownItem => {
    const comp = registry.get(el.name);
    const parsed = comp?.def.props.strict().safeParse(el.attrs);
    return {
      name: el.name,
      props: parsed?.success ? parsed.data : el.attrs,
      markdown: element(el, true),
      children: comp?.def.children === "raw" ? dedentText(el.raw ?? "") : dedentText(convert(el.children)),
    };
  };

  function element(el: ElementNode, bare = false): string {
    const comp = registry.get(el.name);
    const isRawEl = comp?.def.children === "raw";
    const children = isRawEl ? dedentText(el.raw ?? "") : dedentText(convert(el.children));
    let out: string;
    const parsed = comp?.def.props.strict().safeParse(el.attrs);
    if (!comp || !parsed?.success) out = isRawEl ? fence(children) : children;
    else if (comp.def.markdown) {
      const items = isRawEl ? [] : el.children.filter((c): c is ElementNode => c.type === "element").map(item);
      out = comp.def.markdown({ props: parsed.data, children, ctx: { inline: el.inline, items } });
    } else out = isRawEl ? fence(children) : children;
    if (bare || el.inline) return out;
    return `\n\n${out.trim()}\n\n`;
  }

  let text = convert(tree.nodes);
  const title = typeof meta.title === "string" ? meta.title : undefined;
  if (title && !/^\s*#[ \t]+\S/.test(text)) text = `# ${title}\n\n${text}`;
  if (options.banner) text = `${options.banner}\n\n${text}`;
  return tidy(text.replace(/^\s+/, ""));
}
