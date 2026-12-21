import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { dedentBlock } from "../../highlight/index.ts";
import { table } from "../../doc/gfm.ts";

interface Field {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

const COLUMN: Record<string, keyof Field> = {
  field: "name",
  name: "name",
  property: "name",
  key: "name",
  type: "type",
  required: "required",
  req: "required",
  description: "description",
  desc: "description",
  notes: "description",
};
const YES = /^(?:yes|y|true|required|req|✓|✔|x|\*)$/i;
/** `name: type — description`; a `?` after the name marks it optional. */
const LINE = /^([^\s:?]+)(\?)?\s*:\s*(.+?)(?:\s+(?:—|–|--|-|#)\s+(.*))?$/;

function splitRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === "\\" && body[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (c === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

export function parseTable(lines: string[]): Field[] {
  const header = splitRow(lines[0]!).map((h) => COLUMN[h.toLowerCase()]);
  if (!header.includes("name") || !header.includes("type")) {
    throw new Error("the table needs at least Field and Type columns (optionally Required and Description)");
  }
  if (!/^\s*\|?\s*:?-{3,}/.test(lines[1] ?? "")) throw new Error("the table's second line must be the | --- | separator");
  return lines.slice(2).map((line) => {
    const f: Field = { name: "", type: "", required: false, description: "" };
    splitRow(line).forEach((cell, i) => {
      const key = header[i];
      if (key === "required") f.required = YES.test(cell);
      else if (key) f[key] = cell.replace(/^`(.*)`$/, "$1");
    });
    if (f.name === "") throw new Error(`table row has no field name: "${line.trim()}"`);
    return f;
  });
}

export function parseLines(lines: string[]): Field[] {
  return lines.map((line) => {
    const m = LINE.exec(line.trim());
    if (!m) throw new Error(`write each field as "name: type — description" (or use a Markdown table); got "${line.trim()}"`);
    return { name: m[1]!, required: m[2] !== "?", type: m[3]!.trim(), description: m[4]?.trim() ?? "" };
  });
}

export default defineComponent({
  name: "schema",
  useWhen:
    "List the fields of a data shape (request/response body, config, event) with type, required and description; dotted names nest.",
  props: z.object({ title: z.string().optional() }),
  children: "raw",
  interactive: false,
  wide: true,
  example: `<x-schema title="Session">
id: string — Opaque id, safe to log.
user: object — Who the session belongs to.
user.id: string — The user's id.
user.email?: string — Missing for service accounts.
scopes: string[] — Granted scopes, e.g. \`sessions:admin\`.
expiresAt: ISO 8601 date — Absolute expiry; sessions never extend.
</x-schema>`,
  markdown: ({ props, children }) => {
    const lines = children.split("\n").filter((l) => l.trim() !== "");
    const fields = lines[0]?.trim().startsWith("|") ? parseTable(lines) : parseLines(lines);
    const body = table(
      ["Field", "Type", "Required", "Description"],
      fields.map((f) => [`\`${f.name}\``, f.type, f.required ? "yes" : "no", f.description]),
    );
    return props.title ? `**${props.title}**\n\n${body}` : body;
  },
  render: ({ props, children, ctx }) => {
    const lines = dedentBlock(children)
      .split("\n")
      .filter((l) => l.trim() !== "");
    if (lines.length === 0) throw new Error("the schema is empty; write one field per line");
    const fields = lines[0]!.trim().startsWith("|") ? parseTable(lines) : parseLines(lines);
    const rows = fields.map((f) => {
      const parts = f.name.split(".");
      const leaf = parts.pop()!;
      return html`<tr class="x-schema-depth-${Math.min(parts.length, 4)}"><td class="x-schema-name"><code>${
        parts.length > 0 ? html`<span class="x-schema-parent">${parts.join(".")}.</span>` : null
      }${leaf}</code>${f.required ? html` <span class="x-schema-required">required</span>` : null}</td><td class="x-schema-type"><code>${
        f.type
      }</code></td><td class="x-schema-desc">${f.description ? ctx.renderMarkdown(f.description, { inline: true }) : null}</td></tr>`;
    });
    return html`<figure class="x-schema">
${props.title ? html`<figcaption class="x-schema-title">${props.title}</figcaption>` : null}
<div class="x-schema-scroll"><table class="x-schema-table"><thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead><tbody>${rows}</tbody></table></div>
</figure>`;
  },
});
