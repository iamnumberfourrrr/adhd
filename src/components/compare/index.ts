import { z } from "zod";
import { defineComponent, type RenderContext } from "../../component.ts";
import { html, type SafeHtml } from "../../html.ts";

/** Cell marks: a cell that is, or starts with, one of these renders as a labelled badge. */
const MARKS: Record<string, { kind: "yes" | "no" | "partial"; label: string }> = {
  "✓": { kind: "yes", label: "Yes" },
  "✔": { kind: "yes", label: "Yes" },
  "✗": { kind: "no", label: "No" },
  "✘": { kind: "no", label: "No" },
  "~": { kind: "partial", label: "Partly" },
};
const MARK = /^([✓✔✗✘~])(?:\s+|$)/u;
const SEPARATOR_CELL = /^:?-{3,}:?$/;

/** Split one table row into trimmed cells; `\|` is a literal pipe. */
function cells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

interface Table {
  corner: string;
  options: string[];
  rows: { criterion: string; values: string[] }[];
}

/** Parse the body as a Markdown table, throwing a message that says how to fix it. */
function parseTable(source: string): Table {
  const lines = source.split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) throw new Error("the body must be a Markdown table: a header row of options, a --- row, then one row per criterion");
  lines.forEach((l, i) => {
    if (!l.includes("|")) throw new Error(`table line ${i + 1} is not a table row (cells are separated by |): "${l.trim()}"`);
  });
  const header = cells(lines[0]!);
  if (header.length < 3) {
    throw new Error(`the header row needs a criterion column and at least two option columns; got ${header.length} column(s)`);
  }
  const sep = lines[1] ? cells(lines[1]) : [];
  if (!lines[1] || !sep.every((c) => SEPARATOR_CELL.test(c))) {
    throw new Error("table line 2 must be the separator row, like | --- | --- | --- |");
  }
  if (sep.length !== header.length) {
    throw new Error(`the separator row has ${sep.length} columns but the header has ${header.length}`);
  }
  const options = header.slice(1);
  const blank = options.findIndex((o) => o === "");
  if (blank >= 0) throw new Error(`option column ${blank + 1} has an empty header; name every option`);
  const dup = options.find((o, i) => options.indexOf(o) !== i);
  if (dup !== undefined) throw new Error(`option "${dup}" appears twice in the header`);
  const body = lines.slice(2);
  if (body.length === 0) throw new Error("the table has no criteria; add one row per criterion below the separator row");
  const rows = body.map((l, i) => {
    const row = cells(l);
    if (row.length !== header.length) {
      throw new Error(`table line ${i + 3} has ${row.length} columns but the header has ${header.length}: "${l.trim()}"`);
    }
    if (row[0] === "") throw new Error(`table line ${i + 3} has no criterion in its first column`);
    return { criterion: row[0]!, values: row.slice(1) };
  });
  return { corner: header[0]!, options, rows };
}

function renderCell(text: string, ctx: RenderContext): SafeHtml {
  const mark = MARK.exec(text);
  if (!mark) return ctx.renderMarkdown(text, { inline: true });
  const { kind, label } = MARKS[mark[1]!]!;
  const rest = text.slice(mark[0].length);
  return html`<span class="x-compare-mark x-compare-mark--${kind}"><span aria-hidden="true">${mark[1]}</span><span class="x-compare-sr">${label}</span></span>${rest === "" ? "" : html` ${ctx.renderMarkdown(rest, { inline: true })}`}`;
}

export default defineComponent({
  name: "compare",
  useWhen:
    "Compare two or more options across several criteria in one table and highlight the winner; use proscons instead for the trade-offs of a single option.",
  props: z.object({
    winner: z.string().min(1).optional(),
    caption: z.string().min(1).optional(),
  }),
  children: "raw",
  interactive: false,
  wide: true,
  example: `<x-compare winner="Postgres" caption="Primary datastore for the orders service">
| Criterion        | Postgres            | MongoDB         | DynamoDB              |
| ---------------- | ------------------- | --------------- | --------------------- |
| Transactions     | ✓                   | ~ single-doc    | ~ 100 items max       |
| Ad-hoc reporting | ✓ plain SQL         | ✗               | ✗ needs an export     |
| Ops burden       | ~ we run it already | ✗ new cluster   | ✓ fully managed       |
| Cost at 1k rps   | **$400/mo**         | $650/mo         | $900/mo               |
</x-compare>`,
  markdown: ({ props, children }) =>
    [props.caption && `**${props.caption}**`, children, props.winner && `**Winner:** ${props.winner}`].filter(Boolean).join("\n\n"),
  render: ({ props, children, ctx }) => {
    const table = parseTable(children);
    const win = props.winner === undefined ? -1 : table.options.indexOf(props.winner);
    if (props.winner !== undefined && win < 0) {
      throw new Error(
        `winner="${props.winner}" is not an option in the header; use one of ${table.options.map((o) => `"${o}"`).join(", ")}`,
      );
    }
    const cls = (i: number) => (i === win ? "x-compare-cell x-compare-win" : "x-compare-cell");
    return html`<figure class="x-compare">
<div class="x-compare-scroll" tabindex="0" role="region" aria-label="${props.caption ?? "Comparison"}">
<table>
${props.caption === undefined ? "" : html`<caption>${props.caption}</caption>`}
<thead><tr><th scope="col" class="x-compare-criterion">${ctx.renderMarkdown(table.corner, { inline: true })}</th>${table.options.map(
      (o, i) =>
        html`<th scope="col" class="${cls(i)}">${ctx.renderMarkdown(o, { inline: true })}${i === win ? html` <span class="x-compare-winner">Winner</span>` : ""}</th>`,
    )}</tr></thead>
<tbody>
${table.rows.map(
  (r) =>
    html`<tr><th scope="row" class="x-compare-criterion">${ctx.renderMarkdown(r.criterion, { inline: true })}</th>${r.values.map(
      (v, i) => html`<td class="${cls(i)}">${renderCell(v, ctx)}</td>`,
    )}</tr>\n`,
)}</tbody>
</table>
</div>
</figure>`;
  },
});
