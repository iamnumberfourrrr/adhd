import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

export default defineComponent({
  name: "steps",
  useWhen:
    "Lay out ordered steps: the phases of a plan or rollout with a status and owner, or, without statuses, the stages of a process being explained; use timeline when dates matter more than order, checklist for a flat to-do list.",
  props: z.object({}),
  children: "markdown",
  interactive: false,
  example: `<x-steps>
<x-step title="Dual-write sessions" status="done" owner="Mia">
Every login writes both the cookie and the token.
</x-step>
<x-step title="Switch reads to tokens" status="doing" owner="Ravi">
Behind the \`token-reads\` flag, 10% of traffic so far.
</x-step>
<x-step title="Drop the cookie store" status="blocked">
Waits on the mobile app release that stops sending cookies.
</x-step>
</x-steps>`,
  markdown: ({ ctx }) => ctx.items.map((i) => i.markdown).join("\n\n"),
  render: ({ children }) => {
    if (!children.value.includes('class="x-step ') && !children.value.includes("adhd-error")) {
      throw new Error('put one <x-step title="…"> per phase inside <x-steps>');
    }
    return html`<ol class="x-steps">
${children}
</ol>`;
  },
});
