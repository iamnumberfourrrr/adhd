---
title: Theme gallery and contributing
order: 5.5
summary: The bundled Themes with one line each, how to preview any Theme in the Gallery, and how to contribute a Theme to adhd.
status: stable
---

# Theme gallery and contributing

<x-tldr>
adhd ships ten Themes. Preview any of them, or your own, with `adhd serve` at `/gallery`. To contribute a Theme, add one YAML file to `themes/` that extends `base`, sets every Token itself, uses only bundled fonts and passes `test/themes-starter.test.ts`.
</x-tldr>

## The bundled Themes

Each file in the package `themes/` folder opens with a comment naming the scene it was designed for. The one-line versions:

| Theme | What it is |
| --- | --- |
| `base` | The neutral root: complete, GitHub- and Notion-like, system font stacks. Every other Theme extends it. |
| `familiar` | The default: `base` under another name, the look most readers already know. |
| `paper` | Editorial serif on warm off-white, generous measure, soft shadows, a muted clay accent. |
| `swiss` | Neutral grotesk on an 8px grid, black and white with one signal red, minimal radius. |
| `terminal` | Monospace everywhere, dense spacing, phosphor green and amber, square corners. Dark-first. |
| `lamplight` | Night reading: a warm near-black page, candle-amber ink, Literata, no blue anywhere. Dark-first. |
| `blueprint` | Cyanotype for architecture docs: Prussian blue, pale-cyan linework, IBM Plex, one safety amber. Dark-first. |
| `broadsheet` | The newspaper: Newsreader serif, ink on cool newsprint, one press red, heavy column rules. |
| `riso` | A risograph zine: fluorescent pink and federal blue on cream, overprint chart colors, chunky corners. |
| `legible` | Accessibility first: Atkinson Hyperlegible, AAA body text and links, Okabe-Ito status and chart colors. |

[Themes](themes.md#the-bundled-themes) lists each one's type, base size, measure and corners.

## Preview a Theme

1. Run `adhd serve` in any project. It finds Themes in `$ADHD_HOME/themes/`, in the `themeDirs` folders from the config, and in the bundled `themes/` folder.
2. Open `http://localhost:4321/gallery`. It renders every Component once. Pick a Theme in the switcher at the top right, or open `/gallery?theme=<name>` directly, and flip the Mode toggle to see the other Mode.
3. Try it on real Docs: any Page accepts `?theme=<name>` and `?mode=light` or `?mode=dark`. Saving a Theme file reloads the open Page. Pin the Theme from the Gallery's form to write `theme: <name>` into the global or project config.

## Contribute a Theme

A contributed Theme is one file, `themes/<name>.yaml`, in the adhd repository. It uses the [Theme file format](themes.md#the-theme-file). Start the file with a comment that names the scene the Theme is for; that line becomes its row in the table above.

`test/themes-starter.test.ts` treats every bundled Theme that extends `base` and has its own `primitives` as a designed Theme, so it picks up the new file without a list to edit. A designed Theme must pass all of these:

| Check | What it needs |
| --- | --- |
| Name and parent | `name` equals the file name, and `extends: base`. |
| Shared Tokens | Every shared Token set in the Theme's own `shared` block, none empty, no unknown keys. |
| Mode Tokens | Every Mode Token set in both `modes.light` and `modes.dark`. Every `color-`, `status-`, `syntax-` and `chart-` value names one of the Theme's own primitives, and that primitive is a `#rrggbb` hex color. |
| Text contrast | At least 4.5:1 in both Modes for `color-text`, `color-text-muted` and `color-link` on `color-bg` and `color-surface`; `color-text-subtle` on `color-bg`, `color-surface` and `color-surface-sunken`; `color-accent-fg` on `color-accent`; and `color-accent` on `color-bg`, `color-surface` and `color-accent-soft`. |
| Syntax colors | Every `syntax-` Token at least 4.5:1 on `color-bg`, `color-surface` and `color-surface-sunken`, and no two the same. |
| Chart colors | Every `chart-` Token at least 3:1 on `color-bg` and `color-surface`, and no two the same. |
| Fonts | The first family in `font-body`, `font-heading` and `font-mono` is a bundled font, listed in `assets/fonts/fonts.yaml`. |

A Theme that needs a font adhd does not ship also adds it: a folder `assets/fonts/<slug>/` with the `woff2` files and the licence file, and an entry in `fonts.yaml` with `family`, `slug`, `license` (`OFL-1.1` or `Apache-2.0`), `licenseFile`, an `https://` `source` and the `files`. The same test checks those.

<x-callout kind="note" title="Inheriting is not enough">
A custom Theme in `$ADHD_HOME/themes/` may set only the Tokens it changes and inherit the rest. A bundled designed Theme may not: the starter test compares each block's keys with the full Token list, so `shared` and both `modes` must set every Token in the file itself.
</x-callout>

Before you open a pull request:

<x-command>
$ bun test test/themes-starter.test.ts test/themes.test.ts
$ bun src/cli/main.ts check docs
</x-command>

Then add the Theme to the bundled Themes table in [Themes](themes.md#the-bundled-themes), to the table on this page, and to the `theme` key's list in [Configuration](config.md#config-keys). Check both Modes of the Gallery by eye: the tests measure contrast, not whether the Theme looks right.

## Share a Theme without contributing it

A team Theme that should not ship with adhd can live in a shared folder that every project's config names with `themeDirs`. See [Brand kits](themes.md#brand-kits-shared-theme-folders).
