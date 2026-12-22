import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import type { SafeHtml } from "./html.ts";
import { COMPONENTS_DIR } from "./paths.ts";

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

const cache = new Map<string, Promise<Registry>>();

/** Discover Components: every `<dir>/<name>/index.ts` default-exporting a `defineComponent(...)`. */
export function loadComponents(dir: string = COMPONENTS_DIR): Promise<Registry> {
  let pending = cache.get(dir);
  if (!pending) {
    pending = discover(dir);
    cache.set(dir, pending);
  }
  return pending;
}

let reloads = 0;

/**
 * Discover the Components in `dir` again, re-importing every `index.ts` so edits take effect (modules those import
 * stay cached), and make the result what `loadComponents(dir)` returns. Rejects, keeping the previous registry, when
 * a Component is invalid.
 */
export async function reloadComponents(dir: string = COMPONENTS_DIR): Promise<Registry> {
  const registry = await discover(dir, `?v=${++reloads}`);
  cache.set(dir, Promise.resolve(registry));
  return registry;
}

async function discover(dir: string, query = ""): Promise<Registry> {
  const registry: Registry = new Map();
  const names = readdirSync(dir)
    .filter((n) => statSync(join(dir, n)).isDirectory() && existsSync(join(dir, n, "index.ts")))
    .sort();
  for (const name of names) {
    const folder = join(dir, name);
    // Discovery by folder: the module set is only known at runtime, so a static import cannot work.
    const mod = (await import(join(folder, "index.ts") + query)) as { default?: ComponentDefinition };
    const def = mod.default;
    if (!def || typeof def.render !== "function") {
      throw new Error(`${folder}/index.ts must default-export defineComponent(...)`);
    }
    if (def.name !== name) throw new Error(`${folder}: component name "${def.name}" must equal its folder name`);
    const stylePath = join(folder, "style.css");
    const clientPath = join(folder, "client.js");
    const client = existsSync(clientPath) ? readFileSync(clientPath, "utf8") : undefined;
    if (def.interactive !== (client !== undefined)) {
      throw new Error(`${folder}: interactive must be true exactly when client.js exists`);
    }
    const style = existsSync(stylePath) ? readFileSync(stylePath, "utf8") : "";
    registry.set(name, {
      def,
      style: def.wide ? `${style}\n${wideRule(name)}` : style,
      client,
      dir: folder,
    });
  }
  return registry;
}

/**
 * Lets a top-level wide Component bleed past the prose column. The Page layout sets `--adhd-bleed-start/end` to the
 * free space beside the measure (0 where there is none), so this one rule works at every width.
 */
function wideRule(name: string): string {
  return `.adhd-doc > .x-${name} { margin-left: calc(-1 * var(--adhd-bleed-start, 0px)); margin-right: calc(-1 * var(--adhd-bleed-end, 0px)); max-width: none; }`;
}
