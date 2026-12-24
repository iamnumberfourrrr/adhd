---
title: Adding a Component
order: 6
summary: How to add a Component as one folder under src/components with a defineComponent call, an optional style and client script, and the checks that run on it.
status: stable
---

# Adding a Component

<x-tldr>
A Component is one folder in `src/components/` with an `index.ts` that default-exports a `defineComponent` call. adhd finds it by folder name, validates its props with zod, and renders it wherever a Doc writes the tag.
</x-tldr>

## Where it lives

<x-filetree title="A Component folder">
src/
  component.ts       # defineComponent and its types
  registry.ts        # loadComponents, the discovery loader
  components/
    callout/
      index.ts       # the definition: props, children, render
      style.css      # optional; the Component's own styles
      client.js      # only when interactive: true
</x-filetree>

There is no registration list. `loadComponents` reads every folder under `src/components/` that has an `index.ts`, in sorted order.

## The definition

The Component below is `callout`, quoted in full. Its props are validated with zod before `render` runs, and its children are rendered as Markdown.

<x-code lang="ts" title="src/components/callout/index.ts" start="1" numbers highlight="7-14">
import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";

const TITLES = { note: "Note", tip: "Tip", warning: "Warning", danger: "Danger" } as const;

export default defineComponent({
  name: "callout",
  useWhen: "Draw attention to a caveat, tip or risk the reader must not miss.",
  props: z.object({
    kind: z.enum(["note", "tip", "warning", "danger"]).default("note"),
    title: z.string().optional(),
  }),
  children: "markdown",
  interactive: false,
  example: `<x-callout kind="warning" title="Logs everyone out">
Rotating the signing key invalidates every session. Schedule it **outside** business hours.
</x-callout>`,
  render: ({ props, children }) => html`<aside class="x-callout x-callout--${props.kind}" role="note">
<div class="x-callout-title">${props.title ?? TITLES[props.kind]}</div>
<div class="x-callout-body">${children}</div>
</aside>`,
});
</x-code>

The fields of `ComponentDefinition` are fixed by `src/component.ts`:

- `name` must equal the folder name. `discover` throws if they differ.
- `useWhen` is one sentence telling an agent when to reach for the Component. It is shown in the Component listing.
- `props` is a zod object. Attributes arrive as strings, or as `true` when bare. Unknown attributes are rejected.
- `children` is `"markdown"` to receive rendered Markdown, or `"raw"` to receive the source text untouched.
- `interactive` must be `true` exactly when a `client.js` file exists. Discovery throws if the two disagree.
- `example` is a complete, valid usage. `test/components.test.ts` runs every example through `checkSource` and fails on any diagnostic.
- `wide` is optional. Set it for content that gains from width, such as maps, diagrams, charts, tables and code. On a Page, a wide Component's root element (which must carry the class `x-<name>`) extends past the prose measure into the free space beside it, while prose keeps its measure. Leave it unset for prose-like Components.
- `prepare` is optional async work that runs before `render`, such as rendering a diagram into the cache. It must not throw. Record the failure and let `render` report it.
- `render` returns HTML built with the `html` tag, so interpolated values are escaped.
- `markdown` is optional but every bundled Component has one. It returns the Component as plain GitHub-flavored Markdown for `adhd build --markdown`: keep every fact a reader needs (titles, values, status) and drop only the look. It gets `children` as Markdown, or as source text for raw Components, and `ctx.items`, the child Components with their props, for containers that rebuild them as a table or list. Helpers such as `alert`, `table`, `fence` and `listItem` are in `src/doc/gfm.ts`. `test/gfm.test.ts` checks that every example converts with no `x-` tag left.

## Styles and scripts

A Component's `style.css` is inlined into the Pages that use it. Write it against the semantic Tokens only: a raw color such as `#fff` or `rgb(0 0 0)` fails the style lint in `test/style-lint.test.ts`, and so does a `var(--x)` that is not a semantic Token. Colors come from the Theme, as described in [Themes](themes.md).

A `client.js` file is inlined once per Page that uses the Component. Use it only for behavior the Page needs at runtime; markup and styling stay in `render` and `style.css`.

<x-callout kind="warning" title="A new Component needs serve restarted">
`adhd check` loads the registry on every run, so a new Component works there at once. `adhd serve` loads the registry once at startup, so restart it before a new Component appears in a live preview.
</x-callout>

<x-callout kind="tip" title="Run the example before you wire the Component in">
The example is the first thing `test/components.test.ts` checks. Write it as a real Doc snippet, and it doubles as the Component's documentation in the Gallery.
</x-callout>

## Finish

<x-command>
$ bun src/cli/main.ts skill
Wrote skill/SKILL.md
$ bun run embed
Wrote src/embed/components.ts
Wrote src/embed/style.css
$ bun test test/components.test.ts test/style-lint.test.ts test/skill.test.ts test/embed.test.ts
</x-command>

`adhd skill` adds the Component's `useWhen` to the catalog in `skill/SKILL.md`, which is how agents learn it exists. `test/skill.test.ts` fails while that file is stale. `bun run embed` does the same for the [embedded renderer](architecture.md#embedding), whose Component list and styles are generated; run it after any change to a Component's CSS too. A Component must not import `node:` modules, because it also runs in a browser. The other two tests check the example and the CSS. The Gallery picks the Component up on its own, after a `serve` restart.
