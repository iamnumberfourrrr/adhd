---
title: Themes
order: 5
summary: How a Theme sets the look through Tokens, with the YAML file format, the Token list, the starter Themes and how a Page picks one.
status: stable
---

# Themes

<x-tldr>
A Theme is one YAML file that sets values for the semantic Tokens. Bundled Themes live in the package `themes/` folder, your own in `~/.adhd/themes/`, and a team's shared ones in the folders the `themeDirs` config key names. Components only name Tokens, so swapping the Theme restyles every Page without touching a Component.
</x-tldr>

## What a Theme owns

A Component never names a color, font size or spacing value. It refers to a Token such as `color-accent` or `space-4`, and the active Theme decides what that Token resolves to. This is the rule behind [ADR 0002](adr/0002-themes-are-tokens-only.md): the Theme is the only place a value is chosen.

## The Theme file

A Theme is a YAML file named after the Theme. The loader looks for `<name>.yaml` in `$ADHD_HOME/themes/` (`~/.adhd/themes/`) first, then in each `themeDirs` folder from the config, then in the package `themes/` folder. `extends` resolves the same way, so your Theme can extend a bundled one. The file has five keys:

<x-schema title="Theme file">
name: string — The Theme's name. It is the file name without `.yaml`.
extends?: string — Another Theme, yours or bundled. Its values are inherited; this file's values win.
primitives?: object — Named raw values, such as `plum-600`, that Tokens can point at. Keep them out of Components.
shared?: object — Token values that are the same in every Mode, such as fonts, spacing and radii.
modes?: object — Holds `light` and `dark`, each a map of Mode Tokens.
modes.light?: object — Mode Tokens used in light Mode.
modes.dark?: object — Mode Tokens used in dark Mode.
</x-schema>

Here is a complete custom Theme that extends `base`. It changes the accent and the heading font, and sets its own dark-mode colors:

<x-code lang="yaml" title="~/.adhd/themes/plum.yaml">
name: plum
extends: base
primitives:
  plum-50: "#fbf5ff"
  plum-300: "#d9a6f2"
  plum-600: "#8a2fa3"
  plum-700: "#6e2582"
  plum-950: "#2a0c35"
shared:
  font-heading: '"Source Serif 4", Georgia, serif'
  radius-md: 10px
modes:
  light:
    color-accent: plum-600
    color-accent-soft: plum-50
    color-link: plum-700
  dark:
    color-accent: plum-300
    color-accent-soft: plum-950
    color-link: plum-300
</x-code>

Values can name a primitive, as `plum-600` does above, or be a literal CSS value, as `10px` is.

## The Tokens

Every Theme must set the full Token list, either itself or through `extends`. There are 66 Tokens in two groups: 26 shared Tokens that do not change between Modes, and 40 Mode Tokens that every Mode sets.

| Group | Tokens | Scope |
| --- | --- | --- |
| Color | `color-bg`, `color-surface`, `color-surface-raised`, `color-surface-sunken`, `color-border`, `color-border-strong`, `color-text`, `color-heading`, `color-text-muted`, `color-text-subtle`, `color-accent`, `color-accent-fg`, `color-accent-soft`, `color-link` | Mode |
| Status | `status-info`, `status-success`, `status-warning`, `status-danger` and their `-soft` variants | Mode |
| Syntax | `syntax-keyword`, `syntax-string`, `syntax-number`, `syntax-comment`, `syntax-function`, `syntax-type`, `syntax-variable`, `syntax-constant`, `syntax-operator`, `syntax-punctuation` | Mode |
| Chart | `chart-1` to `chart-6` | Mode |
| Shadow | `shadow-sm`, `shadow-md` | Mode |
| Font | `font-body`, `font-heading`, `font-mono`, `font-weight-body`, `font-weight-heading` | Shared |
| Line | `line-height-body`, `line-height-heading` | Shared |
| Text | `text-xs` to `text-3xl` | Shared |
| Space | `space-1` to `space-6`, `space-8` | Shared |
| Radius | `radius-sm`, `radius-md`, `radius-lg` | Shared |
| Border | `border-width` | Shared |
| Measure | `measure` | Shared |

A Token that no Theme in the chain sets is an error. Loading a Theme that leaves `font-heading` unset fails with `shared.font-heading: missing Token (no Theme in <name> sets it)`, and the message names the file.

## The bundled Themes

adhd ships ten Themes. `base` is complete and every other Theme extends it; `familiar` (the default) is `base` with a three-line file. The other eight each set every Token themselves, from a palette drawn from one use scene.

| Theme | Made for | Type | Base size, leading | Measure | Corners |
| --- | --- | --- | --- | --- | --- |
| `base`, `familiar` | Anything; the look readers know from GitHub and Notion | System UI stack | 1rem, 1.6 | 72ch | 6px |
| `paper` | Editorial reading on warm off-white | Source Serif 4 | 1.125rem, 1.65 | 68ch | 6px |
| `swiss` | A strict grid, black and white with signal red | Inter | 1rem, 1.5 | 66ch | 2px |
| `terminal` | Dense technical notes, phosphor green on near-black | JetBrains Mono | 0.875rem, 1.45 | 80ch | square |
| `lamplight` | Reading at night: warm near-black, candle-amber ink, no blue at all | Literata | 1.125rem, 1.75 | 64ch | 8px |
| `blueprint` | Architecture docs as cyanotype: Prussian blue, pale-cyan lines, one safety amber | IBM Plex Sans and Mono | 0.9375rem, 1.55 | 72ch | 2px |
| `broadsheet` | A newspaper: ink on cool newsprint, heavy rules, one press red | Newsreader | 1.0625rem, 1.5 | 62ch | square |
| `riso` | A risograph zine: fluorescent pink and federal blue on cream, overprint charts | Space Grotesk headings, Inter body | 1rem, 1.6 | 66ch | 14px, 2px rules |
| `legible` | Accessibility first: AAA body text, colors that stay apart for red-green color-blind readers | Atkinson Hyperlegible Next and Mono | 1.1875rem, 1.75 | 64ch | 10px, 2px rules |

Every designed Theme is held to the same bar by `test/themes-starter.test.ts`: WCAG AA for text, headings, links and the accent used as text in both Modes, syntax colors at AA on code blocks, highlighted lines (`color-accent-soft`) and added and removed diff lines (`status-success-soft`, `status-danger-soft`), distinct syntax and chart colors, and its fonts bundled. `legible` must also reach 7:1 for body text and links.

## Picking a Theme

A Page's Theme is chosen in this order, and the first one that is set wins:

- The `?theme=` query parameter in the Gallery preview.
- The Doc's `theme` frontmatter.
- The `theme` key in the config file. Its default is `familiar`.

If the chosen Theme does not exist, the Page falls back to `familiar`, then to `base`. `adhd check` reports an unknown `theme` frontmatter value and lists the available Themes.

## Modes

Every Page has a light and a dark Mode. With no `data-mode` attribute, the reader's system setting decides. A `data-mode` attribute forces one: `light` or `dark`. The generated CSS sets the shared Tokens and the light values on `:root`, then applies the dark values under the `prefers-color-scheme: dark` media query and under `[data-mode="dark"]`.

<x-callout kind="note" title="Where your Themes go">
Put your Themes in `~/.adhd/themes/` (or `$ADHD_HOME/themes/`) so they work in every project and survive adhd updates. A Theme there with a bundled Theme's name replaces the bundled one. `adhd serve` watches both folders, so a new or edited Theme shows in the switcher and the Gallery on the next reload.
</x-callout>

## Brand kits: shared Theme folders

A team that wants every project and every agent on the same look keeps its Themes in one folder, for example a shared repo checked out next to the projects, and points the config at it:

<x-code lang="yaml" title=".adhd.yaml">
themeDirs:
  - ../brand-themes
theme: acme
</x-code>

`themeDirs` is a list of folders. Relative paths resolve against the folder of the config file that names them, and `~` expands. Put the key in a project's `.adhd.yaml` to share the kit through the repo, or in `$ADHD_HOME/config.yaml` to use it in every project. The search order is:

1. `$ADHD_HOME/themes/`, so one person can still override a Theme locally.
2. The project config's `themeDirs`, in list order.
3. The global config's `themeDirs`, in list order.
4. The bundled `themes/` folder.

The first folder with `<name>.yaml` wins, so a brand kit can replace a bundled Theme by reusing its name. A folder that does not exist is skipped. `adhd serve` watches every folder in the list, and a built site's Theme menu offers the kit's Themes beside the bundled ones. Only local folders are supported; to share a kit from a git repository, clone it and name the clone's folder.

## Adding a Theme

1. Create `~/.adhd/themes/<name>.yaml` with `name: <name>` and `extends:` the Theme closest to the look you want, such as `paper`.
2. Override only the Tokens you change, in `shared` for values that are the same in every Mode, and in `modes` for colors.
3. Preview it in the Gallery (`/gallery?theme=<name>`) and pin it there, or set `theme: <name>` in a Doc's frontmatter or a config file, then run `adhd check`.

<x-callout kind="warning" title="Contrast is not checked for custom Themes">
`test/themes-starter.test.ts` checks the starter Themes for WCAG AA contrast and chart readability. adhd does not check a custom Theme's contrast, so test your text and background pairs before you ship one.
</x-callout>

To contribute a Theme to the bundled set, see [Theme gallery and contributing](theme-gallery.md).
