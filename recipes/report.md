---
recipe: Report
useFor: Status and metrics reports, audits, reviews, incident or performance write-ups; anything with numbers and findings
components: [tldr, stats, chart, finding, callout]
---

# Checkout performance review, November

<!-- Title: what was reviewed and the period it covers. -->

<x-tldr>
Checkout got **80 ms faster** at p95 after the price cache shipped, and conversion rose to 3.8%. Two findings need owners: session tokens that never expire, and a retry storm against Stripe.
</x-tldr>

<!-- TL;DR: the headline result and the findings that need action. Write it last. -->

## Headline numbers

<!-- Three to six metrics the reader cares about. value is the current number; delta is the change against the previous period,
with its sign; better="down" when lower is good (latency, errors, cost). trend: the last few periods, oldest first. -->

<x-stats caption="November against October">
<x-stat label="Conversion" value="3.8%" delta="+0.4 pp" trend="3.1, 3.3, 3.2, 3.4, 3.6, 3.8" />
<x-stat label="p95 checkout latency" value="420 ms" delta="-80 ms" better="down" trend="510, 495, 500, 470, 450, 420" />
<x-stat label="Failed payments" value="1.2%" delta="+0.3 pp" better="down">
Card network outage on Nov 14.
</x-stat>
<x-stat label="Orders" value="18,240" delta="+6%" />
</x-stats>

## Trends

<!-- One chart per question. The body is a Markdown table: first column the categories or periods, then one column per series.
type="line" for change over time, "bar" to compare categories, "pie" for shares of one whole (one value column). -->

<x-chart type="line" caption="p95 checkout latency by week" unit=" ms">
| Week   | Web | Mobile |
| ------ | --- | ------ |
| Nov 3  | 510 | 640    |
| Nov 10 | 495 | 610    |
| Nov 17 | 430 | 520    |
| Nov 24 | 420 | 470    |
</x-chart>

<x-chart type="bar" caption="Failed payments by cause, November" unit="%">
| Cause            | Share |
| ---------------- | ----- |
| Card declined    | 0.6   |
| Network timeout  | 0.3   |
| 3-D Secure abort | 0.2   |
| Other            | 0.1   |
</x-chart>

## Findings

<!-- One finding per problem, most severe first. severity: critical, high, medium, low or info.
A short summary, then "Evidence:" (what shows it: files, numbers, logs) and "Recommendation:" (what to do, and who). -->

<x-finding severity="high" id="F-1" title="Session tokens never expire">
Any token leaked from a laptop or a log stays valid forever.

Evidence:
- `auth/session.ts:42` issues tokens with `maxAge: 0`.
- 3% of active sessions are older than a year.

Recommendation:
Issue 12-hour tokens with silent refresh, then revoke every token older than 30 days. Owner: Identity team.
</x-finding>

<x-finding severity="medium" id="F-2" title="Retries amplify Stripe timeouts">
Evidence:
- During the Nov 14 outage, calls to Stripe rose from 40 to 900 a minute.
- Each failed authorization is retried 5 times with no backoff.

Recommendation:
Retry at most twice with exponential backoff and jitter, and fail the checkout with a clear message after that.
</x-finding>

## Next steps

<!-- What happens next and when the next report is due. A callout for anything the reader must act on. -->

<x-callout kind="note" title="Next review">
The December review adds mobile app numbers once the new release reports latency.
</x-callout>
