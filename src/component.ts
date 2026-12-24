/**
 * The Component contract. No filesystem access here: Components also run in a browser (see `src/embed/`), so the loader
 * that discovers them on disk lives in `registry.ts`.
 */
import type { z } from "zod";
import type { SafeHtml } from "./html.ts";

export type ChildrenKind = "markdown" | "raw";

export interface RenderContext {
  /** True when the tag sits inside a line of text (e.g. a badge mid-sentence) rather than on its own lines. */
  inline: boolean;
  /** Absolute path of the Doc being rendered, when known. */
  docPath?: string;
  /** Render a Markdown string (which may contain `x-*` tags) with the Doc's pipeline. */
  renderMarkdown(source: string, options?: { inline?: boolean }): SafeHtml;
  /** Ask the Page to load a bundled font family (from `assets/fonts/fonts.yaml`) that the Theme may not use. */
  useFont(family: string): void;
  /** Effective render settings after the Doc's frontmatter is applied. */
  settings: RenderSettings;
}

export interface RenderSettings {
  diagrams: "sketch" | "mermaid";
}

export interface PrepareArgs<P> {
  props: P;
  /** Source text between the tags, untouched (for `markdown` children too). */
  source: string;
  docPath?: string;
  settings: RenderSettings;
}

export interface RenderArgs<P, C extends ChildrenKind> {
  props: P;
  /** `markdown`: the children rendered to HTML. `raw`: the children's source text, untouched. */
  children: C extends "markdown" ? SafeHtml : string;
  ctx: RenderContext;
}

/** A child Component of the one being written as plain Markdown (see `markdown`). */
export interface MarkdownItem {
  name: string;
  /** Validated props; the raw attributes when they don't validate. */
  props: Record<string, any>;
  /** The child written as plain Markdown. */
  markdown: string;
  /** `markdown` children: the child's own children as plain Markdown. `raw`: its source text. */
  children: string;
}

export interface MarkdownArgs<P> {
  props: P;
  /** `markdown`: the children written as plain Markdown, dedented and trimmed. `raw`: the source text, dedented. */
  children: string;
  ctx: {
    /** True when the tag sits inside a line of text. */
    inline: boolean;
    /** The child Components, in order, for containers that rebuild them (a table of stats, a list of steps). */
    items: MarkdownItem[];
  };
}

export interface ComponentDefinition<S extends z.AnyZodObject = z.AnyZodObject, C extends ChildrenKind = ChildrenKind> {
  /** Tag name without the `x-` prefix; must equal the Component's folder name. */
  name: string;
  /** One sentence telling the agent when to reach for this Component. */
  useWhen: string;
  /** Props schema; tag attributes arrive as strings (or `true` when bare). Unknown attributes are rejected. */
  props: S;
  children: C;
  /** True when the Component ships `client.js`, inlined once per Page that uses it. */
  interactive: boolean;
  /** A complete, valid usage example. */
  example: string;
  /**
   * True for content that gains from width (maps, diagrams, charts, tables, code): on a Page it may extend past the
   * prose measure into the space beside it. Prose-like Components leave it unset and keep the reading measure.
   */
  wide?: boolean;
  /**
   * Optional async work done before the synchronous `render`, e.g. rendering a diagram into a cache that `render`
   * then reads. Callers run it through `prepareDoc`. It must not throw: record failures for `render` to report.
   */
  prepare?(args: PrepareArgs<z.output<S>>): Promise<void>;
  render(args: RenderArgs<z.output<S>, C>): SafeHtml | string;
  /**
   * The Component as plain GitHub-flavored Markdown, for `adhd build --markdown`: what GitHub and editors show
   * without adhd. Keep every fact the reader needs; drop only the look. Without it, `markdown` children pass through
   * and `raw` children become a code block.
   */
  markdown?(args: MarkdownArgs<z.output<S>>): string;
}

export function defineComponent<S extends z.AnyZodObject, C extends ChildrenKind>(
  def: ComponentDefinition<S, C>,
): ComponentDefinition<S, C> {
  return def;
}

export interface LoadedComponent {
  // Definitions are heterogeneous; props are validated against `def.props` before render.
  def: ComponentDefinition<z.AnyZodObject, any>;
  /** Contents of `style.css` ("" when absent). */
  style: string;
  /** Contents of `client.js`, when present. */
  client?: string;
  dir: string;
}

export type Registry = Map<string, LoadedComponent>;
