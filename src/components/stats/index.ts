import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { table } from "../../doc/gfm.ts";

export default defineComponent({
  name: "stats",
  useWhen:
    "Show a row of headline metrics (value, change, trend) at the top of a report; use chart when the reader needs the whole series.",
  props: z.object({
    caption: z.string().min(1).optional(),
  }),
  children: "markdown",
  interactive: false,
  wide: true,
  example: `<x-stats caption="Checkout, November vs October">
<x-stat label="Conversion" value="3.8%" delta="+0.4 pp" trend="3.1, 3.3, 3.2, 3.4, 3.6, 3.8" />
<x-stat label="p95 latency" value="420 ms" delta="-80 ms" better="down" trend="510, 495, 500, 470, 450, 420" />
<x-stat label="Failed payments" value="1.2%" delta="+0.3 pp" better="down">
Card network outage on Nov 14.
</x-stat>
<x-stat label="Orders" value="18,240" delta="0%" />
</x-stats>`,
  markdown: ({ props, ctx }) => {
    const stats = ctx.items.filter((i) => i.name === "stat");
    const notes = stats.some((s) => s.children.trim() !== "");
    const deltas = stats.some((s) => s.props.delta);
    const header = ["Measure", "Value", ...(deltas ? ["Change"] : []), ...(notes ? ["Note"] : [])];
    const rows = stats.map((s) => [
      String(s.props.label ?? ""),
      `**${s.props.value ?? ""}**`,
      ...(deltas ? [String(s.props.delta ?? "")] : []),
      ...(notes ? [s.children] : []),
    ]);
    return `${props.caption ? `**${props.caption}**\n\n` : ""}${table(header, rows)}`;
  },
  render: ({ props, children }) => {
    if (!children.value.includes('class="x-stat ') && !children.value.includes("adhd-error")) {
      throw new Error('put one <x-stat label="…" value="…"> per metric inside <x-stats>');
    }
    return html`<figure class="x-stats">
${props.caption ? html`<figcaption class="x-stats-caption">${props.caption}</figcaption>` : null}
<dl class="x-stats-grid">
${children}
</dl>
</figure>`;
  },
});
