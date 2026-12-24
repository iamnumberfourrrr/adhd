import { z } from "zod";
import { defineComponent, type RenderSettings } from "../../component.ts";
import { escapeHtml, html, raw } from "../../html.ts";
import { fence } from "../../doc/gfm.ts";

export type Look = RenderSettings["diagrams"];

/** What draws the Mermaid source: adhd's own engine, or a host's when the Component is embedded (see `src/embed/`). */
export interface DiagramEngine {
  /** Async work before `render`; never rejects. */
  prepare?(source: string, look: Look): Promise<unknown>;
  /** The drawing for `source`; `undefined` while it is not prepared. */
  result(source: string, look: Look): { svg: string } | { error: string } | undefined;
  /** The bundled font family a look's labels need. */
  font?: Record<Look, string>;
}

export const diagramComponent = (engine: DiagramEngine) => defineComponent({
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
    await engine.prepare?.(source, settings.diagrams);
  },
  markdown: ({ props, children }) => `${props.caption ? `**${props.caption}**\n\n` : ""}${fence(children, "mermaid")}`,
  render: ({ props, children, ctx }) => {
    const look = ctx.settings.diagrams;
    const result = engine.result(children, look);
    if (result === undefined) {
      throw new Error("the diagram was not rendered yet; render the Doc through `adhd serve` or `adhd check`");
    }
    if ("error" in result) throw new Error(result.error);
    if (engine.font) ctx.useFont(engine.font[look]);
    const svg = props.caption ? result.svg.replace(/^<svg\b/, `<svg aria-label="${escapeHtml(props.caption)}"`) : result.svg;
    return html`<figure class="x-diagram x-diagram--${look}">
<div class="x-diagram-canvas">${raw(svg)}</div>
${props.caption ? html`<figcaption class="x-diagram-caption">${props.caption}</figcaption>` : null}
</figure>`;
  },
});
