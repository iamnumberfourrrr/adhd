import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { prefixLines } from "../../doc/gfm.ts";

export default defineComponent({
  name: "tldr",
  useWhen: "Open a Doc with the two or three sentences a busy reader needs; the index uses it as the summary.",
  props: z.object({}),
  children: "markdown",
  interactive: false,
  example: `<x-tldr>
We move sessions from cookies to signed tokens. Nothing changes for users; the API needs one new header.
</x-tldr>`,
  markdown: ({ children }) => prefixLines(`**TL;DR:** ${children}`, "> "),
  render: ({ children }) => html`<section class="x-tldr" aria-label="Summary">
<div class="x-tldr-label">TL;DR</div>
<div class="x-tldr-body">${children}</div>
</section>`,
});
