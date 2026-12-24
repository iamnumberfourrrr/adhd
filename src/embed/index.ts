/**
 * adhd's renderer for another program's page, such as an editor's preview. It runs in a browser: no filesystem, no
 * WebAssembly, no `eval`. The host bundles it, loads `style.css` (`adhd/embed.css`), and puts the class `adhd-embed` on
 * an ancestor of the content, `adhd-doc` on its container, and `data-mode="dark"` beside `adhd-embed` for dark Mode.
 *
 * The HTML is not sanitized: a Doc may hold raw HTML. A host that opens untrusted files must sanitize it.
 */
import type { Registry } from "../component.ts";
import { diagramComponent } from "../components/diagram/define.ts";
import { lintDiagram } from "../diagram/lint.ts";
import { type DocMeta, splitFrontmatter } from "../doc/frontmatter.ts";
import { dedentText } from "../doc/gfm.ts";
import { renderDoc } from "../doc/render.ts";
import { type ElementNode, parseTags } from "../doc/tags.ts";
import { escapeHtml } from "../html.ts";
import { COMPONENTS } from "./components.ts";

/** Diagrams come out as ```mermaid code blocks for the host to draw. */
const diagram = diagramComponent({
  result: (source) => {
    const text = dedentText(source);
    const error = lintDiagram(text);
    return error ? { error } : { svg: `<pre><code class="language-mermaid">${escapeHtml(text)}</code></pre>` };
  },
});

const registry: Registry = new Map(
  [...COMPONENTS, diagram].map((def) => [def.name, { def, style: "", dir: "" }]),
);

/** Names of the Components, without the `x-` prefix. */
export const componentNames: readonly string[] = [...registry.keys()].sort();

export type { DocMeta };

/**
 * The Doc's valid frontmatter settings, and its source with LF line ends and the frontmatter blanked out (line numbers
 * stay the same).
 */
export function splitEmbedded(source: string): { meta: DocMeta; body: string } {
  const { meta, body } = splitFrontmatter(source);
  return { meta, body };
}

/**
 * The id adhd gives a heading with this text. `seen` counts the ids used so far. A host that renders a Doc block by block
 * needs it: `renderEmbedded` only numbers repeated headings within one call.
 */
export { slugify } from "../doc/render.ts";

/** Where a top-level Component tag stands in the source: `[start, end)` offsets. */
export interface ComponentRange {
  name: string;
  start: number;
  end: number;
  /** True when the tag shares its lines with other text. */
  inline: boolean;
}

/** The outermost `x-*` tags in `source`, in order; tags shown as code don't count. */
export function componentRanges(source: string): ComponentRange[] {
  return parseTags(source, { isRaw: (n) => registry.get(n)?.def.children === "raw" })
    .nodes.filter((n): n is ElementNode => n.type === "element")
    .map(({ name, start, end, inline }) => ({ name, start, end, inline }));
}

/** Renders a Doc, or any run of its top-level blocks, to HTML. A leading `# heading` stays in place. */
export function renderEmbedded(source: string): string {
  const doc = renderDoc(source, { registry });
  return (doc.titleHtml ?? "") + doc.html;
}
