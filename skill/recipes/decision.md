---
recipe: Decision
useFor: Choosing between options, comparing tools or approaches, recording an architecture decision (ADR)
components: [tldr, proscons, compare, code, decision, callout]
---

# Choose a datastore for the orders service

<!-- Title: the question being decided, phrased as an action ("Choose…", "Replace…", "Adopt…"). -->

<x-tldr>
We pick **Postgres** over MongoDB and DynamoDB: it covers our transactions and reporting needs, and we already run it.
</x-tldr>

<!-- TL;DR: the verdict and the one reason that carried it, in two sentences. Write it last. -->

## Context

<!-- What forces a decision now, the constraints that rule options in or out, and who is affected. Facts, not opinions. -->

The orders service outgrows its SQLite file in Q1: write volume triples with the wholesale launch, and finance needs daily reporting on order data.

Constraints:

- Multi-row transactions for order + payment writes.
- Ad-hoc reporting without an export pipeline.
- No new on-call rotation this year.

## Options

<!-- One proscons per serious option (two to four). Same order as the compare columns. "+ " lines are pros, "- " lines are cons.
Under each, one "Evidence:" line naming where the claims come from: a file, config, doc page, benchmark or incident.
For an option this repo doesn't use yet, its claims can't come from the code: cite its public docs instead, as a link to the page that says it (the official docs, changelog or pricing page). Fill every option's column this way; write "not checked" only for a claim no source covers, and prefer dropping that claim. A claim you cannot point to does not go in. -->

<x-proscons option="Postgres">
+ The team already runs it, with backups and on-call in place
+ Plain SQL covers the reporting finance asks for
- Schema changes need a migration and a review
- Sharding past one node is manual work
</x-proscons>

Evidence: `infra/postgres/` holds the running cluster and its backup jobs; the finance report list is in `docs/reporting.md`.

<x-proscons option="MongoDB">
+ Flexible documents fit the variable line-item metadata
- Multi-document transactions are slower and easy to misuse
- A new cluster to run, with no one on the team who has run it before
</x-proscons>

Evidence: the [MongoDB manual on transactions](https://www.mongodb.com/docs/manual/core/transactions/) (performance and limits); the team skills matrix in `docs/team.md`.

<x-proscons option="DynamoDB">
+ Fully managed; scales without our involvement
- Transactions cap at 100 items
- Every reporting query needs an export to another store
</x-proscons>

Evidence: the [DynamoDB transactions guide](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) (`TransactWriteItems` limits); the cost row below comes from the [AWS pricing calculator](https://calculator.aws/) at 1k rps.

## Comparison

<!-- Rows: the criteria from Context. Columns: the options; the header must match winner= exactly.
Cells: ✓ (yes), ✗ (no), ~ (partly), optionally followed by a short note; or plain text such as a number. -->

<x-compare winner="Postgres" caption="Against the constraints above">
| Criterion        | Postgres            | MongoDB        | DynamoDB          |
| ---------------- | ------------------- | -------------- | ----------------- |
| Transactions     | ✓                   | ~ slow         | ~ 100 items max   |
| Ad-hoc reporting | ✓ plain SQL         | ✗              | ✗ needs an export |
| Ops burden       | ~ we run it already | ✗ new cluster  | ✓ fully managed   |
| Cost at 1k rps   | **$400/mo**         | $650/mo        | $900/mo           |
</x-compare>

## What adoption looks like

<!-- A short worked example of the chosen option in this codebase: the config, migration, call site or command that adopting it means. Ten to twenty lines, with the real file path as title. Delete only if the decision touches no code.
The sentence under the example says only what the code visibly does. Before you write that it covers a case (a method, an error, a retry), find the line that does it; before you call a value a default, check the option's docs or source for that exact value. Count carefully: "2 retries" is 3 attempts. -->

<x-code lang="sql" title="migrations/0001_orders.sql">
BEGIN;
CREATE TABLE orders (
  id         bigserial PRIMARY KEY,
  customer   bigint NOT NULL,
  total      numeric(12, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payments (
  order_id   bigint NOT NULL REFERENCES orders(id),
  amount     numeric(12, 2) NOT NULL
);
CREATE VIEW daily_revenue AS
  SELECT date_trunc('day', created_at) AS day, sum(total) FROM orders GROUP BY 1;
COMMIT;
</x-code>

One transaction writes the order and its payment; finance reads `daily_revenue` directly, with no export.

## Decision

<!-- The chosen option, why, and what follows. status: proposed while under review, accepted once agreed, superseded when a later decision replaces it (link it in the rationale). The "Consequences:" line separates rationale from consequences. -->

<x-decision chosen="Postgres" status="accepted" date="2026-12-01">
Postgres is the only option that meets both hard constraints, transactions and reporting, without adding on-call load. Its scaling limit is years away at the projected volume.

Consequences:
- The SQLite file is migrated in one maintenance window before the wholesale launch.
- Reporting runs as SQL views owned by the data team.
- We revisit sharding if write volume passes 5k rps.
</x-decision>

<!-- Optional: risks or open questions the reader must not miss. Delete if there are none. -->

<x-callout kind="warning" title="Revisit trigger">
If wholesale volume lands at 10× the forecast instead of 3×, reopen this decision before adding read replicas.
</x-callout>

## When to choose otherwise

<!-- The conditions under which a rejected option would be the right call, one bullet per option. Name the measurable change (volume, team, constraint) that would flip it. -->

- **MongoDB** if line-item metadata becomes the main query path and transactions stop spanning orders and payments.
- **DynamoDB** if reporting moves to a separate warehouse and the team can no longer carry database on-call.
