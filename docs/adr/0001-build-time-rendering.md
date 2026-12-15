---
title: Components and diagrams render at build time
summary: Components expand to static HTML and CSS at render time, and Mermaid renders in-process to SVG, so Pages need no browser and no JS to look right.
status: stable
---

# Components and diagrams render at build time

<x-tldr>
Components expand into static HTML and CSS when a Doc is rendered, and Mermaid diagrams render to SVG in-process with no browser. One SVG serves every Theme and Mode.
</x-tldr>

## Considered options

<x-proscons option="Headless Chromium per render">
+ Works with Mermaid 12, which needs a browser for layout
- Needs a ~150 MB install
- A child process kept CLIs alive
</x-proscons>

<x-proscons option="Runtime web components">
+ No build step
- A Page is blank without JS
- Every Page ships the component runtime
</x-proscons>

<x-proscons option="Client-side Mermaid">
- Adds 1 MB+ to every self-contained Page that has a diagram
</x-proscons>

## Decision

<x-decision chosen="In-process Mermaid 13 rendering at build time" status="accepted">
Components expand into static HTML and CSS when a Doc is rendered. Mermaid diagrams are rendered to SVG in-process by Mermaid 13 (beta), which needs no DOM: text is measured from tables built from our bundled fonts, and colors come out as CSS variables mapped to semantic Tokens. One SVG therefore serves every Theme and Mode, and the cache (memory plus `$ADHD_HOME/cache/diagrams`) is keyed by source, look and versions only. Pages work without JS (except interactive Components like tabs), print cleanly, stay small as self-contained files, and look the same in `serve` and `build`.

Consequences:
- Async work such as diagram rendering runs in a Component's `prepare` hook, which `serve`, `check` and `build` await before the synchronous render.
</x-decision>
