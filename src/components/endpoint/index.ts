import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

export default defineComponent({
  name: "endpoint",
  useWhen:
    "Document one HTTP API endpoint: method, path, summary, then its parameters and responses as Markdown tables (and schema for bodies).",
  props: z.object({
    method: z
      .string()
      .transform((m) => m.toUpperCase())
      .pipe(z.enum(METHODS)),
    path: z.string().min(1),
    summary: z.string().optional(),
  }),
  children: "markdown",
  interactive: false,
  wide: true,
  example: `<x-endpoint method="POST" path="/v1/users/{id}/sessions/rotate" summary="Rotate a user's session key">

Invalidates every session of the user and issues a fresh token. Requires the \`sessions:admin\` scope.

**Parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| \`id\` | path | string | yes | The user's id. |
| \`reason\` | body | string | no | Shown in the audit log. |

**Responses**

| Status | Meaning |
| --- | --- |
| \`200\` | Rotated; the body holds the new \`token\`. |
| \`403\` | The caller lacks \`sessions:admin\`. |
| \`404\` | No such user. |

</x-endpoint>`,
  markdown: ({ props, children }) =>
    `**\`${props.method} ${props.path}\`**${props.summary ? ` · ${props.summary}` : ""}${children ? `\n\n${children}` : ""}`,
  render: ({ props, children }) => {
    const path = props.path.split(/(\{[^}]+\}|:[A-Za-z_][A-Za-z0-9_]*)/).map((part, i) =>
      i % 2 === 1 ? html`<span class="x-endpoint-param">${part}</span>` : part,
    );
    const body = children.value.trim();
    return html`<section class="x-endpoint" aria-label="${props.method} ${props.path}">
<div class="x-endpoint-head"><span class="x-endpoint-method x-endpoint-method--${props.method.toLowerCase()}">${props.method}</span><code class="x-endpoint-path">${path}</code>${
      props.summary ? html`<span class="x-endpoint-summary">${props.summary}</span>` : null
    }</div>
${body === "" ? null : html`<div class="x-endpoint-body">${children}</div>`}
</section>`;
  },
});
