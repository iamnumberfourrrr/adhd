import { z } from "zod";
import { defineComponent, type RenderContext } from "../../component.ts";
import { escapeHtml, html, raw, type SafeHtml } from "../../html.ts";

const SEPARATOR_CELL = /^:?-{3,}:?$/;
/** A cell number: optional sign and currency, thousands commas, optional trailing unit like `%` or `ms`. */
const NUMBER_CELL = /^([-+−]?)\s*[$€£¥]?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(?:%|[a-zA-Zµ]{1,4})?$/;

/** Split one table row into trimmed cells; `\|` is a literal pipe. */
function cells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

interface Table {
  axis: string;
  series: string[];
  labels: string[];
  /** `values[row][series]`. */
  values: number[][];
}

function parseNumber(cell: string, where: string): number {
  const m = NUMBER_CELL.exec(cell);
  if (!m) throw new Error(`${where}: "${cell}" is not a number; write plain numbers like 1200, 3.5, 12% or $400`);
  const n = Number(`${m[2]!.replace(/,/g, "")}${m[3] ?? ""}`);
  return m[1] === "-" || m[1] === "−" ? -n : n;
}

function parseTable(source: string): Table {
  const lines = source.split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) {
    throw new Error("the body must be a Markdown table: a header row (label column, then one column per series), a --- row, then one row per category");
  }
  lines.forEach((l, i) => {
    if (!l.includes("|")) throw new Error(`table line ${i + 1} is not a table row (cells are separated by |): "${l.trim()}"`);
  });
  const header = cells(lines[0]!);
  if (header.length < 2) throw new Error("the header row needs a label column and at least one value column");
  const sep = lines[1] ? cells(lines[1]) : [];
  if (!lines[1] || !sep.every((c) => SEPARATOR_CELL.test(c))) {
    throw new Error("table line 2 must be the separator row, like | --- | --- |");
  }
  const series = header.slice(1);
  const blank = series.findIndex((s) => s === "");
  if (blank >= 0) throw new Error(`value column ${blank + 1} has an empty header; name every series`);
  const body = lines.slice(2);
  if (body.length === 0) throw new Error("the table has no rows; add one row per category below the separator row");
  const labels: string[] = [];
  const values = body.map((l, i) => {
    const row = cells(l);
    if (row.length !== header.length) {
      throw new Error(`table line ${i + 3} has ${row.length} columns but the header has ${header.length}: "${l.trim()}"`);
    }
    if (row[0] === "") throw new Error(`table line ${i + 3} has no label in its first column`);
    labels.push(row[0]!);
    return row.slice(1).map((c, s) => parseNumber(c, `table line ${i + 3}, column "${series[s]}"`));
  });
  return { axis: header[0]!, series, labels, values };
}

/** Round to a readable step: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(span: number, target: number): number {
  const raw = span / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

function ticks(min: number, max: number): number[] {
  if (min === max) max = min === 0 ? 1 : min + Math.abs(min);
  const step = niceStep(max - min, 4);
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

function format(n: number, unit: string | undefined): string {
  const abs = Math.abs(n);
  const s =
    abs >= 1_000_000
      ? `${Number((n / 1_000_000).toPrecision(3))}M`
      : abs >= 10_000
        ? `${Number((n / 1000).toPrecision(3))}k`
        : Number(n.toPrecision(6)).toLocaleString("en-US");
  return unit ? `${s}${unit}` : s;
}

/** Approximate rendered width of label text at the chart's 12px font. */
const textWidth = (s: string) => s.length * 6.6;
const n2 = (v: number) => Number(v.toFixed(2));
const color = (s: number) => `var(--chart-${(s % 6) + 1})`;

const W = 640;
const H = 300;
const FONT = 12;

interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
  rotate: boolean;
  y: (v: number) => number;
  ticks: number[];
}

function frame(table: Table, lo: number, hi: number, unit: string | undefined, slots: number): Frame {
  const t = ticks(lo, hi);
  const left = Math.max(...t.map((v) => textWidth(format(v, unit)))) + 14;
  const right = 16;
  const band = (W - left - right) / slots;
  const longest = Math.max(...table.labels.map(textWidth));
  const rotate = longest > band - 6;
  const bottom = (rotate ? Math.min(longest, 110) * 0.6 + 16 : 22) + (table.axis ? 18 : 0);
  const top = 12;
  const plotH = H - top - bottom;
  const min = t[0]!;
  const max = t[t.length - 1]!;
  return { left, right, top, bottom, rotate, ticks: t, y: (v) => top + plotH * (1 - (v - min) / (max - min)) };
}

function axes(f: Frame, table: Table, unit: string | undefined, xOf: (i: number) => number): string {
  const parts: string[] = [];
  for (const v of f.ticks) {
    const y = n2(f.y(v));
    parts.push(
      `<line x1="${n2(f.left)}" x2="${W - f.right}" y1="${y}" y2="${y}" stroke="var(--color-border)" stroke-width="1"${v === 0 ? "" : ' stroke-dasharray="2 3"'}/>`,
      `<text x="${n2(f.left - 8)}" y="${y}" dy="0.32em" text-anchor="end" fill="var(--color-text-muted)">${escapeHtml(format(v, unit))}</text>`,
    );
  }
  const base = H - f.bottom;
  table.labels.forEach((label, i) => {
    const x = n2(xOf(i));
    const shown = label.length > 18 && f.rotate ? `${label.slice(0, 17)}…` : label;
    parts.push(
      f.rotate
        ? `<text x="${x}" y="${base + 14}" text-anchor="end" transform="rotate(-35 ${x} ${base + 14})" fill="var(--color-text-muted)">${escapeHtml(shown)}</text>`
        : `<text x="${x}" y="${base + 16}" text-anchor="middle" fill="var(--color-text-muted)">${escapeHtml(shown)}</text>`,
    );
  });
  if (table.axis) {
    parts.push(
      `<text x="${n2((f.left + W - f.right) / 2)}" y="${H - 4}" text-anchor="middle" fill="var(--color-text-subtle)">${escapeHtml(table.axis)}</text>`,
    );
  }
  return parts.join("");
}

function barChart(table: Table, unit: string | undefined): string {
  const all = table.values.flat();
  const f = frame(table, Math.min(0, ...all), Math.max(0, ...all), unit, table.labels.length);
  const band = (W - f.left - f.right) / table.labels.length;
  const group = band * 0.72;
  const bar = group / table.series.length;
  const showValues = all.length <= 12;
  const marks: string[] = [];
  table.values.forEach((row, i) => {
    row.forEach((v, s) => {
      const x = f.left + band * i + (band - group) / 2 + bar * s;
      const y0 = f.y(0);
      const y1 = f.y(v);
      const label = `${table.series.length > 1 ? `${table.series[s]}, ` : ""}${table.labels[i]}: ${format(v, unit)}`;
      marks.push(
        `<rect x="${n2(x + 1)}" y="${n2(Math.min(y0, y1))}" width="${n2(Math.max(bar - 2, 1))}" height="${n2(Math.max(Math.abs(y1 - y0), 0.5))}" rx="2" fill="${color(s)}"><title>${escapeHtml(label)}</title></rect>`,
      );
      if (showValues) {
        marks.push(
          `<text x="${n2(x + bar / 2)}" y="${n2(v >= 0 ? y1 - 5 : y1 + FONT + 2)}" text-anchor="middle" fill="var(--color-text)">${escapeHtml(format(v, unit))}</text>`,
        );
      }
    });
  });
  return axes(f, table, unit, (i) => f.left + band * i + band / 2) + marks.join("");
}

function lineChart(table: Table, unit: string | undefined): string {
  if (table.labels.length < 2) throw new Error("a line chart needs at least two rows; use type=\"bar\" for one");
  const all = table.values.flat();
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const f = frame(table, lo >= 0 && lo <= hi / 2 ? 0 : lo, hi, unit, table.labels.length - 1);
  const pad = 12;
  const step = (W - f.left - f.right - 2 * pad) / (table.labels.length - 1);
  const xOf = (i: number) => f.left + pad + step * i;
  const marks: string[] = [];
  table.series.forEach((name, s) => {
    const pts = table.values.map((row, i) => `${n2(xOf(i))},${n2(f.y(row[s]!))}`);
    marks.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${color(s)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
    table.values.forEach((row, i) => {
      const label = `${table.series.length > 1 ? `${name}, ` : ""}${table.labels[i]}: ${format(row[s]!, unit)}`;
      marks.push(
        `<circle cx="${n2(xOf(i))}" cy="${n2(f.y(row[s]!))}" r="3.5" fill="${color(s)}" stroke="var(--color-surface)" stroke-width="1.5"><title>${escapeHtml(label)}</title></circle>`,
      );
    });
  });
  return axes(f, table, unit, xOf) + marks.join("");
}

const PIE = 240;

function pieChart(table: Table, unit: string | undefined): string {
  if (table.series.length !== 1) {
    throw new Error(`a pie chart takes one value column; this table has ${table.series.length} (${table.series.join(", ")})`);
  }
  const values = table.values.map((r) => r[0]!);
  const neg = values.findIndex((v) => v < 0);
  if (neg >= 0) throw new Error(`a pie chart cannot show the negative value of "${table.labels[neg]}"`);
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) throw new Error("a pie chart needs at least one value above zero");
  const c = PIE / 2;
  const r = c - 4;
  let angle = -Math.PI / 2;
  return values
    .map((v, i) => {
      const label = `${table.labels[i]}: ${format(v, unit)} (${Math.round((v / total) * 100)}%)`;
      const sweep = (v / total) * Math.PI * 2;
      const a0 = angle;
      angle += sweep;
      if (v === 0) return "";
      if (v === total) {
        return `<circle cx="${c}" cy="${c}" r="${r}" fill="${color(i)}"><title>${escapeHtml(label)}</title></circle>`;
      }
      const [x0, y0] = [c + r * Math.cos(a0), c + r * Math.sin(a0)];
      const [x1, y1] = [c + r * Math.cos(angle), c + r * Math.sin(angle)];
      return `<path d="M${c},${c}L${n2(x0)},${n2(y0)}A${r},${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${n2(x1)},${n2(y1)}Z" fill="${color(i)}" stroke="var(--color-surface)" stroke-width="2"><title>${escapeHtml(label)}</title></path>`;
    })
    .join("");
}

function legend(names: string[], ctx: RenderContext, extra?: string[]): SafeHtml {
  return html`<ul class="x-chart-legend">${names.map(
    (n, i) =>
      html`<li><span class="x-chart-swatch x-chart-swatch--${(i % 6) + 1}" aria-hidden="true"></span>${ctx.renderMarkdown(n, { inline: true })}${extra ? html` <span class="x-chart-legend-value">${extra[i]!}</span>` : null}</li>`,
  )}</ul>`;
}

function dataTable(table: Table, unit: string | undefined, caption: string): SafeHtml {
  return html`<table class="x-chart-data">
<caption>${caption}</caption>
<thead><tr><th scope="col">${table.axis}</th>${table.series.map((s) => html`<th scope="col">${s}</th>`)}</tr></thead>
<tbody>${table.values.map(
    (row, i) => html`<tr><th scope="row">${table.labels[i]!}</th>${row.map((v) => html`<td>${format(v, unit)}</td>`)}</tr>`,
  )}</tbody>
</table>`;
}

const KIND_LABEL = { bar: "Bar chart", line: "Line chart", pie: "Pie chart" } as const;

export default defineComponent({
  name: "chart",
  useWhen:
    "Plot numbers from a Markdown table as a bar, line or pie chart; use stats for a few headline numbers and compare for non-numeric criteria.",
  props: z.object({
    type: z.enum(["bar", "line", "pie"]).default("bar"),
    caption: z.string().min(1).optional(),
    unit: z.string().min(1).max(6).optional(),
  }),
  children: "raw",
  interactive: false,
  wide: true,
  example: `<x-chart type="line" caption="p95 checkout latency after the cache rollout" unit=" ms">
| Week   | Web | Mobile |
| ------ | --- | ------ |
| Nov 3  | 510 | 640    |
| Nov 10 | 495 | 610    |
| Nov 17 | 430 | 520    |
| Nov 24 | 410 | 470    |
</x-chart>`,
  markdown: ({ props, children }) => {
    const caption = [props.caption, props.unit && `(${props.unit.trim()})`].filter(Boolean).join(" ");
    return `${caption ? `**${caption}**\n\n` : ""}${children}`;
  },
  render: ({ props, children, ctx }) => {
    const table = parseTable(children);
    const unit = props.unit;
    const name = props.caption ?? `${KIND_LABEL[props.type]} of ${table.series.join(", ")} by ${table.axis || "category"}`;
    let svg: string;
    let key: SafeHtml | null = null;
    if (props.type === "pie") {
      svg = `<svg class="x-chart-svg x-chart-svg--pie" viewBox="0 0 ${PIE} ${PIE}" role="img" aria-label="${escapeHtml(name)}">${pieChart(table, unit)}</svg>`;
      const total = table.values.reduce((a, r) => a + r[0]!, 0);
      key = legend(
        table.labels,
        ctx,
        table.values.map((r) => `${format(r[0]!, unit)} · ${Math.round((r[0]! / total) * 100)}%`),
      );
    } else {
      const body = props.type === "bar" ? barChart(table, unit) : lineChart(table, unit);
      svg = `<svg class="x-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(name)}" font-size="${FONT}">${body}</svg>`;
      if (table.series.length > 1) key = legend(table.series, ctx);
    }
    return html`<figure class="x-chart x-chart--${props.type}">
${props.caption ? html`<figcaption class="x-chart-caption">${props.caption}</figcaption>` : null}
<div class="x-chart-body">${raw(svg)}${key}</div>
${dataTable(table, unit, name)}
</figure>`;
  },
});
