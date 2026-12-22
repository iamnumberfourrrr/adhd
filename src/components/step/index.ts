import { z } from "zod";
import steps from "../steps/index.ts";
import { STATUS, STATUS_LABELS } from "../steps/status.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { joinParts, listItem } from "../../doc/gfm.ts";

export default defineComponent({
  name: "step",
  useWhen: "One phase inside <x-steps>: a title, a status (todo, doing, done, blocked, skipped), an optional owner and details.",
  props: z.object({
    title: z.string().min(1),
    status: STATUS.default("todo"),
    owner: z.string().min(1).optional(),
  }),
  children: "markdown",
  interactive: false,
  example: steps.example,
  markdown: ({ props, children }) =>
    listItem("-", `[${props.status === "done" ? "x" : " "}] ${joinParts([`**${props.title}**`, STATUS_LABELS[props.status], props.owner])}`, children),
  render: ({ props, children }) => {
    const body = children.value.trim() === "" ? null : html`<div class="x-step-body">${children}</div>`;
    return html`<li class="x-step x-step--${props.status}">
<div class="x-step-head"><span class="x-step-title">${props.title}</span><span class="x-step-status x-step-status--${props.status}">${STATUS_LABELS[props.status]}</span>${props.owner ? html`<span class="x-step-owner">${props.owner}</span>` : null}</div>
${body}
</li>`;
  },
});
