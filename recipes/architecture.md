---
recipe: Architecture
useFor: Architecture overviews, system design docs, "how does X work" explainers of services, data flow and ownership
components: [tldr, component-map, diagram, callout]
---

# Orders platform architecture

<!-- Title: the system's name plus "architecture". Describe what exists today; put proposals in a decision Doc. -->

<x-tldr>
Orders runs as **one API in front of Postgres**, with payments delegated to Stripe and everything downstream fed by Kafka events. The checkout path makes exactly one synchronous call outside our network.
</x-tldr>

<!-- TL;DR: the shape of the system in two sentences, plus the one property readers most often get wrong. -->

## Context

<!-- Who uses the system and for what, and the constraints that shaped it (scale, latency, compliance). Facts, short. -->

The orders platform takes about 40 orders a minute at peak, from the web store and the mobile app. Card data never touches our servers (PCI scope stays with Stripe), and the order history must survive the loss of any single service.

## Components

<!-- One x-service per deployable part or store: kind, owning team, main tech, two or three responsibilities.
uses="Name (why)" draws the dependencies; names must match another service in the same map. -->

<x-component-map caption="Runtime components, December 2026">
<x-service name="Web store" kind="frontend" owner="Storefront team" tech="Next.js" uses="Orders API (place and track orders)">
- Cart and checkout pages
- Order status for signed-in shoppers
</x-service>
<x-service name="Orders API" owner="Checkout team" tech="Bun, TypeScript" uses="Orders DB (read and write orders), Stripe (authorize cards), Order events (publish changes)">
- Owns the order lifecycle and its rules
- Prices carts and applies discounts
- The only writer of the orders database
</x-service>
<x-service name="Orders DB" kind="database" owner="Checkout team" tech="Postgres 16">
Orders, line items and the payment state, with point-in-time recovery.
</x-service>
<x-service name="Stripe" kind="external" owner="Stripe" tech="REST API">
Card authorization, capture and refunds.
</x-service>
<x-service name="Order events" kind="queue" owner="Platform team" tech="Kafka">
Fans order changes out to every downstream consumer.
</x-service>
<x-service name="Fulfilment worker" kind="worker" owner="Warehouse team" tech="Go" uses="Order events (consume paid orders)">
Reserves stock and books the courier once an order is paid.
</x-service>
</x-component-map>

## Request flow

<!-- The one or two flows readers ask about most, as Mermaid sequence diagrams. Name participants after the services above.
No colors or style statements: the Theme draws the diagram. -->

<x-diagram caption="Placing an order: the Stripe call is the only synchronous hop outside our network">
sequenceDiagram
  participant W as Web store
  participant A as Orders API
  participant S as Stripe
  participant K as Order events
  W->>A: POST /orders
  A->>S: authorize(card token, total)
  S-->>A: authorized
  A->>K: order.paid
  A-->>W: 201 Created
  K-)W: status update over SSE
</x-diagram>

## Order lifecycle

<!-- State, data model or deployment diagrams where they explain more than prose. Delete this section if prose is clearer. -->

<x-diagram caption="Order states; only the Orders API moves an order between them">
stateDiagram-v2
  [*] --> Pending
  Pending --> Paid: card authorized
  Pending --> Cancelled: payment failed
  Paid --> Shipped: courier booked
  Shipped --> Delivered
  Paid --> Refunded: refund issued
  Delivered --> [*]
</x-diagram>

## Risks and open questions

<!-- What could break, what nobody owns yet, and what this document does not cover. Keep it to the few that matter. -->

<x-callout kind="warning" title="Single writer">
The Orders API is the only writer of the orders database. A long outage stops checkout entirely; there is no queue in front of it yet.
</x-callout>
