import { z } from "zod";
import map from "../component-map/index.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { serviceId, usesProp } from "./uses.ts";
import { joinParts, listItem } from "../../doc/gfm.ts";

export const KINDS = {
  service: "Service",
  frontend: "Frontend",
  worker: "Worker",
  database: "Database",
  queue: "Queue",
  cache: "Cache",
  storage: "Storage",
  library: "Library",
  module: "Module",
  external: "External",
} as const;

export default defineComponent({
  name: "service",
  useWhen:
    'One box inside <x-component-map>: a name, kind, owner, tech, what it is responsible for, and uses="Other (why), …" for its dependencies.',
  props: z.object({
    name: z.string().min(1),
    kind: z.enum(Object.keys(KINDS) as [keyof typeof KINDS, ...(keyof typeof KINDS)[]]).default("service"),
    owner: z.string().min(1).optional(),
    tech: z.string().min(1).optional(),
    uses: usesProp.optional(),
  }),
  children: "markdown",
  interactive: false,
  example: map.example,
  markdown: ({ props, children }) => {
    const uses = (props.uses ?? []).map((u) => (u.label ? `${u.name} (${u.label})` : u.name)).join(", ");
    const meta = joinParts([props.kind !== "service" && props.kind, props.tech, props.owner && `owner: ${props.owner}`], ", ");
    const body = joinParts([children, uses && `Uses: ${uses}`], "\n\n");
    return listItem("-", `**${props.name}**${meta ? ` (${meta})` : ""}`, body);
  },
  render: ({ props, children }) => {
    const uses = props.uses ?? [];
    // The kind is shown only when it says something: "service" is the default most cards share.
    return html`<article class="x-service x-service--${props.kind}" id="${serviceId(props.name)}" data-name="${props.name}" data-uses="${JSON.stringify(uses)}">
<header class="x-service-head"><span class="x-service-name">${props.name}</span>${props.kind === "service" ? null : html` <span class="x-service-kind">${KINDS[props.kind]}</span>`}</header>
${
  props.owner || props.tech
    ? html`<dl class="x-service-meta">${props.owner ? html`<dt>Owner</dt><dd>${props.owner}</dd>` : null}${props.tech ? html`<dt>Tech</dt><dd>${props.tech}</dd>` : null}</dl>`
    : null
}
${children.value.trim() === "" ? null : html`<div class="x-service-body">${children}</div>`}
${
  uses.length === 0
    ? null
    : html`<div class="x-service-uses"><span class="x-service-uses-label">Uses</span><ul>${uses.map(
        (u) => html`<li><a href="#${serviceId(u.name)}">${u.name}</a>${u.label ? html` <span class="x-service-use-why">${u.label}</span>` : null}</li>`,
      )}</ul></div>`
}
</article>`;
  },
});
