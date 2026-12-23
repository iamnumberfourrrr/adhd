---
recipe: Architecture
useFor: Architecture overviews, system design docs, "how does X work" explainers of services, data flow and ownership
components: [tldr, component-map, filetree, diagram, callout]
---

# Orders platform architecture

<!-- Title: the system's name plus "architecture". Describe what exists today; put proposals in a decision Doc.
Depth over brevity: readers open an architecture Doc to change the system safely. Every section below should let them
answer "where is it, in what order does it happen, what are the exact values, and what will surprise me". A section
with headings and one sentence each is a table of contents, not an architecture Doc. The same holds for a library:
its "components" are modules, and its flows are function calls. -->

<x-tldr>
Orders runs as **one API in front of Postgres**, with payments delegated to Stripe and everything downstream fed by Kafka events. The checkout path makes exactly one synchronous call outside our network.
</x-tldr>

<!-- TL;DR: the shape of the system in two sentences, plus the one property readers most often get wrong. -->

## Context

<!-- Who uses the system and for what, and the constraints that shaped it (scale, latency, compliance). Facts, short. -->

The orders platform takes about 40 orders a minute at peak, from the web store and the mobile app. Card data never touches our servers (PCI scope stays with Stripe), and the order history must survive the loss of any single service.

## Components

<!-- One x-service per deployable part, store or module: kind, owning team, main tech, two or three responsibilities.
uses="Name (why)" draws the dependencies; names must match another service in the same map.
Give owner and tech only where they differ between boxes and tell the reader something. If every box would say
the same thing (one team, one language), leave both off and state it once in Context. -->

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

## Where the code lives

<!-- A source map: the files or directories a contributor opens first, each with what it holds. Use the real paths. -->

<x-filetree>
src/
  routes/orders.ts      # HTTP handlers; validation only
  orders/lifecycle.ts   # the state machine, the only place an order changes state
  orders/pricing.ts     # cart totals and discounts
  payments/stripe.ts    # the Stripe client, with retries and idempotency keys
  events/publish.ts     # writes to the outbox; a relay ships it to Kafka
migrations/             # Postgres schema, applied at deploy
</x-filetree>

## Request flow

<!-- The one or two flows readers ask about most, as Mermaid sequence diagrams. Name participants after the services above.
No colors or style statements: the Theme draws the diagram. Keep each diagram to about 12 steps so it fits on one
screen; split a longer flow into two diagrams rather than one tall one. After the diagram, give the exact order of the
decisions it hides (checks, retries, fallbacks) as a numbered list, with the conditions and defaults from the source. -->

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

What `POST /orders` decides, in order:

1. Reject the cart if any line item is out of stock (409, nothing written).
2. Reuse the order if the `Idempotency-Key` header matches one from the last 24 hours, and return it unchanged.
3. Authorize the card with Stripe. A timeout (10 s) is retried twice, so 3 attempts in all; a decline is not retried.
4. Write the order and an `order.paid` outbox row in one transaction.

## Reference

<!-- Tables for the things contributors look up: configuration, hooks or extension points, timeouts, error types.
One row per item with its exact name, default and behavior, taken from the source. Leave out tables that don't apply,
and add the ones the request names. -->

| Setting | Default | What it does |
| --- | --- | --- |
| `STRIPE_TIMEOUT_MS` | `10000` | Per-attempt timeout for the Stripe call |
| `STRIPE_RETRIES` | `2` | Retries after a timeout; declines are never retried |
| `IDEMPOTENCY_TTL` | `24h` | How long a repeated `Idempotency-Key` returns the first order |

| Error | Status | When |
| --- | --- | --- |
| `OutOfStockError` | 409 | A line item has no stock left |
| `PaymentDeclinedError` | 402 | Stripe declined the card |
| `PaymentTimeoutError` | 504 | All 3 Stripe attempts timed out |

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

## Gotchas for contributors

<!-- The things that surprise someone changing the code: exceptions to the general rule, ordering that matters,
defaults that differ from what the name suggests. Each one names the file or option it is about. -->

- An order is written only after Stripe answers, so a crash between the two leaves an authorization with no order. The nightly `reconcile` job voids those.
- `PaymentTimeoutError` does not mean the card was not charged: a timed-out attempt may still have succeeded at Stripe.

## Risks and open questions

<!-- What could break, what nobody owns yet, and what this document does not cover. Keep it to the few that matter. -->

<x-callout kind="warning" title="Single writer">
The Orders API is the only writer of the orders database. A long outage stops checkout entirely; there is no queue in front of it yet.
</x-callout>
