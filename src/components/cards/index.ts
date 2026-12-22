import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

export default defineComponent({
  name: "cards",
  useWhen:
    "Lay out a handful of parallel items (related Docs, services, options at a glance) as a grid of short cards, each optionally linked.",
  props: z.object({}),
  children: "markdown",
  interactive: false,
  wide: true,
  example: `<x-cards>
<x-card title="Auth service" href="https://github.com/acme/auth" tag="Go">
Issues and verifies session tokens. Owned by Identity.
</x-card>
<x-card title="Billing" tag="deprecated">
Moves into the payments monolith in Q3.
</x-card>
<x-card title="Search" href="https://github.com/acme/search" />
</x-cards>`,
  markdown: ({ ctx }) => ctx.items.map((i) => i.markdown).join("\n\n"),
  render: ({ children }) => {
    if (!children.value.includes('class="x-card') && !children.value.includes("adhd-error")) {
      throw new Error('put one <x-card title="…"> per item inside <x-cards>');
    }
    return html`<div class="x-cards">
${children}
</div>`;
  },
});
