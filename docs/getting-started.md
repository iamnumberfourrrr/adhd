---
title: Getting started
order: 1
summary: Install adhd, write a first scratch Doc, check it, view the Page, pin a Theme, promote the Doc to the project and build the site.
status: stable
---

# Getting started

<x-tldr>
Install once with the one-line installer, keep `adhd serve` running, and write Docs as Markdown into the scratch Collection. Run `adhd check` until it exits 0, open the Page, then `promote` what is worth keeping and `build` it. About 10 minutes.
</x-tldr>

<x-callout kind="note" title="Words used here">
A **Doc** is the Markdown file you write, a **Page** is what the browser shows, and a **Collection** is a named folder of Docs: `scratch` (throwaway, outside the repo) and `project` (`./docs`, committed). See the [CLI reference](cli.md) for every command and [Configuration](config.md) for where things live.
</x-callout>

## Before you start

- [Bun](https://bun.sh), or [Node.js](https://nodejs.org) 22.18 or newer with npm. adhd's `adhd` bin is `src/cli/main.ts`, which both run directly.
- A git project to write about. adhd names the project after its git root's folder, and that name picks your scratch folder.

## 1. Install

<x-command>
$ curl -fsSL https://raw.githubusercontent.com/iamnumberfourrrr/adhd/main/install.sh | sh
adhd: downloading iamnumberfourrrr/adhd@main
adhd: installing dependencies with bun
adhd: linked the agent skill: /Users/you/.agents/skills/adhd
adhd: installed adhd (bun) in /Users/you/.adhd/app
adhd: run: adhd serve
</x-command>

The installer downloads adhd into `~/.adhd/app`, installs its dependencies with Bun if it is on your `PATH` and with npm otherwise, writes an `adhd` command to `~/.local/bin`, and symlinks `skill/` to `~/.agents/skills/adhd` so agents can find the skill. Re-run it to update; a failed update leaves the old install in place. If `~/.local/bin` is not on your `PATH`, it says how to add it.

| Variable | Effect |
| --- | --- |
| `ADHD_RUNTIME` | `bun` or `node`. Default: `bun` when it is installed, else `node`. |
| `ADHD_REF` | Branch or tag to install. Default: `main`. |
| `ADHD_INSTALL_DIR` | Where adhd's files go. Default: `~/.adhd/app`. |
| `ADHD_BIN_DIR` | Where the `adhd` command goes. Default: `~/.local/bin`. |
| `AGENTS_SKILLS_DIR` | Where the skill is linked. Default: `~/.agents/skills`. |
| `ADHD_SOURCE` | A local checkout to install from instead of downloading. |

Pass a variable to `sh`, not to `curl`: `curl -fsSL … \| ADHD_RUNTIME=node sh`. To uninstall, delete `~/.adhd/app`, `~/.local/bin/adhd` and `~/.agents/skills/adhd`.

### From a checkout

If you work on adhd itself, `scripts/install.ts` links your checkout instead: it runs `bun link` so `adhd` is on your `PATH`, then symlinks `skill/` to `~/.agents/skills/adhd`.

<x-command cwd="~/repo/adhd">
$ bun install
$ bun scripts/install.ts
Linked /Users/you/.agents/skills/adhd -> /Users/you/repo/adhd/skill
</x-command>

The script prints the `bun link` output first, then the `Linked` line. It is safe to re-run: a symlink that already points at `skill/` is left alone, and a stale one is replaced.

| Flag or variable | Effect |
| --- | --- |
| `--no-bun-link` | Skip `bun link`; only create the skill symlink. |
| `AGENTS_SKILLS_DIR` | Folder to link into instead of `~/.agents/skills`. A leading `~` is expanded. |

It exits `2` on an unknown argument, and `1` if `bun link` fails or if `<skills dir>/adhd` exists and is not a symlink. In that case move it away and re-run.

Confirm the bin works:

<x-command>
$ adhd --help
adhd (Agent Docs, Human Design): write Docs as Markdown + Components, rendered to themed Pages.

Usage: adhd <command> [args]

Commands:
  build       Build a Doc into one self-contained .html, or Collections into static sites; fails on check errors.
  check       Check Docs for unknown Components, bad props, styling in raw HTML, invalid Status and broken links.
  components  List Components, or show one Component's props and example.
  init        Start the project's docs: create the project Collection folder with a starter Doc; never overwrites a file.
  mcp         Run an MCP server on stdio with the tools adhd_check, adhd_render, adhd_components and adhd_search.
  promote     Move a Doc (a path, or a name in the scratch Collection) into another Collection, default project.
  prune       Delete Docs not updated within an age (scratch Collection by default), after confirmation.
  search      Search the Docs of every Collection (titles, headings, text) for which Doc already covers a question.
  serve       Serve every Collection with live reload; the index at / lists all Docs.
  skill       Regenerate skill/SKILL.md from the Recipes and Components.

Run `adhd <command> --help` for details.
</x-command>

## 2. Start the server

Run this from inside your project, in its own terminal, and leave it running.

<x-command cwd="~/repo/my-project">
$ adhd serve
adhd serve: http://localhost:4321/
</x-command>

It serves every Collection with live reload and watches Docs, Themes and config files, so a saved edit refreshes the open Page. It binds to `127.0.0.1` only. Port `4321` is the default (`serve.port`); pass `--port <n>` to change it, or `--port 0` to take a free one. The URL it prints is the one to use.

<x-callout kind="tip">
`adhd serve` creates the scratch folder if it is missing, so you can start it before writing anything.
</x-callout>

## 3. Write a scratch Doc

Scratch Docs live in `~/.adhd/scratch/<project>/`, where `<project>` is the folder name of your git root. Setting `ADHD_HOME` moves `~/.adhd`. Create `hello.md` there:

<x-code lang="markdown" title="~/.adhd/scratch/my-project/hello.md">
---
title: Hello adhd
summary: My first scratch Doc.
---

# Hello adhd

<x-tldr>
Docs are Markdown plus Components. The Theme does the styling.
</x-tldr>

<x-callout kind="tip">
Run `adhd components` to list every Component.
</x-callout>
</x-code>

Use a Component only after `adhd components <name>` has shown you its props. To start from a skeleton, copy the Recipe that matches your Doc from the `recipes/` folder of this repo (for example `runbook.md` or `plan.md`) and replace its content; the Doc you end up with is an ordinary Doc.

## 4. Check it

`check` finds unknown Components, bad props, styling in raw HTML, an invalid `status` and broken relative `.md` links. With no arguments it checks every Collection.

<x-command>
$ adhd check ~/.adhd/scratch/my-project/hello.md
1 Doc(s) checked: 0 error(s), 0 warning(s)
</x-command>

Each problem prints as `file:line:col: error: message [code]` and the command exits `1`. Fix them all and re-run until it exits `0`; the [CLI reference](cli.md#check) lists the codes.

## 5. Open the Page

A Doc's URL is `/<collection>/<path>`, so the scratch Doc above is at:

<x-command>
$ open http://localhost:4321/scratch/hello.md
</x-command>

`open` is the macOS command; elsewhere paste the URL into a browser. The index at `http://localhost:4321/` lists every Doc with its title, summary, Status and date. A Page follows your system's light or dark setting, and the Mode toggle in its Chrome overrides it.

## 6. Pin a Theme in the Gallery

The Gallery shows every Component once, so you can judge a Theme before choosing it. Open `http://localhost:4321/gallery`, switch Themes and Modes, then use the pin form.

| Choice in the pin form | Writes `theme:` into |
| --- | --- |
| this project | the nearest `.adhd.yaml` up to the git root, or a new one at the project root |
| every project | `$ADHD_HOME/config.yaml` (`~/.adhd/config.yaml`) |

The form shows the exact file next to each choice. Existing keys and comments in that file are kept. The change applies at once, because `serve` re-reads config on every request.

<x-command>
$ cat .adhd.yaml
theme: paper
</x-command>

The bundled Themes are `base`, `familiar` (the default), `paper`, `swiss`, `terminal`, `lamplight`, `blueprint`, `broadsheet`, `riso` and `legible`; the [Themes](themes.md) page says what each is made for. A Doc can still override the choice with `theme:` in its own frontmatter.

To try a Component with your own content, open `http://localhost:4321/playground`: pick a Component, edit its markup, and the preview renders it under the Theme and Mode you choose, with any problems listed by line. Every Gallery entry has a "Try it" link that opens it there.

## 7. Promote it to the project

Scratch is for throwaway work. A Doc that should live with the code moves into `./docs`:

<x-command>
$ adhd promote hello
docs/hello.md
</x-command>

`promote` takes a path or, for scratch Docs, a bare name. It moves the Doc, plus any local files it links to, into the `project` Collection, keeps its folder layout, and prints the new path. It refuses to overwrite an existing file. If a relative `.md` link broke in the move, it says so on stderr; promote those Docs too or fix the links. Add `status: draft` (or `review`, `stable`, `outdated`) to the frontmatter of Docs that live in the project.

## 8. Build the site

`build` turns Collections into static sites and refuses to write anything while any Doc has check errors.

<x-command>
$ adhd build
adhd build: dist/adhd/project/index.html
</x-command>

With no argument it builds every Collection except scratch into `dist/adhd/<collection>/` (`build.out` changes the base). For a single Doc, pass its path to get one self-contained `.html` with everything inlined:

<x-command>
$ adhd build docs/hello.md --out /tmp/hello.html
adhd build: /tmp/hello.html
</x-command>

The built folder holds `index.html`, one `.html` per Doc, and shared `assets/`. Every page has a sidebar of all the Docs, search, previous/next links and a Theme menu for the reader; `order: 1` in a Doc's frontmatter puts it first in the sidebar. `adhd build` marks its folders, so a rebuild replaces its own output but refuses to overwrite a folder it did not write.

<x-callout kind="note" title="Clean up scratch later">
Scratch Docs pile up. `adhd prune --older 30d --dry-run` lists the ones that have not changed in 30 days; see [prune](cli.md#prune).
</x-callout>

## Where next

- [CLI reference](cli.md): every command, flag, default and exit code.
- [Configuration](config.md): the config cascade, every key, and Doc frontmatter.
- [Using adhd with an agent](using-with-an-agent.md): asking for Docs, steering them and keeping what you like.
