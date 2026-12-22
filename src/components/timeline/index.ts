import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

export default defineComponent({
  name: "timeline",
  useWhen:
    "Show dated milestones (a roadmap, release history, incident timeline); use steps when order and ownership matter more than dates.",
  props: z.object({}),
  children: "markdown",
  interactive: false,
  example: `<x-timeline>
<x-milestone date="2026-01-12" title="Beta to design partners" status="done">
Five teams onboarded; feedback in the beta notes.
</x-milestone>
<x-milestone date="2026-03-02" title="Public launch" status="doing">
Docs, pricing page and status page go live together.
</x-milestone>
<x-milestone date="Q3 2026" title="Self-hosted edition" />
</x-timeline>`,
  markdown: ({ ctx }) => ctx.items.map((i) => i.markdown).join("\n\n"),
  render: ({ children }) => {
    if (!children.value.includes('class="x-milestone') && !children.value.includes("adhd-error")) {
      throw new Error('put one <x-milestone date="…" title="…"> per milestone inside <x-timeline>');
    }
    return html`<ol class="x-timeline">
${children}
</ol>`;
  },
});
