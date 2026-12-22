import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, raw } from "../../html.ts";
import { alert, joinParts } from "../../doc/gfm.ts";

const STATUS_LABELS = { proposed: "Proposed", accepted: "Accepted", superseded: "Superseded" } as const;
/** The body's `Consequences:` line (rendered as its own paragraph) splits rationale from consequences. */
const CONSEQUENCES = /<p>\s*Consequences:?\s*<\/p>/i;

export default defineComponent({
  name: "decision",
  useWhen:
    "Record the option that was chosen, why, and what follows from it; use callout for a caveat and compare for the side-by-side evaluation that led here.",
  props: z.object({
    chosen: z.string().min(1),
    status: z.enum(["proposed", "accepted", "superseded"]).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "use an ISO date like 2026-12-01")
      .optional(),
  }),
  children: "markdown",
  interactive: false,
  example: `<x-decision chosen="Postgres" status="accepted" date="2026-12-01">
One database covers both the relational orders data and the few document-shaped fields, and the team already runs it in production.

Consequences:
- The Mongo cluster is retired once the backfill finishes.
- Reporting moves to SQL views owned by the data team.
</x-decision>`,
  markdown: ({ props, children }) =>
    alert("IMPORTANT", `${joinParts([`**Decision: ${props.chosen}**`, props.status, props.date])}\n\n${children}`),
  render: ({ props, children }) => {
    const [rationale = "", consequences, extra] = children.value.split(CONSEQUENCES);
    if (extra !== undefined) throw new Error('use one "Consequences:" line; it separates the rationale from the consequences');
    if (rationale.trim() === "") throw new Error("write the rationale (why this option) before the Consequences: line");
    if (consequences !== undefined && consequences.trim() === "") {
      throw new Error('list the consequences after the "Consequences:" line, or remove it');
    }
    return html`<section class="x-decision${props.status === undefined ? "" : ` x-decision--${props.status}`}" aria-label="Decision">
<div class="x-decision-head">
<span class="x-decision-label">Decision</span>
${props.status === undefined ? "" : html`<span class="x-decision-status x-decision-status--${props.status}">${STATUS_LABELS[props.status]}</span>`}
${props.date === undefined ? "" : html`<time class="x-decision-date" datetime="${props.date}">${props.date}</time>`}
</div>
<div class="x-decision-chosen">${props.chosen}</div>
<div class="x-decision-body">${raw(rationale)}</div>
${
  consequences === undefined
    ? ""
    : html`<div class="x-decision-consequences">
<div class="x-decision-sublabel">Consequences</div>
${raw(consequences)}
</div>`
}
</section>`;
  },
});
