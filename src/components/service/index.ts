import { z } from "zod";
import map from "../component-map/index.ts";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { serviceId, usesProp } from "./uses.ts";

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
  render: ({ props, children }) => {
    const uses = props.uses ?? [];
    return html`<section class="x-service x-service--${props.kind}" id="${serviceId(props.name)}" data-name="${props.name}" data-uses="${JSON.stringify(uses)}">
<header class="x-service-head">
<span class="x-service-kind">${KINDS[props.kind]}</span>
<h4 class="x-service-name">${props.name}</h4>
</header>
${
  props.owner || props.tech
    ? html`<dl class="x-service-meta">${props.owner ? html`<div><dt>Owner</dt><dd>${props.owner}</dd></div>` : null}${props.tech ? html`<div><dt>Tech</dt><dd>${props.tech}</dd></div>` : null}</dl>`
    : null
}
${children.value.trim() === "" ? null : html`<div class="x-service-body">${children}</div>`}
${
  uses.length === 0
    ? null
    : html`<div class="x-service-uses"><span class="x-service-uses-label">Uses</span> ${uses.map(
        (u, i) => html`${i > 0 ? ", " : ""}<a href="#${serviceId(u.name)}">${u.name}</a>`,
      )}</div>`
}
</section>`;
  },
});
