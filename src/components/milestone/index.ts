import { z } from "zod";
import timeline from "../timeline/index.ts";
import { STATUS, STATUS_LABELS } from "../steps/status.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { joinParts, listItem } from "../../doc/gfm.ts";

/** ISO dates (2026, 2026-03, 2026-03-02) get a machine-readable `datetime`. */
const ISO_DATE = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/;

export default defineComponent({
  name: "milestone",
  useWhen: "One dated entry inside <x-timeline>: a date (any text, ISO preferred), a title, an optional status and details.",
  props: z.object({
    date: z.string().min(1),
    title: z.string().min(1),
    status: STATUS.optional(),
  }),
  children: "markdown",
  interactive: false,
  example: timeline.example,
  markdown: ({ props, children }) =>
    listItem("-", joinParts([`**${props.date}**`, props.title, props.status && STATUS_LABELS[props.status]], " · "), children),
  render: ({ props, children }) => {
    const body = children.value.trim() === "" ? null : html`<div class="x-milestone-body">${children}</div>`;
    const status = props.status
      ? html`<span class="x-milestone-status x-milestone-status--${props.status}">${STATUS_LABELS[props.status]}</span>`
      : null;
    return html`<li class="x-milestone${props.status ? ` x-milestone--${props.status}` : ""}">
<time class="x-milestone-date"${ISO_DATE.test(props.date) ? html` datetime="${props.date}"` : null}>${props.date}</time>
<div class="x-milestone-head"><span class="x-milestone-title">${props.title}</span>${status}</div>
${body}
</li>`;
  },
});
