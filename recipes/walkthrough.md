---
recipe: Code walkthrough
useFor: Explaining how a piece of code works, or a change to it, by reading through the real source in order.
components: [tldr, filetree, diagram, code, diff, callout]
---

# How session rotation works

<!-- One or two sentences: what the reader will understand by the end, and the one thing to remember. -->
<x-tldr>
Sessions are signed tokens. Rotating the signing key is a three-step dance in `KeyStore`; the last step is the one that logs everyone out.
</x-tldr>

## Where it lives

<!-- Orient first: only the files the walkthrough touches, each with a short note. Skip this for a single file. -->
<x-filetree>
src/
  sessions/
    keystore.ts    # owns the keys; read this first
    verify.ts      # checks a token against the current keys
  routes/
    admin.ts       # the endpoint that triggers rotation
</x-filetree>

## The path at a glance

<!-- One small diagram of the route the walkthrough follows, so the reader has a map before reading line by line.
     Only the steps the sections below cover, named as the sections name them. -->
<x-diagram caption="Rotation: generate, publish, then retire">
flowchart LR
  A[POST /admin/rotate] --> B[KeyStore.rotate]
  B --> C[generate next key]
  C --> D[publish next key]
  D --> E[retire current key]
</x-diagram>

## The entry point

<!-- Walk the code in reading order, one excerpt per section. Quote the real code, trimmed to the lines that matter.
     Use start for the excerpt's real first line number, highlight for the lines the prose talks about,
     and numbered markers (a trailing comment holding [1]) with notes after a "::: notes" line for line-by-line remarks. -->
<x-code lang="ts" title="src/sessions/keystore.ts" start="40" numbers highlight="43">
export async function rotate(store: KeyStore) {
  const next = await store.generate(); // [1]
  await store.publish(next);
  await store.retire(store.current); // [2]
}
::: notes
1. Keys are generated ahead of time, so the swap itself is instant.
2. Retiring the old key invalidates every token it signed.
</x-code>

<!-- Prose between excerpts says why, not what: the code already says what. -->
Publishing before retiring means there is never a moment without a valid key.

## What changed

<!-- For a walkthrough of a change, show it as a diff. Use view="split" for small side-by-side edits, unified for long ones. -->
<x-diff lang="ts">
--- a/src/sessions/verify.ts
+++ b/src/sessions/verify.ts
@@ -8,4 +8,5 @@ export function verify(token: string, keys: KeyStore) {
-  const claims = decode(token);
+  const claims = verifySignature(token, keys.published());
+  if (claims.exp < Date.now()) throw new Expired(claims);
   return claims;
 }
</x-diff>

## Gotchas

<!-- The non-obvious things a reader would get wrong. One callout per real risk; none if there are none. -->
<x-callout kind="warning" title="Rotation logs everyone out">
Run it outside business hours; there is no grace period for old tokens.
</x-callout>
