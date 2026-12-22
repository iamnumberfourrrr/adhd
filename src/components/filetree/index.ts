import { z } from "zod";
import { defineComponent, type RenderContext } from "../../component.ts";
import { html, type SafeHtml } from "../../html.ts";
import { fence } from "../../doc/gfm.ts";

export interface Entry {
  name: string;
  note?: string;
  dir: boolean;
  indent: number;
  children: Entry[];
}

/** `name  # note`: the note starts at a `#` preceded by whitespace. */
const LINE = /^(.*?)(?:\s+#\s*(.*))?$/;

export function parseTree(src: string): Entry[] {
  const root: Entry = { name: "", dir: true, indent: -1, children: [] };
  const stack: Entry[] = [root];
  for (const rawLine of src.replace(/\r\n?/g, "\n").split("\n")) {
    // Pasted `tree` output and list bullets: leading guide characters count as indentation.
    const expanded = rawLine.replace(/\t/g, "    ");
    const guide = /^[\s\u00a0│├└─┬┼┃┣┗━|`*+-]*/.exec(expanded)![0];
    const line = " ".repeat(guide.length) + expanded.slice(guide.length);
    if (line.trim() === "") continue;
    const indent = /^ */.exec(line)![0].length;
    const m = LINE.exec(line.trim())!;
    let name = m[1]!;
    const dir = name.endsWith("/");
    if (dir) name = name.slice(0, -1);
    while (stack[stack.length - 1]!.indent >= indent) stack.pop();
    const entry: Entry = { name, note: m[2]?.trim() || undefined, dir, indent, children: [] };
    stack[stack.length - 1]!.children.push(entry);
    stack.push(entry);
  }
  return root.children;
}

function renderEntries(entries: Entry[], ctx: RenderContext): SafeHtml {
  return html`<ul>${entries.map((e) => {
    const dir = e.dir || e.children.length > 0;
    return html`<li class="x-filetree-${dir ? "dir" : "file"}"><span class="x-filetree-entry"><span class="x-filetree-name">${e.name}${dir ? "/" : ""}</span>${
      e.note ? html`<span class="x-filetree-note">${ctx.renderMarkdown(e.note, { inline: true })}</span>` : null
    }</span>${e.children.length > 0 ? renderEntries(e.children, ctx) : null}</li>`;
  })}</ul>`;
}

export default defineComponent({
  name: "filetree",
  useWhen: "Show where files live in a directory, one indented path per line with an optional `# note`.",
  props: z.object({ title: z.string().optional() }),
  children: "raw",
  interactive: false,
  example: `<x-filetree title="Repository layout">
src/
  cli/
    main.ts        # entry point, parses argv
  components/      # one folder per Component
    callout/
      index.ts
      style.css
  render.ts        # Markdown + tags to HTML
package.json
</x-filetree>`,
  markdown: ({ props, children }) => [props.title && `**${props.title}**`, fence(children)].filter(Boolean).join("\n\n"),
  render: ({ props, children, ctx }) => {
    const entries = parseTree(children);
    if (entries.length === 0) throw new Error("the tree is empty; list one path per line, indenting children");
    return html`<figure class="x-filetree">
${props.title ? html`<figcaption class="x-filetree-title">${props.title}</figcaption>` : null}
<div class="x-filetree-body">${renderEntries(entries, ctx)}</div>
</figure>`;
  },
});
