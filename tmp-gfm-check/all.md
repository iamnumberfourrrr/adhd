# All Components

## badge

The migration is **done** on staging and **pending** in prod.


## callout

> [!WARNING]
> **Logs everyone out**
>
> Rotating the signing key invalidates every session. Schedule it **outside** business hours.


## cards

- **[Auth service](https://github.com/acme/auth)** · `Go`

  Issues and verifies session tokens. Owned by Identity.

- **Billing** · `deprecated`

  Moves into the payments monolith in Q3.

- **[Search](https://github.com/acme/search)**


## chart

**p95 checkout latency after the cache rollout (ms)**

| Week   | Web | Mobile |
| ------ | --- | ------ |
| Nov 3  | 510 | 640    |
| Nov 10 | 495 | 610    |
| Nov 17 | 430 | 520    |
| Nov 24 | 410 | 470    |


## checklist

**Launch readiness**

- [x] Load test at 2× peak traffic
- [x] Runbook reviewed by on-call
- [ ] *In progress:* Status page copy (Priya)
- [ ] *Blocked:* Legal sign-off on the new terms
- [ ] Announce in the changelog


## code

**src/session.ts**

```ts
export async function rotate(store: KeyStore) {
  const next = await store.generate(); // [1]
  await store.publish(next);
  await store.retire(store.current); // [2]
}
```

1. New keys are generated ahead of time, so the swap is instant.
2. Retiring the old key is what logs everyone out.


## command

In `~/repo/api`:

```console
$ bun install
$ bun test --filter sessions
 12 pass
 0 fail
```


## compare

**Primary datastore for the orders service**

| Criterion        | Postgres            | MongoDB         | DynamoDB              |
| ---------------- | ------------------- | --------------- | --------------------- |
| Transactions     | ✓                   | ~ single-doc    | ~ 100 items max       |
| Ad-hoc reporting | ✓ plain SQL         | ✗               | ✗ needs an export     |
| Ops burden       | ~ we run it already | ✗ new cluster   | ✓ fully managed       |
| Cost at 1k rps   | **$400/mo**         | $650/mo         | $900/mo               |

**Winner:** Postgres


## component-map

**Checkout, as of December**

```mermaid
flowchart LR
  s_web_app["Web app"]
  s_orders_api["Orders API"]
  s_payments["Payments"]
  s_order_events["Order events"]
  s_web_app -->|"place and track orders"| s_orders_api
  s_orders_api -->|"authorize card"| s_payments
  s_orders_api -->|"publish"| s_order_events
```

- **Web app** (frontend, Next.js, owner: Storefront team)

  Cart, checkout form and order status pages.

  Uses: Orders API (place and track orders)

- **Orders API** (Bun, Postgres, owner: Checkout team)

  - Owns the order lifecycle
  - Prices carts and applies discounts

  Uses: Payments (authorize card), Order events (publish)

- **Payments** (external, REST, owner: Stripe)

  Card authorization and refunds.

- **Order events** (queue, Kafka, owner: Platform team)

  Fans order changes out to fulfilment and email.


## decision

> [!IMPORTANT]
> **Decision: Postgres** · accepted · 2026-12-01
>
> One database covers both the relational orders data and the few document-shaped fields, and the team already runs it in production.
>
> Consequences:
> - The Mongo cluster is retired once the backfill finishes.
> - Reporting moves to SQL views owned by the data team.


## details

<details>
<summary>Why not keep the cron job?</summary>

It runs once an hour, so a failed sync can leave data stale for up to **59 minutes**. The queue retries within seconds.

</details>


## diagram

**Checkout: the payment call is the only synchronous hop**

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Orders API
  participant P as Payments
  B->>A: POST /orders
  A->>P: authorize(card, total)
  P-->>A: approved
  A-->>B: 201 Created
```


## diff

```diff
--- a/src/session.ts
+++ b/src/session.ts
@@ -12,5 +12,6 @@ export class Sessions {
   async verify(token: string) {
-    const claims = decode(token);
+    const claims = await verifySignature(token, this.keys);
+    if (claims.exp < now()) throw new Expired(claims);
     return this.users.get(claims.sub);
   }
```


## endpoint

**`POST /v1/users/{id}/sessions/rotate`** · Rotate a user's session key

Invalidates every session of the user and issues a fresh token. Requires the `sessions:admin` scope.

**Parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string | yes | The user's id. |
| `reason` | body | string | no | Shown in the audit log. |

**Responses**

| Status | Meaning |
| --- | --- |
| `200` | Rotated; the body holds the new `token`. |
| `403` | The caller lacks `sessions:admin`. |
| `404` | No such user. |


## filetree

**Repository layout**

```
src/
  cli/
    main.ts        # entry point, parses argv
  components/      # one folder per Component
    callout/
      index.ts
      style.css
  render.ts        # Markdown + tags to HTML
package.json
```


## finding

> [!CAUTION]
> **F-2: Session tokens never expire** · Severity: high
>
> Any token leaked from a laptop or a log stays valid forever.
>
> Evidence:
> - `auth/session.ts:42` issues tokens with `maxAge: 0`.
> - 3% of active sessions are older than a year.
>
> Recommendation:
> Issue 12-hour tokens with silent refresh, then revoke every token older than 30 days.


## proscons

**Postgres**

Pros:

- The team already runs it, with backups and on-call in place
- Plain SQL covers the reporting the finance team asks for

Cons:

- Schema changes need a migration and a review
- Sharding past one node is manual work


## schema

**Session**

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | string | yes | Opaque id, safe to log. |
| `user` | object | yes | Who the session belongs to. |
| `user.id` | string | yes | The user's id. |
| `user.email` | string | no | Missing for service accounts. |
| `scopes` | string[] | yes | Granted scopes, e.g. `sessions:admin`. |
| `expiresAt` | ISO 8601 date | yes | Absolute expiry; sessions never extend. |


## stats

**Checkout, November vs October**

| Measure | Value | Change | Note |
| --- | --- | --- | --- |
| Conversion | **3.8%** | +0.4 pp |  |
| p95 latency | **420 ms** | -80 ms |  |
| Failed payments | **1.2%** | +0.3 pp | Card network outage on Nov 14. |
| Orders | **18,240** | 0% |  |


## steps

- [x] **Dual-write sessions** · Done · Mia

  Every login writes both the cookie and the token.

- [ ] **Switch reads to tokens** · In progress · Ravi

  Behind the `token-reads` flag, 10% of traffic so far.

- [ ] **Drop the cookie store** · Blocked

  Waits on the mobile app release that stops sending cookies.


## tabs

**Bun**

```sh
bun add zod
```

**npm**

```sh
npm install zod
```


## timeline

- **2026-01-12** · Beta to design partners · Done

  Five teams onboarded; feedback in the beta notes.

- **2026-03-02** · Public launch · In progress

  Docs, pricing page and status page go live together.

- **Q3 2026** · Self-hosted edition


## tldr

> **TL;DR:** We move sessions from cookies to signed tokens. Nothing changes for users; the API needs one new header.

