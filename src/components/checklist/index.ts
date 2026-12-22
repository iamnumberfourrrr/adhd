import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, raw } from "../../html.ts";

/** Task-list markers: `- [x]` done, `- [~]` doing, `- [!]` blocked, `- [ ]` todo. */
const MARKS = {
  x: { state: "done", label: "Done", glyph: "✓" },
  "~": { state: "doing", label: "In progress", glyph: "◐" },
  "!": { state: "blocked", label: "Blocked", glyph: "!" },
  " ": { state: "todo", label: "To do", glyph: "" },
} as const;

// markdown-it renders a list item as `<li>` then, for loose lists, `<p>`; the marker follows.
const ITEM = /<li>(\s*<p>)?\[([ xX~!])\][ \t]?/g;

export default defineComponent({
  name: "checklist",
  useWhen:
    "Track a flat list of tasks with done, doing, blocked or todo states; use steps for ordered phases that need owners and details.",
  props: z.object({ title: z.string().min(1).optional() }),
  children: "markdown",
  interactive: false,
  example: `<x-checklist title="Launch readiness">
- [x] Load test at 2× peak traffic
- [x] Runbook reviewed by on-call
- [~] Status page copy (Priya)
- [!] Legal sign-off on the new terms
- [ ] Announce in the changelog
</x-checklist>`,
  markdown: ({ props, children }) => {
    // GitHub's task lists know only [ ] and [x]; the other states become words.
    const list = children
      .replace(/^(\s*[-*+] )\[~\] /gm, "$1[ ] *In progress:* ")
      .replace(/^(\s*[-*+] )\[!\] /gm, "$1[ ] *Blocked:* ")
      .replace(/^(\s*[-*+] )\[X\] /gm, "$1[x] ");
    return props.title ? `**${props.title}**\n\n${list}` : list;
  },
  render: ({ props, children }) => {
    const counts = { done: 0, total: 0 };
    const list = children.value.replace(ITEM, (_, p: string | undefined, mark: string) => {
      const m = MARKS[mark.toLowerCase() as keyof typeof MARKS];
      counts.total++;
      if (m.state === "done") counts.done++;
      return `<li class="x-task x-task--${m.state}"><span class="x-task-box" aria-hidden="true">${m.glyph}</span><span class="x-task-state">${m.label}: </span>${p ?? ""}`;
    });
    if (counts.total === 0) {
      throw new Error("write the tasks as a Markdown list with a marker per item: - [x] done, - [~] doing, - [!] blocked, - [ ] todo");
    }
    return html`<div class="x-checklist">
<div class="x-checklist-head">${props.title ? html`<span class="x-checklist-title">${props.title}</span>` : null}<span class="x-checklist-count">${counts.done} of ${counts.total} done</span></div>
${raw(list)}
</div>`;
  },
});
