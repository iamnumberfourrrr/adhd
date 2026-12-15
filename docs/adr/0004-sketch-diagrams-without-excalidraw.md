# Sketch diagrams use Mermaid's hand-drawn plugin, not Excalidraw

`diagrams: sketch` (the default) renders Mermaid with the hand-drawn plugin (roughjs, fixed seed) and the Excalifont font; `diagrams: mermaid` renders the plain look. We chose this over converting diagrams with `@excalidraw/mermaid-to-excalidraw`. That conversion supports only flowchart, swimlane, sequence, class, ER and state diagrams (other types fall back to images), and needs React plus Excalidraw's exporter in the render path. We give up the editable `.excalidraw` file the conversion would have produced.

## Consequences

Stable Mermaid 12 applies the hand-drawn look to only 7 diagram types. Covering every type needs `mermaid` and `@mermaid-js/plugin-hand-drawn` at `13.0.0-beta.6`, pinned exactly because the beta API changes between builds, plus our own roughjs pass for the shapes the plugin still leaves plain (e.g. sequence boxes). Mermaid runs only inside the diagram renderer, and the cache key includes the Mermaid, plugin and renderer versions, so upgrading re-renders everything cleanly.
