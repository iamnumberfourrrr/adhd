import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, raw } from "../../html.ts";
import type { Use } from "../service/uses.ts";
import { serviceId } from "../service/uses.ts";
import { fence } from "../../doc/gfm.ts";

const SERVICE = /<article class="x-service[^"]*" id="[^"]*" data-name="([^"]*)" data-uses="([^"]*)"/g;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const unescape = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]!);

/**
 * Each service's layer: 0 for services nothing uses (the callers), otherwise one below its deepest user, so every
 * `uses` link points down the page. A cycle is cut where it is first met, so it cannot loop.
 */
function layers(services: { name: string; uses: Use[] }[]): number[] {
  const users = new Map<string, string[]>(services.map((s) => [s.name, []]));
  for (const s of services) for (const u of s.uses) users.get(u.name)!.push(s.name);
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const of = (name: string): number => {
    const known = depth.get(name);
    if (known !== undefined) return known;
    if (visiting.has(name)) return -1;
    visiting.add(name);
    const d = Math.max(0, ...users.get(name)!.map((u) => of(u) + 1));
    visiting.delete(name);
    depth.set(name, d);
    return d;
  };
  return services.map((s) => of(s.name));
}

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
  markdown: ({ props, ctx }) => {
    const services = ctx.items.filter((i) => i.name === "service");
    const id = (name: string) => serviceId(name).replace(/^x-service-/, "s_").replace(/-/g, "_");
    const label = (s: string) => s.replace(/"/g, "#quot;");
    const lines = ["flowchart LR"];
    for (const s of services) lines.push(`  ${id(String(s.props.name))}["${label(String(s.props.name))}"]`);
    for (const s of services) {
      for (const u of (Array.isArray(s.props.uses) ? s.props.uses : []) as { name: string; label?: string }[]) {
        lines.push(`  ${id(String(s.props.name))} -->${u.label ? `|"${label(u.label)}"|` : ""} ${id(u.name)}`);
      }
    }
    const diagram = services.length > 0 ? `${fence(lines.join("\n"), "mermaid")}\n\n` : "";
    return `${props.caption ? `**${props.caption}**\n\n` : ""}${diagram}${services.map((s) => s.markdown).join("\n\n")}`;
  },
  render: ({ props, children }) => {
    const source = children.value;
    const services: { name: string; uses: Use[]; start: number }[] = [];
    for (const m of source.matchAll(SERVICE)) {
      services.push({ name: unescape(m[1]!), uses: JSON.parse(unescape(m[2]!)) as Use[], start: m.index });
    }
    if (services.length === 0 && !source.includes("adhd-error")) {
      throw new Error('put one <x-service name="…"> per part inside <x-component-map>');
    }
    const names = new Set<string>();
    for (const s of services) {
      if (names.has(s.name)) throw new Error(`two services are named "${s.name}"; names must be unique`);
      names.add(s.name);
    }
    for (const s of services) {
      for (const u of s.uses) {
        if (u.name === s.name) throw new Error(`"${s.name}" lists itself in uses=`);
        if (!names.has(u.name)) {
          throw new Error(
            `"${s.name}" uses "${u.name}", which is not a service in this map; use one of ${[...names].map((n) => `"${n}"`).join(", ")}`,
          );
        }
      }
    }
    // Regroup the rendered services by layer; anything before the first one (or a failed service) leads the map.
    const lead = source.slice(0, services[0]?.start ?? source.length);
    const rows: string[][] = [];
    layers(services).forEach((layer, i) => {
      (rows[layer] ??= []).push(source.slice(services[i]!.start, services[i + 1]?.start ?? source.length));
    });
    // Every row shares one column grid, sized by the busiest layer, so cards line up from row to row.
    const cols = Math.min(4, Math.max(1, ...rows.map((row) => row.length)));
    return html`<figure class="x-component-map">
${props.caption ? html`<figcaption class="x-component-map-caption">${props.caption}</figcaption>` : null}
${lead.trim() === "" ? null : raw(lead)}
<div class="x-component-map-layers x-component-map--cols-${cols}">
${rows.map(
  (row, i) =>
    html`${i > 0 ? html`<div class="x-component-map-step" aria-hidden="true"><span>uses</span></div>\n` : null}<div class="x-component-map-row">${raw(row.join(""))}</div>\n`,
)}</div>
</figure>`;
  },
});
