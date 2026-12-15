---
recipe: Runbook
useFor: Step-by-step operational procedures someone runs under pressure, like deploys, rotations, restores and incident fixes.
components: [tldr, callout, command, code, badge]
---

# Rotate the session signing key

<!-- When to run this, how long it takes, and what users will notice. A reader skims only this under pressure. -->
<x-tldr>
Run this when a signing key may have leaked, or every 90 days. Takes about 10 minutes; every user is logged out once.
</x-tldr>

<!-- Put the one thing that can go badly wrong first, before any step. -->
<x-callout kind="danger" title="Logs everyone out">
Step 3 invalidates every session immediately. Announce it in #status first.
</x-callout>

## Before you start

<!-- Access, tools and state the operator needs. Keep it a short list they can tick off in their head. -->
- Admin access to the production cluster.
- `kubectl` pointed at the `prod` context.

## 1. Check the current key

<!-- One section per step: what it does in one sentence, the exact command, and the output that means it worked.
     Use cwd when the directory matters. Put expected output after the command lines (lines without "$ "). -->
Confirm which key is live, so you can recognise the new one.

<x-command cwd="~/repo/ops">
$ bin/keys status --env prod
current: key-2026-09  published: key-2026-09
</x-command>

## 2. Generate and publish the next key

<x-command>
$ bin/keys generate --env prod
$ bin/keys publish --env prod
</x-command>

If `publish` fails with `lock held`, another rotation is running: stop and ask in #ops.

## 3. Retire the old key <x-badge tone="danger">logs everyone out</x-badge>

<x-command>
$ bin/keys retire key-2026-09 --env prod
</x-command>

## Verify

<!-- How the operator knows it worked, with the exact signal to look for. -->
<x-command>
$ curl -s https://api.example.com/health | jq .keys
</x-command>

<x-code lang="json" title="Expected">
{ "current": "key-2026-12", "retired": ["key-2026-09"] }
</x-code>

## Roll back

<!-- Always include the way back, or say plainly that there is none. -->
<x-callout kind="warning">
A retired key cannot be restored. If step 3 went wrong, generate and publish another key and repeat step 3.
</x-callout>
