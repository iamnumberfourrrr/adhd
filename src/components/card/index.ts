import { z } from "zod";
import cards from "../cards/index.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { joinParts, listItem } from "../../doc/gfm.ts";

export default defineComponent({
  name: "card",
  useWhen: "One item inside <x-cards>: a title, an optional link and tag, and a short Markdown body.",
  props: z.object({
    title: z.string().min(1),
    /** Makes the whole card a link. */
    href: z.string().min(1).optional(),
    /** A short label shown on the card, like a language, owner or state. */
    tag: z.string().min(1).optional(),
  }),
  children: "markdown",
  interactive: false,
  example: cards.example,
  markdown: ({ props, children }) =>
    listItem("-", joinParts([props.href ? `**[${props.title}](${props.href})**` : `**${props.title}**`, props.tag && `\`${props.tag}\``]), children),
  render: ({ props, children }) => {
    const title = props.href ? html`<a class="x-card-link" href="${props.href}">${props.title}</a>` : props.title;
    const body = children.value.trim() === "" ? null : html`<div class="x-card-body">${children}</div>`;
    return html`<article class="x-card${props.href ? " x-card--linked" : ""}">
<div class="x-card-head"><span class="x-card-title">${title}</span>${props.tag ? html`<span class="x-card-tag">${props.tag}</span>` : null}</div>
${body}
</article>`;
  },
});
