# Themes are Tokens only

A Theme is a set of Token values and nothing else. Tokens come in two tiers: primitives (palette, scales) and semantic roles (surface, accent, status-danger) that point at primitives. Components read only semantic Tokens. As a result any Doc renders correctly under any Theme, switching Themes costs nothing, and a new Theme never needs to know about Components.

## Considered Options

- **Per-Theme Component variants** (e.g. a structurally different "brutalist" callout): more expressive, but every Theme would have to cover every Component, and Docs could break when the Theme changes.
- **Per-Component Tokens** (`callout-border`): finer control, but the Token count explodes, and it brings back per-Theme variants by another route.
