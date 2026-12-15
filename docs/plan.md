# Implementation plan

Vertical slices: each one ends with something you can run end to end. Vocabulary is in [GLOSSARY.md](../GLOSSARY.md), and the hard-to-reverse decisions are in [docs/adr/](./adr/).

## Shapes every slice builds on

**Component module**: `src/components/<name>/index.ts` plus `style.css`.

```ts
export default defineComponent({
  name: "callout",
  useWhen: "Draw attention to a caveat, tip or risk the reader must not miss.",
  props: z.object({ kind: z.enum(["note", "tip", "warning", "danger"]).default("note"), title: z.string().optional() }),
  children: "markdown",            // "markdown" | "raw" (chart, diagram, compare read raw tables/source)
  interactive: false,              // true → the Page ships this Component's small JS
  example: `<x-callout kind="warning">Rotating the key logs everyone out.</x-callout>`,
  render: ({ props, children, ctx }) => html`…`,
});
```

`style.css` may use semantic Tokens only (`var(--color-surface)`). A lint test enforces this.

**Doc syntax**: Markdown with `<x-name prop="…">…</x-name>` tags. CommonMark ends an HTML block at the first blank line, so markdown-it can't nest content inside custom tags. A pre-pass parses `x-*` tags (skipping code fences) into a tree. Each Component renders its children recursively as Markdown, or receives them raw. Everything that is not an `x-*` tag goes through markdown-it unchanged.

**Theme file** (`themes/paper.yaml`):

```yaml
extends: base
primitives: { ink-900: "#1c1917", paper-50: "#faf7f2" }
semantic:
  light: { color-surface: paper-50, color-text: ink-900 }
  dark:  { color-surface: ink-900, color-text: paper-50 }
fonts: { body: source-serif, mono: jetbrains-mono }
```

This compiles to CSS custom properties under `[data-mode=light|dark]`, with a `prefers-color-scheme` default.

**Cascade**: Doc frontmatter, then project `.adhd.yaml`, then global `~/.adhd/config.yaml`, then built-in defaults. It applies to `theme`, `chrome`, `diagrams` and `collections`.

## Slices

### 1. Tracer bullet: one Doc, one Theme, serve and check

- Bun + TS project, `adhd` bin, `bun link`; the skill folder symlinked into `~/.agents/skills/adhd`.
- Config loading with the cascade; default Collections `project: ./docs` and `scratch: ~/.adhd/scratch/<project>`.
- Tag pre-pass, markdown-it, the Component contract, and 3 Components: `callout`, `tldr`, `badge`.
- Token compiler with a `base` Theme and the `familiar` Theme, both Modes.
- Chrome: header (title, Status, updated date from git and falling back to mtime) and a table of contents at 3+ headings.
- `adhd serve`: renders on request, watches Collections, config and Themes, live-reloads over SSE, index grouped by Collection with a filter.
- `adhd check`: unknown tags, prop schema errors, `<style>` / `style=` / hex/rgb colors in raw HTML, invalid Status, broken relative links.
- `adhd components [name]`: catalog generated from the modules.
- Minimal `SKILL.md`: write the Doc, run `check`, hand over the URL.

**Acceptance**: an agent in another repo writes `~/.adhd/scratch/<project>/hello.md` with all 3 Components, `adhd check` passes, and the Page appears in serve's index and updates on save.

### 2. Themes and the Gallery

- `extends` resolution, the 4 starter Themes (Paper, Swiss, Terminal, Familiar), the Mode toggle, and the Theme switcher in serve (preview only).
- Bundled woff2 fonts: one serif, one grotesk, one mono, plus Excalifont, all open-licence.
- `/gallery`: every Component's `example` under the chosen Theme and Mode, with a "pin" action that writes `theme:` to global or project config.
- Theme validation: missing semantic Tokens and unknown primitive references fail loudly.

**Acceptance**: switching Themes on a real Doc and in the Gallery changes appearance only, and pinning persists across restarts.

### 3. Build and links

- `adhd build <doc>`: one self-contained `.html` with inlined CSS, fonts subset to the glyphs used, and JS only for interactive Components. Links to other Docs become plain text plus a note.
- `adhd build <collection>`: a static site in `./dist/adhd/` (configurable) with an index, shared assets and rewritten links.
- `build` fails on `check` errors.

**Acceptance**: a built single file opens offline from a fresh path and looks identical to serve; a built Collection site links correctly.

### 4. General, decision and plan Components with their Recipes

`tabs`, `details`, `cards`, `compare`, `proscons`, `decision`, `steps`, `timeline`, `checklist`. Recipes for **decision** and **plan**. The SKILL.md routing table maps each Recipe to its Components.

**Acceptance**: from just "write a decision doc comparing X and Y", the agent produces a Doc that passes check, using only `components <name>` lookups, with no style tokens spent.

### 5. Code walkthrough, runbook and API Components with their Recipes

`code` (Shiki with ~10 syntax Tokens, marked lines, numbered annotations), `filetree`, `diff`, `command`, `endpoint`, `schema`. Recipes for **code walkthrough**, **runbook** and **API reference**.

**Acceptance**: syntax colors follow the Theme and Mode, and no Shiki theme name appears anywhere.

### 6. Diagrams, charts and reports

- An in-process renderer (no browser; see ADR 0001) running `mermaid@13.0.0-beta.6` and `@mermaid-js/plugin-hand-drawn@13.0.0-beta.6` (pinned exactly, see ADR 0004), with a roughjs pass that sketches the shapes the plugin leaves plain. Mermaid colours become semantic Tokens, so one SVG serves every Theme and Mode. Cache key: source + `diagrams` setting + Mermaid, plugin and renderer versions.
- `diagrams: sketch | mermaid` in the cascade, default `sketch`, using Excalifont for sketch.
- `diagram`, `component-map`, `chart` (a Markdown table rendered to bar, line or pie SVG by our own code), `stats`, `finding`.
- Recipes for **architecture** and **report**.

**Acceptance**: a Doc with a sequence diagram renders hand-drawn, a second render hits the cache, and switching to `diagrams: mermaid` changes only the diagrams.

### 7. Collection lifecycle

`adhd promote <doc> [collection]`, `adhd prune --older <age>` (lists what it will delete, then asks for confirmation), and Status shown in the index.

**Acceptance**: promoting a scratch Doc moves it into `./docs`, and it renders with Chrome Status enabled.

## Risks

| Risk | Mitigation |
| --- | --- |
| Custom-tag pre-pass misparses (tags inside code, inline tags inside paragraphs) | A dedicated parser test file covering fences, inline code, nesting, self-closing tags and unclosed tags; `check` reports positions |
| Mermaid v13 beta API churn | One renderer module, an exact pin, and the version in the cache key |
| Sketch SVGs are 10–20× larger than plain ones (roughjs strokes every shape twice and hatches fills) | Accepted for now; a lighter sketch (single strokes, solid fills) would change the look |
| SKILL.md growing back into a fat catalog | The routing table is generated from Recipes, and details stay behind `adhd components` |
