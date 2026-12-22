import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

const ITEM = /^([+-])\s+(.*)$/;

export default defineComponent({
  name: "proscons",
  useWhen:
    "List the pros and cons of one option side by side; use compare instead to weigh several options against the same criteria.",
  props: z.object({
    option: z.string().min(1),
  }),
  children: "raw",
  interactive: false,
  example: `<x-proscons option="Postgres">
+ The team already runs it, with backups and on-call in place
+ Plain SQL covers the reporting the finance team asks for
- Schema changes need a migration and a review
- Sharding past one node is manual work
</x-proscons>`,
  markdown: ({ props, children }) => {
    const pros: string[] = [];
    const cons: string[] = [];
    let last: string[] | undefined;
    for (const line of children.split("\n")) {
      const item = /^([+-])\s+(.*)$/.exec(line.trim());
      if (item) (last = item[1] === "+" ? pros : cons).push(item[2]!);
      else if (last && line.trim() !== "") last[last.length - 1] += ` ${line.trim()}`;
    }
    const side = (title: string, items: string[]) => `${title}\n\n${items.length ? items.map((i) => `- ${i}`).join("\n") : "- None"}`;
    return `**${props.option}**\n\n${side("Pros:", pros)}\n\n${side("Cons:", cons)}`;
  },
  render: ({ props, children, ctx }) => {
    const pros: string[] = [];
    const cons: string[] = [];
    let last: string[] | undefined;
    for (const line of children.split("\n")) {
      if (line.trim() === "") continue;
      const item = ITEM.exec(line.trim());
      if (item) {
        last = item[1] === "+" ? pros : cons;
        last.push(item[2]!);
      } else if (last && /^\s/.test(line)) {
        // An indented line continues the item above it.
        last[last.length - 1] += ` ${line.trim()}`;
      } else {
        throw new Error(`every line must start with "+ " (a pro) or "- " (a con): "${line.trim()}"`);
      }
    }
    if (pros.length + cons.length === 0) throw new Error('add at least one "+ pro" or "- con" line');
    const side = (kind: "pros" | "cons", title: string, items: string[]) => html`<div class="x-proscons-side x-proscons-${kind}">
<div class="x-proscons-label"><span aria-hidden="true">${kind === "pros" ? "+" : "−"}</span> ${title}</div>
${
  items.length === 0
    ? html`<p class="x-proscons-none">None</p>`
    : html`<ul>${items.map((i) => html`<li>${ctx.renderMarkdown(i, { inline: true })}</li>`)}</ul>`
}
</div>`;
    return html`<section class="x-proscons" aria-label="Pros and cons of ${props.option}">
<div class="x-proscons-option">${props.option}</div>
<div class="x-proscons-grid">
${side("pros", "Pros", pros)}
${side("cons", "Cons", cons)}
</div>
</section>`;
  },
});
