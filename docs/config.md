---
title: Configuration
order: 4
summary: The config cascade, every config key with its type and default, Doc frontmatter keys, Collections and where scratch Docs live.
status: stable
---

# Configuration

<x-tldr>
Settings come from four layers: a Doc's frontmatter, the nearest project `.adhd.yaml`, the global `$ADHD_HOME/config.yaml`, and built-in defaults. Unknown keys are errors. Only `theme`, `chrome` and `diagrams` can be set per Doc.
</x-tldr>

## The cascade

Each setting takes the first value found in this order:

1. **Doc frontmatter**: `theme`, `chrome` and `diagrams`, for that Doc only.
2. **Project config**: the nearest `.adhd.yaml`, searched from the current directory up to the git root.
3. **Global config**: `$ADHD_HOME/config.yaml`.
4. **Defaults**: the values in the table below.

Collections are the exception. They merge by name across layers: a layer that names an existing Collection overrides it, and a new name is appended. `themeDirs` lists add up across layers too: the project's folders are searched before the global config's.

A relative `collections.path` or `themeDirs` entry resolves against the folder of the config file that declares it. `~` expands to your home folder. A config error prints `<file>: <message>` and exits `1`.

<x-callout kind="note">
Frontmatter overrides only `theme`, `chrome` and `diagrams`. Setting `serve`, `build`, `site` or `collections` in a Doc has no effect.
</x-callout>

## Config keys

<x-schema title="Config keys (.adhd.yaml or $ADHD_HOME/config.yaml)">
theme: string — Theme name. Default `familiar`. The bundled Themes are base, familiar, paper, swiss, terminal, lamplight, blueprint, broadsheet, riso and legible; your own go in `$ADHD_HOME/themes/`.
themeDirs: list of strings — Shared Theme folders, such as a team's brand kit. They are searched after `$ADHD_HOME/themes/` and before the bundled Themes, in list order. Relative paths resolve against the config file's folder. Default empty.
chrome: object — Chrome shown around a Page.
chrome.header: boolean — Show the header with the title, Status and date. Default `true`.
chrome.toc: boolean or object — Table of contents. `false` hides it; `true` or an object enables it.
chrome.toc.enabled: boolean — Default `true`.
chrome.toc.minHeadings: integer — Show the table of contents only with at least this many headings. Default `3`, minimum `0`.
chrome.toggles: boolean — Show the Mode toggle, and in `serve` the Theme switcher. Default `true`.
chrome.textWidth: measure or wide — `measure` keeps text at the Theme's reading width, with figures, tables and code extending beside it. `wide` gives the text the full width (the measure plus 20rem), so everything shares one edge. Default `measure`.
chrome.mode: auto, light or dark — The Mode a Page opens in. `auto` follows the reader's system setting; `light` or `dark` opens every reader in that Mode. A reader who flips the Mode toggle keeps their own choice. Default `auto`.
chrome.credit: boolean — Show a small "Made with adhd" line at the end of every page `adhd build` writes, sites and single files alike. `adhd serve` never shows it. Default `true`.
chrome.themes: list of strings — Theme names a single-file build (`adhd build <doc.md>`) offers in a Theme menu next to the Mode toggle, which shows even with `chrome.toggles` off. The Doc's own Theme is added first if the list leaves it out. Default empty: no menu. A name that is not a Theme fails the build. Built sites and `serve` ignore it; they have their own Theme menus.
diagrams: sketch or mermaid — Renderer for diagrams. Default `sketch`.
collections: list — Each item has `name` and `path`.
collections[].name: string — Lowercase letters, digits, `-` and `_`, starting with a letter or digit. Names compare case-insensitively.
collections[].path: string — Folder of Docs. Relative paths resolve against the config file.
serve: object — Settings for `adhd serve`.
serve.port: integer — Port from `0` to `65535`. Default `4321`. `0` picks a free port.
build: object — Settings for `adhd build`.
build.out: string — Output folder. Relative paths resolve against the project root. Default `<project root>/dist/adhd`.
site: object — Settings for site Pages: built Collections and Doc Pages in `serve`.
site.editUrl: string — URL of the "Edit this page" link at the end of each Doc's page. `{path}` is replaced with the Doc's path from the project root, for example `https://github.com/org/repo/edit/main/{path}` gives `…/edit/main/docs/cli.md`. Must contain `{path}`. Unset by default, which shows no link. Docs outside the project root, and the older versions of `adhd build --versions`, get no link.
</x-schema>

Every object is strict: an unknown key is an error that names the file and key, so a typo fails loudly. An example project config:

<x-code lang="yaml" title=".adhd.yaml">
theme: paper
chrome:
  toc:
    minHeadings: 5
diagrams: mermaid
collections:
  - name: decisions
    path: ./docs/adr
serve:
  port: 4400
site:
  editUrl: https://github.com/org/repo/edit/main/{path}
</x-code>

### Theme menu in a single file

`chrome.themes` puts each listed Theme's Tokens into the file, a few KB per Theme, and switches between them in the browser. Only the Doc's own Theme embeds its fonts, subset to the Doc's text. The other Themes fall back to the system fonts named later in their font stacks, so they keep their colours, sizes and spacing but not their exact typefaces. A reader's choice is stored in the browser, like the Mode toggle's, and applied again on later visits when the file offers that Theme.

<x-code lang="yaml" title="Doc frontmatter">
chrome:
  themes: [paper, swiss, lamplight]
</x-code>

## Doc frontmatter

A Doc starts with a YAML mapping between `---` lines. It must close with `---` or `...`. Keys not listed here are kept, but adhd ignores them. A key that fails validation is dropped and the rest are kept.

<x-schema title="Frontmatter keys">
title: string — The Doc's name in the index, the sidebar, search and the browser tab. Required by convention; without it the first `#` heading is used. A leading `#` heading is always the title shown on the Page, so the two may differ.
order: number — Position in a site's sidebar and in previous/next. Lower comes first; Docs without one follow, sorted by title. On a folder's `index.md`, it also orders that folder's section among the other folders.
summary: string — One sentence shown on the index.
status: draft, review, stable or outdated — Shown as a badge in the header and on the index. Any other value is a `invalid-status` error.
theme: string — Theme for this Doc, overriding the config cascade.
chrome: object — Same shape as the `chrome` config key, for this Doc.
diagrams: sketch or mermaid — Diagram renderer for this Doc.
</x-schema>

<x-callout kind="warning">
A frontmatter block that is not closed, is not YAML, or is not a mapping produces a `frontmatter` error, and `adhd check` fails.
</x-callout>

## Collections and scratch

A Collection is a named folder of Docs. Two exist by default:

| Collection | Path | Use |
| --- | --- | --- |
| `project` | `<root>/docs` | Committed Docs for the repo. |
| `scratch` | `$ADHD_HOME/scratch/<project>/` | Throwaway Docs outside the repo. |

The project name is the basename of the git root, or the root's folder name when the repo has none. Adding a Collection in config puts its Docs on the index and in `serve` and `check`. `build` builds every Collection except scratch.

## ADHD_HOME

`ADHD_HOME` names the adhd home folder. It is read on every command, so you can set it per shell or per run. It defaults to `~/.adhd`. It holds:

| Path | Contents |
| --- | --- |
| `config.yaml` | Global config. |
| `scratch/<project>/` | Scratch Docs. |
| `themes/` | Your own Themes; see [Themes](themes.md). |
| `cache/diagrams/<key>.svg` | Rendered diagrams. The key covers the diagram source, the `diagrams` setting and the Mermaid, plugin and renderer versions. It has no Theme or Mode, because one SVG recolors through the Theme's Tokens. |

Set `ADHD_HOME` to a temporary folder to keep a run from touching your real home:

<x-command>
$ ADHD_HOME=$(mktemp -d) adhd check
</x-command>

## Related

- [CLI reference](cli.md) lists the commands that read these settings.
- [Getting started](getting-started.md) shows how the Gallery writes `theme:` into the config.
