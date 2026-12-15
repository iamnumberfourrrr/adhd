---
title: Themes are Tokens only
summary: A Theme is a set of Token values and nothing else, so any Doc renders under any Theme and Components never change per Theme.
status: stable
---

# Themes are Tokens only

<x-tldr>
A Theme is a set of Token values and nothing else. Components read only semantic Tokens, so any Doc renders correctly under any Theme.
</x-tldr>

## Considered options

<x-proscons option="Per-Theme Component variants">
+ More expressive: a structurally different "brutalist" callout is possible
- Every Theme would have to cover every Component
- Docs could break when the Theme changes
</x-proscons>

<x-proscons option="Per-Component Tokens">
+ Finer control, e.g. `callout-border`
- The Token count explodes
- Brings back per-Theme variants by another route
</x-proscons>

## Decision

<x-decision chosen="Themes are Token values only" status="accepted">
A Theme is a set of Token values and nothing else. Tokens come in two tiers: primitives (palette, scales) and semantic roles (surface, accent, status-danger) that point at primitives. Components read only semantic Tokens. As a result any Doc renders correctly under any Theme, switching Themes costs nothing, and a new Theme never needs to know about Components.
</x-decision>
