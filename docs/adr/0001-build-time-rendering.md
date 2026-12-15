# Components and diagrams render at build time

Components expand into static HTML and CSS when a Doc is rendered, and Mermaid diagrams render to light and dark SVG in a headless browser on the author's machine, cached by a hash of source, Theme and Mode. Pages then work without JS (except tabs and details), print cleanly, stay small as self-contained files, and look the same in `serve` and `build`. The cost is a one-time Chromium install and about a second per new diagram.

## Considered Options

- **Runtime web components**: no build step, but a Page is blank without JS and every Page ships the component runtime.
- **Client-side Mermaid**: no Chromium, but adds 1 MB+ to every self-contained Page that has a diagram.
- **Client-side in serve, headless in build**: two render paths that can disagree.
