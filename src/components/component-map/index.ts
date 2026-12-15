import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { serviceId, type Use } from "../service/uses.ts";

const SERVICE = /<section class="x-service[^"]*" id="[^"]*" data-name="([^"]*)" data-uses="([^"]*)">/g;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const unescape = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]!);

export default defineComponent({
  name: "component-map",
  useWhen:
    "Show the parts of a system (services, stores, queues, modules) with owner, tech, responsibilities and who uses whom; use diagram for flows over time.",
  props: z.object({
    caption: z.string().min(1).optional(),
  }),
  children: "markdown",
  interactive: false,
  wide: true,
  example: `<x-component-map caption="Checkout, as of December">
<x-service name="Web app" kind="frontend" owner="Storefront team" tech="Next.js" uses="Orders API (place and track orders)">
Cart, checkout form and order status pages.
</x-service>
<x-service name="Orders API" owner="Checkout team" tech="Bun, Postgres" uses="Payments (authorize card), Order events (publish)">
- Owns the order lifecycle
- Prices carts and applies discounts
</x-service>
<x-service name="Payments" kind="external" owner="Stripe" tech="REST">
Card authorization and refunds.
</x-service>
<x-service name="Order events" kind="queue" owner="Platform team" tech="Kafka">
Fans order changes out to fulfilment and email.
</x-service>
</x-component-map>`,
  render: ({ props, children }) => {
    const services: { name: string; uses: Use[] }[] = [];
    for (const m of children.value.matchAll(SERVICE)) {
      services.push({ name: unescape(m[1]!), uses: JSON.parse(unescape(m[2]!)) as Use[] });
    }
    if (services.length === 0 && !children.value.includes("adhd-error")) {
      throw new Error('put one <x-service name="…"> per part inside <x-component-map>');
    }
    const names = new Set<string>();
    for (const s of services) {
      if (names.has(s.name)) throw new Error(`two services are named "${s.name}"; names must be unique`);
      names.add(s.name);
    }
    const links = services.flatMap((s) => s.uses.map((u) => ({ from: s.name, ...u })));
    for (const l of links) {
      if (l.name === l.from) throw new Error(`"${l.from}" lists itself in uses=`);
      if (!names.has(l.name)) {
        throw new Error(
          `"${l.from}" uses "${l.name}", which is not a service in this map; use one of ${[...names].map((n) => `"${n}"`).join(", ")}`,
        );
      }
    }
    return html`<figure class="x-component-map">
${props.caption ? html`<figcaption class="x-component-map-caption">${props.caption}</figcaption>` : null}
<div class="x-component-map-grid">
${children}
</div>
${
  links.length === 0
    ? null
    : html`<div class="x-component-map-links">
<div class="x-component-map-links-title">Connections</div>
<ul>
${links.map(
  (l) =>
    html`<li><a href="#${serviceId(l.from)}">${l.from}</a> <span class="x-component-map-arrow" aria-label="uses">→</span> <a href="#${serviceId(l.name)}">${l.name}</a>${l.label ? html`<span class="x-component-map-label">${l.label}</span>` : null}</li>\n`,
)}</ul>
</div>`
}
</figure>`;
  },
});
