---
title: Sketch diagrams use Mermaid's hand-drawn plugin, not Excalidraw
summary: The sketch look comes from Mermaid 13's hand-drawn plugin, pinned exactly, instead of converting diagrams to Excalidraw.
status: stable
---

# Sketch diagrams use Mermaid's hand-drawn plugin, not Excalidraw

<x-tldr>
`diagrams: sketch` (the default) renders with Mermaid's hand-drawn plugin and Excalifont, not with an Excalidraw conversion. We give up the editable `.excalidraw` file that conversion would have produced.
</x-tldr>

## Considered options

<x-proscons option="Converting diagrams with @excalidraw/mermaid-to-excalidraw">
+ Produces an editable `.excalidraw` file
- Supports only flowchart, swimlane, sequence, class, ER and state diagrams; other types fall back to images
- Needs React plus Excalidraw's exporter in the render path
</x-proscons>

## Decision

<x-decision chosen="Mermaid's hand-drawn plugin with Excalifont" status="accepted">
`diagrams: sketch` (the default) renders Mermaid with the hand-drawn plugin (roughjs, fixed seed) and the Excalifont font; `diagrams: mermaid` renders the plain look.

Consequences:
- Stable Mermaid 12 applies the hand-drawn look to only 7 diagram types. Covering every type needs `mermaid` and `@mermaid-js/plugin-hand-drawn` at `13.0.0-beta.6`, pinned exactly because the beta API changes between builds.
- Our own roughjs pass sketches the shapes the plugin still leaves plain (e.g. sequence boxes).
- Mermaid runs only inside the diagram renderer, and the cache key includes the Mermaid, plugin and renderer versions, so upgrading re-renders everything cleanly.
</x-decision>
