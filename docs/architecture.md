---
title: Architecture
order: 7
summary: How adhd turns a Doc into a Page, from the modules and the serve request flow to the tag pre-pass and the caches.
status: stable
---

# Architecture

<x-tldr>
adhd renders a Doc to a Page in **one synchronous pass** over a tag tree, after an async `prepare` step has filled the caches that pass needs. `serve`, `check` and `build` share that pipeline and differ only in what they do with the result. Everything is rendered at build time, never in the browser ([ADR 0001](adr/0001-build-time-rendering.md)).
</x-tldr>

## Context

adhd (Agent Docs, Human Design) is a CLI (`bun src/cli/main.ts`, installed as `adhd`) for an agent that writes **Docs** in Markdown plus `x-*` **Components**. It has no database and no state beyond `adhd serve`. Inputs are Docs in Collections, the Theme YAML files in `themes/`, and the bundled fonts in `assets/fonts/`. Outputs are Pages: HTML served live, or static files from `adhd build`.

Three rules shape the design:

- Components own structure and Themes own appearance, joined only by semantic Tokens ([ADR 0002](adr/0002-themes-are-tokens-only.md)).
- Agents never write styles, so `check` rejects them ([ADR 0003](adr/0003-agents-never-write-styles.md)).
- A Page needs no JavaScript to read, except for interactive Components such as tabs.

## Modules

Each box is a folder or file under `src/`. The `uses` links follow real imports.

<x-component-map caption="adhd modules and what each one owns">
<x-service name="CLI" kind="module" tech="Bun, parseArgs" uses="Serve (adhd serve), Check (adhd check), Build (adhd build), Publish (adhd publish), Components (adhd components), Search (adhd search), MCP (adhd mcp)">
`src/cli/main.ts` and `src/cli/commands/*.ts`.

- Discovers commands by file name: `build`, `check`, `components`, `init`, `mcp`, `promote`, `prune`, `publish`, `search`, `serve`, `skill`
- Exit codes: `UsageError` gives 2; `ConfigError` and `ThemeError` give 1
</x-service>
<x-service name="Serve" kind="module" tech="Bun.serve, fs.watch, SSE" uses="Doc (prepare and render a Doc), Pages (Doc and index Pages), Theme (stylesheet and font routes)">
`src/serve.ts`.

- Routes: `/`, `/gallery`, `/playground`, `/<collection>/<path>.md`, `/__adhd/events`, `/__adhd/render`, `/__adhd/theme/<name>.css`, `/__adhd/fonts/…`, `/__adhd/site.js`, `/__adhd/search/<collection>.js`, and the Gallery pin endpoint
- Loads the Component registry once at startup
- Watches Collections, both Theme folders and the config directories, debounced by 60 ms
</x-service>
<x-service name="Check" kind="module" tech="TypeScript" uses="Doc (renderDoc and its diagnostics), Chrome (the utility class names), Theme (the known Theme names)">
`src/check.ts`.

- `checkSource` is `renderDoc` plus `lintDoc`
- `lintDoc` flags `<style>`, `style=`, unknown classes, hardcoded colors, relative `.md` links that do not exist, and unknown Themes
- `checkFilePrepared` awaits `prepareDoc` first
</x-service>
<x-service name="Doc" kind="module" tech="markdown-it 14, yaml, zod" uses="Components (validate and render each tag), Highlight (fenced code), Diagram (mermaid fences)">
`src/doc/frontmatter.ts`, `tags.ts`, `render.ts`.

- Splits frontmatter: `title`, `status`, `summary`, `theme`, `chrome`, `diagrams`
- `parseTags` is the tag pre-pass; `renderDoc` produces HTML, headings and diagnostics
- `prepareDoc` runs every Component's async `prepare`
</x-service>
<x-service name="Components" kind="module" tech="zod, TypeScript" uses="Diagram (the diagram Component), Highlight (the code Component)">
`src/component.ts`, `src/registry.ts` and `src/components/<name>/`.

- `defineComponent` is the contract; `loadComponents` discovers one folder per Component and memoizes by directory
- Each folder holds `index.ts`, an optional `style.css` and an optional `client.js`
- See [adding a Component](adding-a-component.md)
</x-service>
<x-service name="Diagram" kind="module" tech="Mermaid 13 beta, hand-drawn plugin" uses="Theme (bundled font files)">
`src/diagram/`.

- Renders Mermaid source to SVG in-process, with no browser ([ADR 0004](adr/0004-sketch-diagrams-without-excalidraw.md))
- `lint.ts` rejects color and Mermaid theme settings in diagram source
- `colors.ts` rewrites every color to a `var(--…)` Token, so one SVG serves every Theme and Mode
- `sketch.ts` sketches, with roughjs, the shapes the hand-drawn plugin leaves plain: boxes, lines, circles and paths such as pie slices, radar curves, axes, gitGraph branches and C4 and architecture edges. It then writes every sketched path in relative commands at a tenth of a pixel, which makes a sketch SVG a quarter to a third smaller and looks the same
- Some parts stay plain under `sketch`: arrowheads, markers and axis ticks under 16 px, so they stay crisp; icon glyphs (architecture icons); shapes drawn with a fill and no outline, such as timeline boxes, quadrant and Gantt bands and sankey links; and all text, which is set in Excalifont
- `notes.ts` widens a sequence note over two or more participants to fit its text. Mermaid sizes that kind of note by the space between the participants, so long text would run out of the box. Frames around the note (`loop`, `alt`, …) widen with it
- Caches in memory and on disk
</x-service>
<x-service name="Highlight" kind="module" tech="Shiki 4" uses="Theme (the syntax Token names)">
`src/highlight/index.ts`.

- Loads the Shiki highlighter once at module load, so highlighting is synchronous
- Uses Shiki's JavaScript regex engine, because pages with a strict CSP block its WebAssembly one
- Colors are `var(--syntax-*)` Tokens, so a Theme or Mode switch needs no re-render
</x-service>
<x-service name="Theme" kind="module" tech="yaml, zod">
`src/theme/tokens.ts`, `compile.ts`, `fonts.ts`.

- `tokens.ts` lists every semantic Token; `compile.ts` finds a Theme in `$ADHD_HOME/themes/`, then the config's `themeDirs` (which `loadConfig` records for the process), then the bundled `themes/`, resolves its `extends` chain and emits CSS custom properties
- `fonts.ts` maps bundled families to files, `@font-face` rules and serve routes
- See [Themes](themes.md)
</x-service>
<x-service name="Chrome" kind="module" tech="TypeScript, CSS" uses="Theme (the compiled Theme CSS)">
`src/chrome/page.ts`, `base.css`, `utilities.css`, `utilities.ts`.

- `renderPage` assembles the shell: header, table of contents, Mode and Theme toggles, problems panel
- Inlines the Theme CSS, the shared CSS and only the Components a Doc used
- Owns the `u-*` utility classes the lint allows
</x-service>
<x-service name="Pages" kind="module" tech="TypeScript" uses="Check (checkSource), Theme (load and fall back to familiar and base), Chrome (renderPage)">
`src/pages.ts`.

- `docPage` joins the checked Doc, the effective config, the Theme and the Chrome input
- `indexPage` renders the Docs index
- `serveSite` and `serveSearch` give serve's Doc Pages the site layout of a built Collection
- Shared by `serve` and `build`
</x-service>
<x-service name="Build" kind="module" tech="subset-font" uses="Pages (docPage and indexPage), Doc (prepareDoc), Theme (font files)">
`src/build/index.ts`, `versions.ts`, `fonts.ts`, `refs.ts`.

- `buildDoc` writes one self-contained `.html`; `buildCollections` writes a static site per Collection, with a sidebar, search index, every Theme's stylesheet, one bundled Component stylesheet and fonts subset across the whole site, every shared file named by a hash of its content
- The sidebar, previous/next order and search index come from `src/site.ts`, which serve uses too; `buildVersions` builds the working tree and each git tag as versions of one site
- Prepares and checks every Doc first, and writes nothing if any has errors
- Subsets bundled fonts to the glyphs the output shows
</x-service>
<x-service name="Publish" kind="module" tech="git, gh" uses="Build (buildCollections and buildDoc)">
`src/publish.ts`.

- `planPublish` lists the steps from local state only (config, `git remote get-url`); `adhd publish` prints them, and runs them only with `--yes`
- A site is committed onto the `gh-pages` branch in a temporary repository and pushed without force; a Doc becomes a secret gist through `gh gist create`
</x-service>
<x-service name="Search" kind="module" tech="TypeScript" uses="Doc (renderDoc and plainText)">
`src/search.ts`.

- `searchDocs` renders each Doc of the given Collections, splits it at its headings and scores sections: a word in the title counts 10, in the heading 5, and each of up to 5 uses in the text 1
- A section matches only when every query word appears in it; at most 3 sections per Doc
- Shared by `adhd search` and the `adhd_search` MCP tool
</x-service>
<x-service name="MCP" kind="module" tech="JSON-RPC 2.0 over stdio" uses="Check (checkSource), Build (buildDoc), Search (searchDocs), Components (the registry and its descriptions)">
`src/mcp.ts`.

- `serveMcp` reads one JSON-RPC message per line on stdin and answers `initialize`, `ping`, `tools/list` and `tools/call` on stdout
- Tools: `adhd_check`, `adhd_render`, `adhd_components`, `adhd_search`
- Sends everything else the process logs to stderr, so stdout stays valid JSON-RPC
</x-service>
</x-component-map>

## Request flow for a Page

Each request re-reads the Doc, the config and the Theme files, so a saved edit shows on the next reload. The process-level caches are listed under [Caching](#caching).

<x-diagram caption="GET a Doc in serve: prepare, then one synchronous render and check, then the Theme and Chrome">
sequenceDiagram
  participant B as Browser
  participant S as Serve
  participant D as Doc and Check
  participant C as Components
  participant P as Theme and Chrome
  B->>S: GET /project/architecture.md
  S->>D: prepareDoc
  D->>C: async prepare
  C-->>D: diagrams cached
  S->>D: checkSource
  D->>C: render each tag
  C-->>D: HTML
  D-->>S: HTML, headings, problems
  S->>P: Theme CSS and renderPage
  P-->>S: complete Page
  S-->>B: 200 with live reload
  Note over B,S: on save, Serve pushes a reload
</x-diagram>

In order:

1. **Watch.** `setupWatchers` watches each Collection and both Theme folders recursively, and the directories of the config files. A change is debounced for 60 ms, then every open Page gets a `reload` server-sent event. A change to a config file also reloads the config and re-sets the watchers, because it can move Collections.
2. **Prepare.** `prepareDoc` parses the tags, then runs every Component's async `prepare` (and the diagram `prepare` for ```` ```mermaid ```` fences) with `Promise.allSettled`.
3. **Render.** `renderDoc` runs the tag pre-pass, renders each element through its Component, and hands the text between them to markdown-it.
4. **Check.** `lintDoc` adds the lint problems. Serve shows them in a panel on the Page; it still renders the Page.
5. **Theme.** `docPage` tries the names `?theme=` (serve preview), then the Doc's `theme` (which overrides config), then the config's `theme`, then `familiar`, then `base`. A missing name is reported as a problem.
6. **Chrome.** `renderPage` adds the header, table of contents, toggles, and the CSS and scripts of only the Components the Doc used. `serve` appends the live reload script.

`adhd check` runs steps 2 to 4 and prints the diagnostics. `adhd build` runs 2 to 6 for every Doc, then writes files, with linked assets for a site.

## Why a tag pre-pass

CommonMark ends an HTML block at the first blank line. A Component's body is Markdown that usually contains blank lines (paragraphs, lists), so handing `<x-callout>…</x-callout>` to markdown-it as HTML would cut the Component in half. `src/doc/tags.ts` therefore finds the `x-*` tags first and builds a tree of text and element nodes. `renderDoc` renders each element on its own, leaves a placeholder in the surrounding text (`<!--adhd:N-->` for a block tag, a private-use character pair for an inline one), runs markdown-it over what remains, then swaps the HTML back in.

```md
<x-callout kind="tip">

A paragraph.

- a list inside the Component

</x-callout>
```

The pre-pass also does the work markdown-it cannot:

- It skips fenced code blocks and inline code spans, so a tag shown as code stays code.
- A tag that shares its line with other text is **inline**; one alone on its lines is **block**. That is how `badge` works mid-sentence.
- A `raw` Component (`children: "raw"`, such as `code`, `diagram` or `compare`) keeps its body verbatim up to the closing tag, and the body is never scanned for nested tags.
- It records the line and column of every tag, so diagnostics point at the Doc source: `unknown-component`, `invalid-prop`, `unclosed-tag`, `mismatched-tag` and `malformed-tag`.

<x-callout kind="note" title="Component prose is linted too">
Text a Component sends through `ctx.renderMarkdown`, such as a `compare` cell or a `code` note, is rendered as Doc prose. `check` lints it the same way as the Doc's own text.
</x-callout>

## Sync render, async prepare

`renderDoc` is synchronous. Every Component's `render` returns HTML directly, `ctx.renderMarkdown` re-enters the same pipeline, and `renderPage` is plain string assembly. Callers can render a Doc inside a loop, a test or the Docs index without awaiting anything.

Some work cannot be synchronous. Mermaid is async, so a Component can declare an optional `prepare`, which runs before `render`. The `diagram` Component calls `prepareDiagram`, and its `render` then reads the result with `diagramResult`. If the cache is cold, `render` throws "the diagram was not rendered yet", and the Doc gets a `render-error` diagnostic instead of a hang.

That is the whole contract. Every caller awaits `prepareDoc` and then calls the sync functions:

| Caller | Where it prepares |
| --- | --- |
| `adhd serve` | `prepareDoc` in the request handler, and for every Component's `example` on the Gallery |
| `adhd check` | `checkFilePrepared` in `src/check.ts` |
| `adhd build` | `loadPages` in `src/build/index.ts` |

## Caching

- **Diagram SVGs.** `src/diagram/index.ts` keeps a memory map in front of `$ADHD_HOME/cache/diagrams/<key>.svg` (`~/.adhd` by default). The key is a SHA-256 of the renderer version, the Mermaid and plugin versions, the look (`sketch` or `mermaid`) and the source. It holds no Theme or Mode, because colors are `var(--…)` Tokens in the SVG. Concurrent prepares of one key share one render, and failures stay in memory only.
- **Component registry.** `loadComponents` memoizes discovery per directory, and `serve` loads it once at startup. A new Component needs a restart of `serve`.
- **Highlighter.** Shiki loads once when `src/highlight/index.ts` is first imported.
- **Not cached.** Pages and the CSS and JSON routes are `no-store`. Bundled font files are served with `max-age=86400`.

## Embedding

`src/embed/` is the renderer for another program's page, such as an editor preview. The [Four Markdown Viewer](https://github.com/iamnumberfourrrr/vscode-markdown-viewer) VS Code extension bundles it. It runs in a browser under a strict CSP: no `node:` modules, WebAssembly or `eval`.

- `adhd/embed` exports `renderEmbedded(source)`, `splitEmbedded(source)`, `componentRanges(source)`, `slugify` and `componentNames`. Diagrams come out as `mermaid` code blocks for the host to draw, and Component scripts are not included.
- `adhd/embed.css` holds the `familiar` Theme and every Component's style, scoped to `.adhd-embed`. The host puts that class on an ancestor of an `.adhd-doc` container, with `data-mode="dark"` for dark Mode.
- `bun run embed` generates the Component list and the stylesheet. `test/embed.test.ts` fails while either is stale, or when a `node:` import reaches the bundle.

<x-callout kind="warning" title="The HTML is not sanitized">
A Doc may hold raw HTML, and it passes through. A host that opens files it doesn't trust must sanitize the output.
</x-callout>

## Where to go next

- [Themes](themes.md) for the Token contract and how to write a Theme.
- [Adding a Component](adding-a-component.md) for the `defineComponent` contract.
- [ADR 0001](adr/0001-build-time-rendering.md) for why nothing renders in the browser, and [ADR 0004](adr/0004-sketch-diagrams-without-excalidraw.md) for the diagram engine.
