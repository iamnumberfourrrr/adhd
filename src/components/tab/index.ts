import { z } from "zod";
import tabs from "../tabs/index.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

export default defineComponent({
  name: "tab",
  useWhen: "One alternative inside <x-tabs>; its label names the tab.",
  props: z.object({ label: z.string().min(1) }),
  children: "markdown",
  interactive: false,
  example: tabs.example,
  markdown: ({ props, children }) => `**${props.label}**\n\n${children}`,
  render: ({ props, children }) => html`<section class="x-tab" data-label="${props.label}">
<div class="x-tab-label">${props.label}</div>
${children}
</section>`,
});
