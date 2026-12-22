import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { diagramResult, LOOK_FONT, prepareDiagram } from "../../diagram/index.ts";
import { escapeHtml, html, raw } from "../../html.ts";
import { fence } from "../../doc/gfm.ts";

export default defineComponent({
  name: "diagram",
  useWhen:
    "Draw flows, sequences, states, entities or timelines from Mermaid source; use component-map for the parts of a system and their owners, chart for numbers.",
  props: z.object({
    caption: z.string().min(1).optional(),
  }),
  children: "raw",
  interactive: false,
  wide: true,
  example: `<x-diagram caption="Checkout: the payment call is the only synchronous hop">
sequenceDiagram
  participant B as Browser
  participant A as Orders API
  participant P as Payments
  B->>A: POST /orders
  A->>P: authorize(card, total)
  P-->>A: approved
  A-->>B: 201 Created
</x-diagram>`,
  prepare: async ({ source, settings }) => {
    await prepareDiagram(source, settings.diagrams);
  },
  markdown: ({ props, children }) => `${props.caption ? `**${props.caption}**\n\n` : ""}${fence(children, "mermaid")}`,
  render: ({ props, children, ctx }) => {
    const look = ctx.settings.diagrams;
    const result = diagramResult(children, look);
    if (result === undefined) {
      throw new Error("the diagram was not rendered yet; render the Doc through `adhd serve` or `adhd check`");
    }
    if ("error" in result) throw new Error(result.error);
    ctx.useFont(LOOK_FONT[look]);
    const svg = props.caption ? result.svg.replace(/^<svg\b/, `<svg aria-label="${escapeHtml(props.caption)}"`) : result.svg;
    return html`<figure class="x-diagram x-diagram--${look}">
<div class="x-diagram-canvas">${raw(svg)}</div>
${props.caption ? html`<figcaption class="x-diagram-caption">${props.caption}</figcaption>` : null}
</figure>`;
  },
});
