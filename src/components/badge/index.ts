import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, raw } from "../../html.ts";

export default defineComponent({
  name: "badge",
  useWhen: "Label a short inline fact, like a version, state or owner, inside a sentence, table cell or heading.",
  props: z.object({
    tone: z.enum(["neutral", "info", "success", "warning", "danger"]).default("neutral"),
  }),
  children: "markdown",
  interactive: false,
  example: `The migration is <x-badge tone="success">done</x-badge> on staging and <x-badge tone="warning">pending</x-badge> in prod.`,
  markdown: ({ children }) => `**${children.replace(/\n+/g, " ")}**`,
  render: ({ props, children, ctx }) => {
    // On its own line the children arrive as a paragraph; a badge only ever holds phrasing content.
    const label = raw(children.value.trim().replace(/^<p>([\s\S]*)<\/p>$/, "$1"));
    const badge = html`<span class="x-badge x-badge--${props.tone}">${label}</span>`;
    return ctx.inline ? badge : html`<p>${badge}</p>`;
  },
});
