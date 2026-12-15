# Components and diagrams render at build time

Components expand into static HTML and CSS when a Doc is rendered. Mermaid diagrams are rendered to SVG in-process by Mermaid 13 (beta), which needs no DOM: text is measured from tables built from our bundled fonts, and colors come out as CSS variables mapped to semantic Tokens. One SVG therefore serves every Theme and Mode, and the cache (memory plus `$ADHD_HOME/cache/diagrams`) is keyed by source, look and versions only. Pages work without JS (except interactive Components like tabs), print cleanly, stay small as self-contained files, and look the same in `serve` and `build`.

## Considered Options

- **Headless Chromium per render** (the original choice): needed by Mermaid 12, which lays out in a browser. Dropped once Mermaid 13 rendered identically in-process, which avoided a ~150 MB install and a child process that kept CLIs alive.
- **Runtime web components**: no build step, but a Page is blank without JS and every Page ships the component runtime.
- **Client-side Mermaid**: adds 1 MB+ to every self-contained Page that has a diagram.

## Consequences

Async work such as diagram rendering runs in a Component's `prepare` hook, which `serve`, `check` and `build` await before the synchronous render.
