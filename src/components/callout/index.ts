import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

const TITLES = { note: "Note", tip: "Tip", warning: "Warning", danger: "Danger" } as const;

export default defineComponent({
  name: "callout",
  useWhen: "Draw attention to a caveat, tip or risk the reader must not miss.",
  props: z.object({
    kind: z.enum(["note", "tip", "warning", "danger"]).default("note"),
    title: z.string().optional(),
  }),
  children: "markdown",
  interactive: false,
  example: `<x-callout kind="warning" title="Logs everyone out">
Rotating the signing key invalidates every session. Schedule it **outside** business hours.
</x-callout>`,
  render: ({ props, children }) => html`<aside class="x-callout x-callout--${props.kind}" role="note">
<div class="x-callout-title">${props.title ?? TITLES[props.kind]}</div>
<div class="x-callout-body">${children}</div>
</aside>`,
});
