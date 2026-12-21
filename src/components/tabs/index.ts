import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

export default defineComponent({
  name: "tabs",
  useWhen:
    "Show interchangeable alternatives (package managers, languages, platforms) where the reader needs only one; use compare to weigh options against each other.",
  props: z.object({}),
  children: "markdown",
  interactive: true,
  example: `<x-tabs>
<x-tab label="Bun">

\`\`\`sh
bun add zod
\`\`\`

</x-tab>
<x-tab label="npm">

\`\`\`sh
npm install zod
\`\`\`

</x-tab>
</x-tabs>`,
  markdown: ({ ctx }) => ctx.items.map((i) => i.markdown).join("\n\n"),
  render: ({ children }) => {
    if (!children.value.includes('class="x-tab"') && !children.value.includes("adhd-error")) {
      throw new Error("put one <x-tab label=\"…\"> per alternative inside <x-tabs>");
    }
    // client.js adds the tab list; without JS every panel shows, stacked under its label.
    return html`<div class="x-tabs">
${children}
</div>`;
  },
});
