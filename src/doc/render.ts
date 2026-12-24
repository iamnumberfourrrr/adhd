import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";
import type { LoadedComponent, Registry, RenderContext, RenderSettings } from "../component.ts";
import type { Diagnostic } from "../diagnostics.ts";
import { highlightLines, isSupportedLang } from "../highlight/index.ts";
import { escapeHtml, raw } from "../html.ts";
import { type DocMeta, splitFrontmatter } from "./frontmatter.ts";
import { type ElementNode, type Node, parseTags, type TagTree } from "./tags.ts";

const md = new MarkdownIt({ html: true, linkify: true });
// Link only URLs with a scheme: fuzzy matching turns file names like `SKILL.md` (Moldova's TLD) into web links.
md.linkify.set({ fuzzyLink: false });
// A wrapper scrolls a table wider than the page, so the table itself can fill the width it is given.
md.renderer.rules.table_open = () => '<div class="adhd-table">\n<table>\n';
md.renderer.rules.table_close = () => "</table>\n</div>\n";

export interface Heading {
  level: number;
  id: string;
  text: string;
}

export interface RenderedDoc {
  meta: DocMeta;
  /** Frontmatter title, else the leading `# heading` text: names the Doc in the index, sidebar, search and `<title>`. */
  title?: string;
  /** The leading `# heading` text, when the Doc starts with one: the title the Page displays. */
  heading?: string;
  /** Rendered content, without its leading `# heading` (see `titleHtml`). */
  html: string;
  /** The leading `# heading` removed from `html`; put it back when no Chrome header shows the title. */
  titleHtml?: string;
  /** Top-level `##` and `###` headings, for the table of contents. */
  headings: Heading[];
  /** Names of the Components the Doc uses. */
  used: Set<string>;
  /** Bundled font families Components asked for via `ctx.useFont`, beyond the Theme's own. */
  fonts: Set<string>;
  /** Frontmatter `summary`, else the first `tldr`, else the first paragraph, as plain text. */
  summary?: string;
  diagnostics: Diagnostic[];
  /** Body source with frontmatter blanked (same line numbers as the file). */
  body: string;
  tree: TagTree;
  /** Text Components sent through `ctx.renderMarkdown`, so `check` can lint it like Doc text. */
  fragments: MarkdownFragment[];
}

export interface MarkdownFragment {
  source: string;
  /** The tag pre-pass of `source` (its own code and raw ranges). */
  tree: TagTree;
  /** The element whose Component rendered it; its offsets are in the Doc body unless it was itself parsed from a fragment. */
  element: ElementNode;
}

export interface RenderOptions {
  registry: Registry;
  docPath?: string;
  /** Project/global `diagrams` setting; the Doc's frontmatter wins over it. Default `sketch`. */
  diagrams?: RenderSettings["diagrams"];
}

interface State {
  registry: Registry;
  /** Body source, for positions of fenced diagrams. */
  body: string;
  /** Where the next fenced diagram's source is searched from. */
  fenceCursor: number;
  docPath?: string;
  settings: RenderSettings;
  diagnostics: Diagnostic[];
  used: Set<string>;
  fonts: Set<string>;
  headings: Heading[];
  slugs: Map<string, number>;
  tldr?: string;
  fragments: MarkdownFragment[];
}

const BLOCK_SLOT = /<!--adhd:(\d+)-->/g;
const INLINE_SLOT = /\uE000(\d+)\uE001/g;

export function plainText(htmlText: string): string {
  return htmlText
    .replace(/<\/(?:p|div|li|h[1-6]|section|aside|td|th|tr|pre|blockquote)>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]!)
    .replace(/\s+/g, " ")
    .trim();
}

export function slugify(text: string, slugs: Map<string, number>): string {
  const base =
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-") || "section";
  const n = slugs.get(base) ?? 0;
  slugs.set(base, n + 1);
  return n === 0 ? base : `${base}-${n}`;
}

function dedent(text: string): string {
  let min = Number.POSITIVE_INFINITY;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    min = Math.min(min, /^[ \t]*/.exec(line)![0].length);
  }
  if (min === 0 || min === Number.POSITIVE_INFINITY) return text;
  return text
    .split("\n")
    .map((l) => l.slice(Math.min(min, /^[ \t]*/.exec(l)![0].length)))
    .join("\n");
}

function errorBox(inline: boolean, message: string, inner: string): string {
  const tag = inline ? "span" : "div";
  return `<${tag} class="adhd-error" role="alert"><${tag} class="adhd-error-title">${escapeHtml(message)}</${tag}>${inner}</${tag}>`;
}

function renderElement(el: ElementNode, state: State): string {
  const comp: LoadedComponent | undefined = state.registry.get(el.name);
  const at = { line: el.line, col: el.col };
  if (!comp) {
    state.diagnostics.push({
      severity: "error",
      code: "unknown-component",
      message: `Unknown component <x-${el.name}>; run \`adhd components\` for the list`,
      ...at,
    });
    return errorBox(el.inline, `Unknown component <x-${el.name}>`, renderNodes(el.children, state, el.inline, false));
  }
  state.used.add(el.name);
  const { def } = comp;
  const parsed = def.props.strict().safeParse(el.attrs);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const prop =
        issue.code === "unrecognized_keys" ? issue.keys.map((k) => `"${k}"`).join(", ") : `"${issue.path.join(".")}"`;
      state.diagnostics.push({
        severity: "error",
        code: "invalid-prop",
        message:
          issue.code === "unrecognized_keys"
            ? `<x-${el.name}> has no prop ${prop}; see \`adhd components ${el.name}\``
            : `<x-${el.name}> prop ${prop}: ${issue.message}`,
        ...at,
      });
    }
    const inner = def.children === "raw" ? escapeHtml(el.raw ?? "") : renderNodes(el.children, state, el.inline, false);
    return errorBox(el.inline, `Invalid props on <x-${el.name}>`, inner);
  }
  const children =
    def.children === "raw" ? (el.raw ?? "") : raw(renderNodes(el.children, state, el.inline, false));
  if (el.name === "tldr" && state.tldr === undefined && typeof children !== "string") {
    state.tldr = plainText(children.value);
  }
  const ctx: RenderContext = {
    inline: el.inline,
    docPath: state.docPath,
    renderMarkdown: (source, options) => {
      const tree = parseTags(source, { isRaw: (n) => state.registry.get(n)?.def.children === "raw" });
      state.diagnostics.push(...tree.diagnostics.map((d) => ({ ...d, line: el.line, col: el.col })));
      state.fragments.push({ source, tree, element: el });
      return raw(renderNodes(tree.nodes, state, options?.inline ?? false, false));
    },
    useFont: (family) => {
      state.fonts.add(family);
    },
    settings: state.settings,
  };
  try {
    return String(def.render({ props: parsed.data, children, ctx }));
  } catch (err) {
    state.diagnostics.push({
      severity: "error",
      code: "render-error",
      message: `<x-${el.name}> failed to render: ${(err as Error).message}`,
      ...at,
    });
    return errorBox(el.inline, `<x-${el.name}> failed to render`, "");
  }
}

interface Rendered {
  html: string;
  tokens: Token[];
  slots: string[];
}

function renderTokens(nodes: Node[], state: State, inline: boolean, topLevel: boolean): Rendered {
  const slots: string[] = [];
  let buf = "";
  for (const node of nodes) {
    if (node.type === "text") {
      buf += node.value;
      continue;
    }
    const i = slots.push(renderElement(node, state)) - 1;
    buf += node.inline ? `\uE000${i}\uE001` : `<!--adhd:${i}-->`;
  }
  if (inline) return { html: fillSlots(md.renderInline(buf.trim()), slots), tokens: [], slots };
  const env = {};
  const tokens = md.parse(topLevel ? buf : dedent(buf), env);
  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t]!;
    if (tok.type === "fence") {
      renderFence(tok, nodes, state);
      continue;
    }
    if (tok.type !== "heading_open") continue;
    // The heading as rendered, not its Markdown source: no backticks, emphasis markers or link URLs.
    const inline = md.renderer.renderInline(tokens[t + 1]?.children ?? [], md.options, env);
    const text = plainText(inline.replace(INLINE_SLOT, (_, i: string) => slots[Number(i)]!));
    const id = slugify(text, state.slugs);
    tok.attrSet("id", id);
    const level = Number(tok.tag.slice(1));
    if (topLevel && (level === 2 || level === 3)) state.headings.push({ level, id, text });
  }
  return { html: "", tokens, slots };
}

const fenceLang = (tok: Token) => tok.info.trim().split(/\s+/)[0]!.toLowerCase();

/**
 * A ```mermaid fence renders exactly as `<x-diagram>` with that source; a fence in another supported
 * language is highlighted like the `code` Component (token colors only). Others keep markdown-it's output.
 */
function renderFence(tok: Token, nodes: Node[], state: State): void {
  const lang = fenceLang(tok);
  if (lang === "mermaid" && state.registry.has("diagram")) {
    // Slots and dedenting shift token lines, so find the fence's source in the body instead.
    const found = state.body.indexOf(tok.content, Math.max(nodes[0]?.start ?? 0, state.fenceCursor));
    const offset = found >= 0 ? found : (nodes[0]?.start ?? 0);
    if (found >= 0) state.fenceCursor = found + 1;
    let line = found >= 0 ? 0 : 1 + (tok.map?.[0] ?? 0);
    for (let i = 0; i < offset; i++) if (state.body.charCodeAt(i) === 10) line++;
    const el: ElementNode = {
      type: "element",
      name: "diagram",
      attrs: {},
      children: [],
      raw: tok.content,
      selfClosing: false,
      start: offset,
      end: offset,
      contentStart: offset,
      contentEnd: offset,
      inline: false,
      line: Math.max(line, 1),
      col: 1,
    };
    tok.type = "html_block";
    tok.content = `${renderElement(el, state)}\n`;
    return;
  }
  if (lang === "" || !isSupportedLang(lang)) return;
  const code = tok.content.endsWith("\n") ? tok.content.slice(0, -1) : tok.content;
  tok.type = "html_block";
  tok.content = `<pre><code class="language-${escapeHtml(lang)}">${highlightLines(code, lang).join("\n")}\n</code></pre>\n`;
}

/** Mermaid fences in Markdown text (outside raw-children Components), for `prepareDoc`. */
function mermaidFences(nodes: Node[], registry: Registry, topLevel: boolean, out: string[]): void {
  let buf = "";
  for (const node of nodes) {
    if (node.type === "text") {
      buf += node.value;
      continue;
    }
    buf += node.inline ? "\uE000\uE001" : "<!--adhd-->";
    if (registry.get(node.name)?.def.children !== "raw") mermaidFences(node.children, registry, false, out);
  }
  if (!buf.includes("mermaid")) return;
  for (const tok of md.parse(topLevel ? buf : dedent(buf), {})) {
    if (tok.type === "fence" && fenceLang(tok) === "mermaid") out.push(tok.content);
  }
}

function renderNodes(nodes: Node[], state: State, inline: boolean, topLevel: boolean): string {
  const r = renderTokens(nodes, state, inline, topLevel);
  if (inline) return r.html;
  return fillSlots(md.renderer.render(r.tokens, md.options, {}), r.slots);
}

function fillSlots(out: string, slots: string[]): string {
  return out
    .replace(BLOCK_SLOT, (_, i: string) => slots[Number(i)]!)
    .replace(INLINE_SLOT, (_, i: string) => slots[Number(i)]!);
}

function settingsFor(meta: DocMeta, options: RenderOptions): RenderSettings {
  return { diagrams: meta.diagrams ?? options.diagrams ?? "sketch" };
}

/**
 * Run every Component's async `prepare` for the Doc (e.g. diagrams into their cache). Await it before `renderDoc`
 * wherever the Page will be shown or checked; without it, preparing Components render from a cold cache.
 */
export async function prepareDoc(source: string, options: RenderOptions): Promise<void> {
  const fm = splitFrontmatter(source);
  const tree = parseTags(fm.body, { isRaw: (n) => options.registry.get(n)?.def.children === "raw" });
  const settings = settingsFor(fm.meta, options);
  const jobs: Promise<void>[] = [];
  const walk = (nodes: Node[]) => {
    for (const node of nodes) {
      if (node.type !== "element") continue;
      const def = options.registry.get(node.name)?.def;
      const parsed = def?.prepare ? def.props.safeParse(node.attrs) : undefined;
      if (def?.prepare && parsed?.success) {
        const source = node.raw ?? fm.body.slice(node.contentStart, node.contentEnd);
        jobs.push(def.prepare({ props: parsed.data, source, docPath: options.docPath, settings }));
      }
      walk(node.children);
    }
  };
  walk(tree.nodes);
  const diagram = options.registry.get("diagram")?.def;
  if (diagram?.prepare) {
    const fences: string[] = [];
    mermaidFences(tree.nodes, options.registry, true, fences);
    for (const source of fences) jobs.push(diagram.prepare({ props: {}, source, docPath: options.docPath, settings }));
  }
  await Promise.allSettled(jobs);
}

export function renderDoc(source: string, options: RenderOptions): RenderedDoc {
  const fm = splitFrontmatter(source);
  const tree = parseTags(fm.body, { isRaw: (n) => options.registry.get(n)?.def.children === "raw" });
  const state: State = {
    registry: options.registry,
    body: fm.body,
    fenceCursor: 0,
    docPath: options.docPath,
    settings: settingsFor(fm.meta, options),
    diagnostics: [...fm.diagnostics, ...tree.diagnostics],
    used: new Set(),
    fonts: new Set(),
    headings: [],
    slugs: new Map(),
    fragments: [],
  };
  const { tokens, slots } = renderTokens(tree.nodes, state, false, true);

  let heading: string | undefined;
  let titleHtml: string | undefined;
  const first = tokens[0];
  if (first?.type === "heading_open" && first.tag === "h1") {
    heading = plainText(fillSlots(md.renderer.renderInline(tokens[1]?.children ?? [], md.options, {}), slots));
    titleHtml = fillSlots(md.renderer.render(tokens.splice(0, 3), md.options, {}), slots);
  }
  const title = fm.meta.title ?? heading;

  let summary = fm.meta.summary ?? state.tldr;
  if (summary === undefined) {
    const p = tokens.findIndex((t) => t.type === "paragraph_open" && t.level === 0);
    const inlineTok = p >= 0 ? tokens[p + 1] : undefined;
    if (inlineTok?.children) {
      summary = plainText(fillSlots(md.renderer.renderInline(inlineTok.children, md.options, {}), slots)) || undefined;
    }
  }

  return {
    meta: fm.meta,
    title,
    heading,
    titleHtml,
    html: fillSlots(md.renderer.render(tokens, md.options, {}), slots),
    headings: state.headings,
    used: state.used,
    fonts: state.fonts,
    summary,
    diagnostics: state.diagnostics.sort((a, b) => a.line - b.line || a.col - b.col),
    body: fm.body,
    tree,
    fragments: state.fragments,
  };
}
