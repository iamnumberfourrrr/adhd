---
title: Plan
useFor: Project plans, specs, roadmaps and rollout plans; anything with phases, owners, dates and open tasks
components: [tldr, callout, steps, step, timeline, milestone, checklist, details, cards, card, tabs, tab]
---

# Move sessions from cookies to signed tokens

<!-- Title: the outcome the plan delivers, phrased as an action. -->

<x-tldr>
We replace cookie sessions with signed tokens in three phases by **March 2**. Users notice nothing; API clients add one header. The last phase waits on the mobile release.
</x-tldr>

<!-- TL;DR: what ships, by when, and the one thing that could stop it. Write it last. -->

## Goal

<!-- Why now and what "done" means, in a short paragraph. Then the non-goals, so scope stays put. -->

Cookie sessions block the partner API: partners can't hold a browser cookie jar. Done means every first-party and partner request authenticates with a token and the cookie store is gone.

Not in scope:

- Changing how users log in (SSO stays as is).
- Per-partner rate limits.

## Approach

<!-- The shape of the solution in a few sentences. Push detail the reader can skip into details. -->

Each login issues a short-lived signed token next to the cookie. Reads switch to the token behind a flag, then the cookie store is dropped.

<x-details summary="Why not long-lived tokens?">
Revoking a long-lived token needs a denylist checked on every request, which puts the cache back on the hot path. Fifteen-minute tokens with refresh keep revocation cheap.
</x-details>

## Phases

<!-- One step per phase, in order. status: todo, doing, done, blocked or skipped. Name an owner for every phase that has started. -->

<x-steps>
<x-step title="Dual-write sessions" status="done" owner="Mia">
Every login writes both the cookie and the token.
</x-step>
<x-step title="Switch reads to tokens" status="doing" owner="Ravi">
Behind the `token-reads` flag; 10% of traffic so far, no error-rate change.
</x-step>
<x-step title="Drop the cookie store" status="blocked">
Waits on mobile 4.2, the first release that stops sending cookies.
</x-step>
</x-steps>

## Timeline

<!-- Dated milestones. ISO dates (2026-03-02) where known, coarse ones ("Q3 2026") where not. -->

<x-timeline>
<x-milestone date="2026-01-12" title="Dual-write live" status="done" />
<x-milestone date="2026-02-09" title="All reads on tokens" status="doing">
Ramp 10% → 50% → 100%, one step a week.
</x-milestone>
<x-milestone date="2026-03-02" title="Cookie store removed" />
</x-timeline>

## Client changes

<!-- Optional. Use tabs only for alternatives where each reader needs one (platform, language). Delete the section if nothing changes for clients. -->

<x-tabs>
<x-tab label="Web">
Nothing to do: the SDK sends the token from version 3.8.
</x-tab>
<x-tab label="Partner API">

Send the token on every request:

```http
Authorization: Bearer <token>
```

</x-tab>
</x-tabs>

## Risks

<!-- The one or two risks that could move the dates, each with its mitigation. One callout per risk; skip the minor ones. -->

<x-callout kind="warning" title="Mobile release slips">
The last phase cannot start until mobile 4.2 reaches 95% adoption. If it slips, we keep dual-write running; nothing else is blocked.
</x-callout>

## Open tasks

<!-- Loose ends that are not a phase of their own. - [x] done, - [~] doing, - [!] blocked, - [ ] todo. Put the owner in brackets. -->

<x-checklist>
- [x] Security review of the token format (Ana)
- [~] Partner migration guide (Ravi)
- [!] Legal sign-off on token logging
- [ ] Announce the deprecation in the changelog
</x-checklist>

## Related

<!-- Optional. Links to the Docs and systems the reader may need next. -->

<x-cards>
<x-card title="Auth service" href="https://github.com/acme/auth" tag="repo">
Issues and verifies tokens.
</x-card>
<x-card title="Token format decision" tag="ADR">
Why we chose signed tokens over opaque ones.
</x-card>
</x-cards>
