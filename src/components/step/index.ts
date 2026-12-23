import { z } from "zod";
import steps from "../steps/index.ts";
import { STATUS, STATUS_LABELS } from "../steps/status.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { joinParts, listItem } from "../../doc/gfm.ts";

export default defineComponent({
  name: "step",
  useWhen:
    "One phase inside <x-steps>: a title, an optional status (todo, doing, done, blocked, skipped) for tracked work, an optional owner and details. Leave status out when the steps explain how something works rather than track progress.",
  props: z.object({
    title: z.string().min(1),
    status: STATUS.optional(),
    owner: z.string().min(1).optional(),
  }),
  children: "markdown",
  interactive: false,
  example: steps.example,
  markdown: ({ props, children }) =>
    props.status
      ? listItem("-", `[${props.status === "done" ? "x" : " "}] ${joinParts([`**${props.title}**`, STATUS_LABELS[props.status], props.owner])}`, children)
      : listItem("1.", joinParts([`**${props.title}**`, props.owner]), children),
  render: ({ props, children }) => {
    const body = children.value.trim() === "" ? null : html`<div class="x-step-body">${children}</div>`;
    const status = props.status
      ? html`<span class="x-step-status x-step-status--${props.status}">${STATUS_LABELS[props.status]}</span>`
      : null;
    return html`<li class="x-step x-step--${props.status ?? "plain"}">
<div class="x-step-head"><span class="x-step-title">${props.title}</span>${status}${props.owner ? html`<span class="x-step-owner">${props.owner}</span>` : null}</div>
${body}
</li>`;
  },
});
