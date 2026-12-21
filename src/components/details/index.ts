import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

export default defineComponent({
  name: "details",
  useWhen: "Tuck away material most readers can skip (full logs, edge cases, background) behind a one-line summary.",
  props: z.object({
    summary: z.string().min(1),
    /** Bare `open` (or `open="true"`) starts it expanded. */
    open: z
      .union([z.literal(true), z.enum(["true", "false"])])
      .optional()
      .transform((v) => v === true || v === "true"),
  }),
  children: "markdown",
  interactive: false,
  example: `<x-details summary="Why not keep the cron job?">
It runs once an hour, so a failed sync can leave data stale for up to **59 minutes**. The queue retries within seconds.
</x-details>`,
  markdown: ({ props, children }) =>
    `<details${props.open ? " open" : ""}>\n<summary>${props.summary}</summary>\n\n${children}\n\n</details>`,
  render: ({ props, children }) => html`<details class="x-details"${props.open ? html` open` : null}>
<summary class="x-details-summary">${props.summary}</summary>
<div class="x-details-body">
${children}
</div>
</details>`,
});
