import { z } from "zod";
import stats from "../stats/index.ts";
import { defineComponent } from "../../component.ts";
import { html, raw } from "../../html.ts";
import { joinParts } from "../../doc/gfm.ts";

const NUMBER = /^[-+−]?\d+(?:\.\d+)?$/;
const SPARK_W = 100;
const SPARK_H = 28;

/** Direction of a delta from its sign: `+12%` up, `-3`/`−3` down, `0`/no sign flat. */
function direction(delta: string): "up" | "down" | "flat" {
  const t = delta.trim();
  if (/^[-−]/.test(t)) return "down";
  if (t.startsWith("+") && /[1-9]/.test(t)) return "up";
  return "flat";
}

const ARROWS = { up: "▲", down: "▼", flat: "■" } as const;

function sparkline(values: number[]): string {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const step = SPARK_W / (values.length - 1);
  const pad = 2;
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(pad + (SPARK_H - 2 * pad) * (1 - (v - min) / span)).toFixed(1)}`)
    .join(" ");
  const [lx, ly] = points.split(" ").pop()!.split(",");
  return `<svg class="x-stat-spark" viewBox="0 0 ${SPARK_W} ${SPARK_H}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><polyline points="${points}" fill="none" stroke="var(--chart-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/><circle cx="${lx}" cy="${ly}" r="2.5" fill="var(--chart-1)"/></svg>`;
}

export default defineComponent({
  name: "stat",
  useWhen:
    'One metric tile inside <x-stats>: label, value, optional delta ("+12%", "-80 ms"), better="down" when lower is good, and a trend series for a sparkline.',
  props: z.object({
    label: z.string().min(1),
    value: z.string().min(1),
    delta: z.string().min(1).optional(),
    better: z.enum(["up", "down"]).default("up"),
    trend: z
      .string()
      .transform((s, ctx) => {
        const parts = s.split(",").map((p) => p.trim());
        const bad = parts.find((p) => !NUMBER.test(p));
        if (bad !== undefined || parts.length < 2) {
          ctx.addIssue({ code: "custom", message: 'use two or more comma-separated numbers, like "12, 14, 13, 18"' });
          return z.NEVER;
        }
        return parts.map((p) => Number(p.replace("−", "-")));
      })
      .optional(),
  }),
  children: "markdown",
  interactive: false,
  example: stats.example,
  markdown: ({ props, children }) => joinParts([`**${props.label}:** ${props.value}`, props.delta && `(${props.delta})`, children], " "),
  render: ({ props, children }) => {
    const dir = props.delta === undefined ? undefined : direction(props.delta);
    const tone = dir === undefined || dir === "flat" ? "neutral" : dir === props.better ? "good" : "bad";
    const note = children.value.trim() === "" ? null : html`<div class="x-stat-note">${children}</div>`;
    const trend = props.trend;
    return html`<div class="x-stat x-stat--${tone}">
<dt class="x-stat-label">${props.label}</dt>
<dd class="x-stat-value">${props.value}</dd>
${
  props.delta === undefined
    ? null
    : html`<dd class="x-stat-delta x-stat-delta--${tone}"><span aria-hidden="true">${ARROWS[dir!]}</span> ${props.delta}<span class="x-stat-sr"> (${tone === "good" ? "better" : tone === "bad" ? "worse" : "no change"})</span></dd>`
}
${
  trend === undefined
    ? null
    : html`<dd class="x-stat-trend">${raw(sparkline(trend))}<span class="x-stat-sr">Trend: ${trend.join(", ")}</span></dd>`
}
${note === null ? null : html`<dd class="x-stat-note-wrap">${note}</dd>`}
</div>`;
  },
});
