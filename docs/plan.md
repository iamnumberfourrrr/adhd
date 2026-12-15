---
title: Implementation plan
order: 8
summary: The seven vertical slices that built adhd v1, the shapes they share, the risks, and the open follow-ups.
status: stable
---

# Implementation plan

<x-tldr>
adhd v1 was built as seven vertical slices, each ending with something you can run end to end. All seven are done; five small follow-ups remain open, and the biggest is the size of sketch diagrams. Vocabulary is in [GLOSSARY.md](../GLOSSARY.md); the hard-to-reverse decisions are in [ADR 0001](adr/0001-build-time-rendering.md) to [ADR 0004](adr/0004-sketch-diagrams-without-excalidraw.md).
</x-tldr>

## Shapes every slice builds on

### Component module

A Component lives in `src/components/<name>/index.ts` plus `style.css`.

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

### Doc syntax

A Doc is Markdown with `<x-name prop="…">…</x-name>` tags. CommonMark ends an HTML block at the first blank line, so markdown-it can't nest content inside custom tags. A pre-pass parses `x-*` tags (skipping code fences) into a tree. Each Component renders its children recursively as Markdown, or receives them raw. Everything that is not an `x-*` tag goes through markdown-it unchanged.

### Theme file

A Theme is a YAML file such as `themes/paper.yaml`:

```yaml
extends: base
primitives: { ink-900: "#1c1917", paper-50: "#faf7f2" }
semantic:
  light: { color-surface: paper-50, color-text: ink-900 }
  dark:  { color-surface: ink-900, color-text: paper-50 }
fonts: { body: source-serif, mono: jetbrains-mono }
```

This compiles to CSS custom properties under `[data-mode=light|dark]`, with a `prefers-color-scheme` default. See [themes](themes.md).

### Cascade

Settings resolve from the Doc frontmatter, then project `.adhd.yaml`, then global `~/.adhd/config.yaml`, then built-in defaults. The cascade applies to `theme`, `chrome`, `diagrams` and `collections`. See [config](config.md).

## Slices

<x-steps>
<x-step title="1. Tracer bullet: one Doc, one Theme, serve and check" status="done">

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
</x-step>
<x-step title="2. Themes and the Gallery" status="done">

- `extends` resolution, the 4 starter Themes (Paper, Swiss, Terminal, Familiar), the Mode toggle, and the Theme switcher in serve (preview only).
- Bundled woff2 fonts: one serif, one grotesk, one mono, plus Excalifont, all open-licence.
- `/gallery`: every Component's `example` under the chosen Theme and Mode, with a "pin" action that writes `theme:` to global or project config.
- Theme validation: missing semantic Tokens and unknown primitive references fail loudly.

**Acceptance**: switching Themes on a real Doc and in the Gallery changes appearance only, and pinning persists across restarts.
</x-step>
<x-step title="3. Build and links" status="done">

- `adhd build <doc>`: one self-contained `.html` with inlined CSS, fonts subset to the glyphs used, and JS only for interactive Components. Links to other Docs become plain text plus a note.
- `adhd build <collection>`: a static site in `./dist/adhd/` (configurable) with an index, shared assets and rewritten links.
- `build` fails on `check` errors.

**Acceptance**: a built single file opens offline from a fresh path and looks identical to serve; a built Collection site links correctly.
</x-step>
<x-step title="4. General, decision and plan Components with their Recipes" status="done">

`tabs`, `details`, `cards`, `compare`, `proscons`, `decision`, `steps`, `timeline`, `checklist`. Recipes for **decision** and **plan**. The SKILL.md routing table maps each Recipe to its Components.

**Acceptance**: from just "write a decision doc comparing X and Y", the agent produces a Doc that passes check, using only `components <name>` lookups, with no style tokens spent.
</x-step>
<x-step title="5. Code walkthrough, runbook and API Components with their Recipes" status="done">

`code` (Shiki with ~10 syntax Tokens, marked lines, numbered annotations), `filetree`, `diff`, `command`, `endpoint`, `schema`. Recipes for **code walkthrough**, **runbook** and **API reference**.

**Acceptance**: syntax colors follow the Theme and Mode, and no Shiki theme name appears anywhere.
</x-step>
<x-step title="6. Diagrams, charts and reports" status="done">

- An in-process renderer (no browser; see [ADR 0001](adr/0001-build-time-rendering.md)) running `mermaid@13.0.0-beta.6` and `@mermaid-js/plugin-hand-drawn@13.0.0-beta.6` (pinned exactly, see [ADR 0004](adr/0004-sketch-diagrams-without-excalidraw.md)), with a roughjs pass that sketches the shapes the plugin leaves plain. Mermaid colours become semantic Tokens, so one SVG serves every Theme and Mode. Cache key: source + `diagrams` setting + Mermaid, plugin and renderer versions.
- `diagrams: sketch | mermaid` in the cascade, default `sketch`, using Excalifont for sketch.
- `diagram`, `component-map`, `chart` (a Markdown table rendered to bar, line or pie SVG by our own code), `stats`, `finding`.
- Recipes for **architecture** and **report**.

**Acceptance**: a Doc with a sequence diagram renders hand-drawn, a second render hits the cache, and switching to `diagrams: mermaid` changes only the diagrams.
</x-step>
<x-step title="7. Collection lifecycle" status="done">

`adhd promote <doc> [collection]`, `adhd prune --older <age>` (lists what it will delete, then asks for confirmation), and Status shown in the index.

**Acceptance**: promoting a scratch Doc moves it into `./docs`, and it renders with Chrome Status enabled.
</x-step>
</x-steps>

## Risks

| Risk | Mitigation |
| --- | --- |
| Custom-tag pre-pass misparses (tags inside code, inline tags inside paragraphs) | A dedicated parser test file covering fences, inline code, nesting, self-closing tags and unclosed tags; `check` reports positions |
| Mermaid v13 beta API churn | One renderer module, an exact pin, and the version in the cache key |
| SKILL.md growing back into a fat catalog | The routing table is generated from Recipes, and details stay behind `adhd components` |

<x-callout kind="warning" title="Sketch SVGs are 10–20× larger than plain ones">
roughjs strokes every shape twice and hatches fills. This is accepted for now: a lighter sketch (single strokes, solid fills) would change the look.
</x-callout>

## Open follow-ups

<x-checklist title="After v1">
- [ ] Shrink sketch SVGs, which are 10–20× larger than plain ones
- [ ] Sketch pie slices, sankey links and xychart lines, which the sketch pass leaves plain
- [ ] Report errors in `ctx.renderMarkdown`-rewritten text at the original position, not the tag position
- [ ] Automate a test for the `tabs` `client.js`, which has only a manual test
- [ ] Make Gantt labels readable at 1200px width, where they render small
</x-checklist>

The numbers behind these items are in [status](status.md).
