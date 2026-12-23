---
title: CLI reference
order: 3
summary: Every adhd command with its usage, flags, defaults, output, exit codes and an example.
status: stable
---

# CLI reference

<x-tldr>
`adhd` has eleven commands: `init`, `serve`, `check`, `search`, `build`, `publish`, `promote`, `prune`, `components`, `skill` and `mcp`. Run `adhd <command> --help` for the summary and usage, and read on for the details below.
</x-tldr>

<x-callout kind="note" title="Exit codes">
Every command exits `0` on success. `1` means the work failed: check errors, a refused operation, a config error, or a missing Doc. `2` means the arguments were wrong, and the command prints the usage. `adhd`, `adhd help`, `adhd --help` and `-h` print the top-level help and exit `0`; `adhd --version` and `-v` print the version. An unknown command prints `adhd: unknown command "<name>"` and exits `2`.
</x-callout>

## init

Starts a project's docs: the project Collection folder and one starter Doc.

<x-command>
$ adhd init
</x-command>

It creates the project Collection folder if it is missing (`docs/` at the git root unless `.adhd.yaml` says otherwise; without a git root, `docs/` in the current directory) and prints `Created <folder>/`. It then writes `getting-started.md` there and prints `Wrote <path>`. The starter Doc has `status: draft`, a `tldr`, a `callout` and `steps` with the commands below, and passes `check`. If `getting-started.md` already exists, it prints `Kept <path> (it already exists)` and leaves the file alone: `init` never overwrites a file. Either way it ends by printing the next commands to run (`serve`, `check`, `components`, `build`) and exits `0`. Any argument prints `unknown argument <arg>` and exits `2`.

<x-command>
$ adhd init
Created docs/
Wrote docs/getting-started.md
</x-command>

## serve

Serves every Collection over HTTP with live reload.

<x-command>
$ adhd serve [--port <n>]
</x-command>

| Flag | Default | Meaning |
| --- | --- | --- |
| `--port <n>` | `serve.port` (`4321`) | Port to listen on. `0` picks a free port. Must be an integer from `0` to `65535`, otherwise `adhd serve: invalid port "<value>"` and exit `2`. |

It binds `127.0.0.1` and prints `adhd serve: http://localhost:<port>/` to stdout. Logs go to stderr. It runs until `SIGINT` or `SIGTERM`.

| Route | Serves |
| --- | --- |
| `/` | The index of every Doc. |
| `/<collection>/<path>.md` | A Page, for example `/scratch/hello.md`, in the same layout as a built site: the sidebar of its Collection, search, previous/next links and the "Edit this page" link. The top bar's Theme menu is the preview switcher; the pick is kept in an `adhd-theme` cookie, so every page, typed URL and new tab opens in it until you pick another. Accepts `?theme=<name>`, which wins over the cookie, and `?mode=light` or `?mode=dark`, and keeps them on the sidebar and previous/next links. |
| `/gallery` | The Gallery, with the pin form and a "Try it" link per Component. |
| `/playground` | The playground: pick a Component (`?component=<name>`), edit its markup, and see it render live under the Theme and Mode chosen at the top right. Problems show with their source lines, and the edit is kept in the URL, so a copied link reproduces it. |
| `POST /__adhd/render` | Body `{source, theme?, mode?}`. Renders the source as a Page without Chrome and returns `{page, diagnostics}`; the playground's preview uses it. |
| `POST /__adhd/pin` | Body `{theme, scope}`, where `scope` is `global` or `project`. Writes `theme:` into that scope's config file, keeping other keys and comments, and returns `{file}`. |
| `/__adhd/search/<collection>.js` | The Collection's search index, as a built site's `assets/search.js`. |
| `/__adhd/site.js` | The site script: the phone menu, search, the Mode toggle and keyboard scrolling of wide blocks. |
| `/__adhd/events` | Server-sent events that drive live reload. |

It watches every Collection recursively, the `themes/` folder, the config folders and `src/components/`. A Collection that does not exist yet is retried every 2 seconds. The scratch folder is created when it lies under `ADHD_HOME`.

A new Component folder, or an edit to a Component's `index.ts`, `style.css` or `client.js`, reloads the Components and the open Pages without a restart. Modules that `index.ts` imports are not re-read; restart `serve` after changing those. While a Component is invalid (half written, say), `serve` logs the problem to stderr and keeps the Components it had.

<x-command>
$ adhd serve --port 0
adhd serve: http://localhost:51578/
</x-command>

## check

Renders each Doc exactly as `serve` would, diagrams included, and reports every problem. It writes nothing.

<x-command>
$ adhd check [--source] [paths...]
</x-command>

With no arguments it checks every Collection, scratch included. Each argument is a file or a folder, and relative paths resolve against the current directory. A path that does not exist prints `adhd check: no such file or folder: <arg>` and exits `2`. Any other argument starting with `-` prints `unknown option <arg>` and exits `2`.

Each diagnostic prints to stdout as `file:line:col: severity: message [code]`. The summary prints to stderr:

<x-command>
$ adhd check docs/bad.md
docs/bad.md:2:1: error: Invalid status; use one of draft, review, stable, outdated [invalid-status]
docs/bad.md:7:1: error: <x-callout> prop "kind": Invalid enum value. Expected 'note' | 'tip' | 'warning' | 'danger', received 'loud' [invalid-prop]
docs/bad.md:9:1: error: Unknown component <x-nope>; run `adhd components` for the list [unknown-component]
docs/bad.md:11:4: error: style= is not allowed; the Theme owns all styling. Use a Component or a u-* utility class [style-attribute]
docs/bad.md:13:13: error: Broken link: missing.md does not exist [broken-link]
1 Doc(s) checked: 5 error(s), 0 warning(s) in 1 Doc(s)
</x-command>

The summary reads `N Doc(s) checked: E error(s), W warning(s)`, and adds ` in K Doc(s)` when there are errors. The command exits `1` if there is any error. Warnings alone exit `0`.

| Code | Meaning |
| --- | --- |
| `invalid-status` | `status` is not `draft`, `review`, `stable` or `outdated`. |
| `invalid-prop` | A Component prop fails its schema. |
| `unknown-component` | `<x-name>` is not a Component. |
| `style-attribute` | `style=` on an element. |
| `style-element` | A `<style>` element. |
| `unknown-class` | A class that is not a listed `u-*` utility. |
| `hardcoded-color` | A colour written in the Doc. |
| `unknown-theme` | A `theme:` name that does not exist. |
| `broken-link` | A relative `.md` link whose target is missing. |
| `malformed-tag`, `mismatched-tag`, `unclosed-tag`, `duplicate-attribute` | Raw HTML or Component tags that do not parse. |
| `frontmatter` | Frontmatter that is not closed, is not YAML, or is not a mapping. |
| `render-error` | A Component failed while rendering. |
| `theme` | A problem with the Theme. |

### Checking a Doc against its source

`--source` also compares each Doc with the project it lives in: the git work tree that holds the Doc's folder. A Doc in the scratch Collection, which lives outside the repo, is compared with the current project, the one its scratch folder is named after. Any other Doc outside a git work tree gets no extra checks. It reports three kinds of warning:

| Code | Meaning |
| --- | --- |
| `source-path` | A path that is not in the project: in inline code, in an `x-code` or `x-diff` `title`, or an `x-filetree` entry. |
| `source-line` | A `path:line` or `path:start-end` in inline code that runs past the end of the file, or an `x-code` with a `title` and `start` whose lines run past it. |
| `source-symbol` | A `name()`, `obj.name()` or `Class.name` in inline code whose last name appears nowhere in the project's code. |

A path is looked up from the project root and from the Doc's folder, among tracked and untracked files that git does not ignore, and then on disk. Inline code counts as a path when it ends in a known file extension (`.ts`, `.md`, `.json` and so on), or when it contains `/` and its first part exists in the project, so `text/html` is not a path. A bare file name such as `render.ts` matches a file of that name anywhere in the project, and a `path:line` reference with a bare name uses the longest such file.

To keep false alarms down, `--source` skips:

- fenced code blocks and `x-command`, so shell commands are never read as references
- URLs, paths starting with `~`, `$`, `@`, `-` or `/`, and anything with a space, a glob or a placeholder (`*`, `{}`, `<>`, `...`)
- a missing path that the project's non-Markdown files mention literally, such as `dist/index.js` in `package.json`
- names of JavaScript globals (`fetch()`, `JSON.parse`), and names shorter than three characters
- an `x-filetree` that shares no entry with the project, since it shows a layout that does not exist yet; when all of a tree's entries sit under one top folder that is not in the project, such as the project's own name, that folder is dropped first

Names are searched with `git grep -w`, outside `*.md` and `*.mdx` files. These are warnings, so `adhd check --source` still exits `0` when it finds only these. To fail a CI job on them, search the output for the codes:

<x-command>
$ adhd check --source docs | grep -E '\[source-(path|line|symbol)\]' && exit 1
</x-command>

## search

Finds which Docs, and which sections of them, already cover a question. Use it before writing a new Doc.

<x-command>
$ adhd search <query...> [--collection <name>] [--limit <n>]
</x-command>

| Argument or flag | Default | Meaning |
| --- | --- | --- |
| `<query...>` | required | Words to look for, case-insensitive. A section matches only when every word appears in the Doc title, the section heading or the section text. Without a query: `give a query` and exit `2`. |
| `--collection <name>` | every Collection, scratch included | Search one Collection. An unknown name prints `no Collection "<name>" (...)` and exits `2`. |
| `--limit <n>` | `10` | Most matches printed. Anything but a positive integer prints `invalid limit "<value>"` and exits `2`. |

Each Doc is rendered as `serve` renders it and split at its headings, so the text searched is what a reader sees, without Markdown or tag syntax. A word in the title scores 10, in the heading 5, and each of up to 5 uses in the text 1. Matches print best first, at most 3 sections per Doc. Each match is three lines: the path (relative to the current directory when inside it) with `#<heading id>` and the Collection, then `Title > Heading`, then a snippet around the first matching word. A match in the text before the first heading has no `#` and no `> Heading`.

<x-command>
$ adhd search exit codes --limit 2
docs/cli.md#search  (project)
  CLI reference > search
  …or the section text. Without a query: give a query and exit 2. --collection <name> every Collection, scratch included Search one Collection. An unknown…

docs/cli.md  (project)
  CLI reference
  …the summary and usage, and read on for the details below. Exit codes Every command exits 0 on success. 1 means the work failed: check errors, a refused…
</x-command>

With no match it prints `No Doc matches "<query>".` and exits `0`.

## build

Builds Collections or one Doc into static HTML, or with `--markdown` into plain Markdown that reads well on GitHub. It runs `check` first and writes nothing if there are any errors.

<x-command>
$ adhd build [<doc.md> | <collection>] [--out <path>] [--versions | --markdown]
</x-command>

| Argument or flag | Default | Meaning |
| --- | --- | --- |
| `<collection>` | every Collection except scratch | Builds a site into `<out>/<collection>/`: `index.html`, one `.html` per Doc, and `assets/`. Every page has a top bar with search, a Theme menu and the Mode toggle, a sidebar of the Collection's Docs (top-level Docs first, then a section per top-level folder, ordered by frontmatter `order` and then title; a folder's `index.md` names its section, opens it as its landing page and orders the folders by its `order`, otherwise the folder name is the title), the table of contents on the right on wide screens, and previous/next links. With `site.editUrl` set, each Doc's page ends with an "Edit this page" link. A reader's Theme choice applies across the site and is remembered in the browser (`localStorage`, per host), so it holds on reload, on return visits and in new tabs; each Theme's fonts load only when it is picked. Files in `assets/` (the shared stylesheet, one stylesheet for every Component the site uses, each Component's script, each Theme's stylesheet, the fonts, `site.js` and `search.js`) carry a hash of their content in the name, for example `assets/shared.3f9a1c2b.css`, so a host can cache them indefinitely and a rebuild that changes a file changes its name. |
| `<doc.md>` | none | Builds one self-contained `.html` file, with everything inlined. With `chrome.themes` set, it adds a Theme menu ([Configuration](config.md)). |
| `--out <path>` | `build.out` (`<root>/dist/adhd`) | Output folder for a Collection, or the output file for a Doc. A relative path resolves against the project root. |
| `--versions` | off | Builds each Collection once per version into `<out>/<collection>/<version>/`, with a version menu in the top bar: the working tree as `latest`, and every git tag, newest version first. `<out>/<collection>/index.html` redirects to `latest/`. Not for a single Doc. |
| `--markdown` | off | Writes plain GitHub-flavored Markdown instead of HTML: a Doc to `--out` (default `<build.out>/<name>.md`), Collections to `<out>/<collection>/` (default `<build.out>/markdown/<collection>/`) at the same paths as their Docs, with the Collection's other files copied so links and images still work. See [Docs on GitHub](#docs-on-github). |

Give at most one positional argument, otherwise `give one Doc or Collection` and exit `2`. A name that is neither a Doc nor a Collection prints `"<x>" is neither a Doc (.md file) nor a Collection (...)` and exits `2`. With no argument and no Collection folders, it prints `no Collection folders to build (scratch is never built in bulk)` and exits `2`. `--versions` with a Doc prints `--versions builds Collections, not a single Doc` and exits `2`.

If `check` finds errors, it prints them, writes nothing and prints `adhd build: N error(s) in M file(s); nothing written. Fix them (see \`adhd check\`) and build again.` It exits `1`.

It refuses to replace a non-empty folder that lacks the `.adhd-build` marker. A rebuild replaces only folders it marked.

With `--versions`, each tag's Collection folder is read with `git archive`, so only committed files count, and the current config and Components render it. A tag whose Docs have `check` errors, or that has no Docs in the folder, is skipped with `adhd build: skipped tag <tag>: …` on stderr. A `/` in a tag name becomes `-` in its folder name. Errors in the working tree stop the build as usual. Collections build one after another; the first that fails stops the run. The Collection folder must be in a git repository, otherwise `adhd build: --versions needs the Collection <name> (<path>) in a git repository` and exit `1`.

<x-command>
$ adhd build docs/hello.md --out /tmp/hello.html
adhd build: /tmp/hello.html
</x-command>

On success it prints `adhd build: <path>` to stderr and exits `0`.

### Docs on GitHub

GitHub, editors and other Markdown viewers don't know adhd's Components: they drop the tags, so titles, stats and other props disappear, and Markdown inside a tag can show as plain text. `--markdown` writes each Doc with every Component turned into Markdown GitHub understands:

| Component | Becomes |
| --- | --- |
| `callout`, `decision`, `finding` | A GitHub alert (`> [!NOTE]`, `> [!IMPORTANT]`, `> [!CAUTION]`…) with its title, status or severity |
| `tldr` | A quote starting **TL;DR:** |
| `diagram`, `component-map` | A ```` ```mermaid ```` block, which GitHub draws; a component map also lists each service |
| `stats`, `schema` | A table |
| `steps`, `checklist` | A task list; states GitHub lacks (in progress, blocked) become words |
| `chart`, `compare` | Their table, with the caption, unit or winner |
| `code`, `diff`, `command`, `filetree` | A fenced code block; code notes become a numbered list |
| `details` | `<details>` and `<summary>` |
| `tabs`, `cards`, `timeline`, `proscons`, `endpoint`, `badge` | Bold labels, lists and plain text |

Each file starts with an HTML comment naming its source, so nobody edits the copy. `--out` may not be inside the Collection, because the copy would then be built as Docs too. To keep a readable copy in the repo, build it into its own folder and commit it, for example in CI:

<x-command>
$ adhd build project --markdown --out docs-github
adhd build: docs-github/project
</x-command>

## publish

Builds a Collection or one Doc, then puts it at a link. Without `--yes` it only prints what it would do.

<x-command>
$ adhd publish [<collection> | <doc.md>] [--remote <name>] [--yes | -y]
</x-command>

| Argument or flag | Default | Meaning |
| --- | --- | --- |
| `<collection>` | `project` | Builds the site into `<build.out>/<collection>/` and publishes it on GitHub Pages. A Collection can be named or given as its folder. |
| `<doc.md>` | none | Builds the Doc into `<build.out>/<name>.html` and uploads it as a secret gist. |
| `--remote <name>` | `origin` | The git remote of the GitHub repository a site is published to. |
| `--yes`, `-y` | off | Do it. Without this flag nothing is built, pushed or created. |

A site goes to the `gh-pages` branch of the remote's repository. adhd checks the branch out into a temporary folder, replaces its whole content with the built site plus an empty `.nojekyll` file, commits on top of the branch's history and pushes with plain `git push`. It never force-pushes. When the branch already holds the same site, nothing is pushed. If the GitHub CLI (`gh`) is installed, adhd then turns on GitHub Pages for the repository from that branch when it is off. Without `gh`, turn it on once in the repository's Settings, under Pages. The link is `https://<owner>.github.io/<repo>/`, or `https://<owner>.github.io/` for a repository named `<owner>.github.io`.

A Doc goes to a secret gist through `gh gist create`, so it needs `gh`, logged in with `gh auth login`. A secret gist is unlisted, but anyone with the link can open it. GitHub shows a gist's HTML as source, so adhd also prints a `https://gistpreview.github.io/?<id>` link, a third-party viewer that renders the page.

The dry run prints the numbered steps and the link to stdout:

<x-command>
$ adhd publish
adhd publish: dry run, nothing done. With --yes it would:
  1. Build the project Collection into dist/adhd/project/
  2. Commit dist/adhd/project/ as the whole content of branch gh-pages of git@github.com:acme/widgets.git, on top of that branch's history if it exists, and push it: git push git@github.com:acme/widgets.git HEAD:gh-pages
  3. Turn on GitHub Pages for acme/widgets from branch gh-pages if it is off: gh api -X POST repos/acme/widgets/pages -f source[branch]=gh-pages -f source[path]=/
Link: https://acme.github.io/widgets/ (GitHub takes a minute or so to update it)
</x-command>

With `--yes` each step prints to stderr as it starts, and the link prints to stdout. A build with `check` errors stops before anything is pushed, prints the errors as `adhd build` does, and exits `1`. Publishing a site from a folder with no such remote, or a remote that is not on GitHub, prints the reason and exits `1`. A failed `git` or `gh` command prints its error and exits `1`. A target that is neither a Doc nor a Collection exits `2`.

## promote

Moves a Doc into another Collection.

<x-command>
$ adhd promote <doc> [collection]
</x-command>

`<doc>` is either a path to an existing file, relative to the current directory, or a name in the scratch Collection. A scratch name can be `notes/plan`, `notes/plan.md`, or a bare file name that is unique. An ambiguous name lists the candidates and fails. The collection defaults to `project`.

It refuses, with exit `1`, to overwrite an existing target file or asset, and to promote a Doc into the Collection it already lives in. Local non-`.md` assets move with the Doc. An asset that another Doc in the source Collection still links is copied instead, and stderr says `copied (still used by other Docs) asset ...`. A move that breaks a relative `.md` link prints a warning and `N .md link(s) broke in the move`, and still exits `0`.

<x-command>
$ adhd promote hello
docs/hello.md
</x-command>

The new path is printed on stdout. A missing Doc prints `adhd promote: no Doc "<name>": not a file, and not found in the scratch Collection (<path>)` and exits `1`.

## prune

Deletes Docs that have not been updated for a while.

<x-command>
$ adhd prune --older <age> [--collection scratch] [--dry-run] [--yes | -y] [--force]
</x-command>

| Flag | Default | Meaning |
| --- | --- | --- |
| `--older <age>` | required | A number followed by `m`, `h`, `d` or `w`: `90m`, `12h`, `30d`, `2w`. Anything else prints `invalid age` and exits `1`. |
| `--collection <name>` | `scratch` | Collection to prune. |
| `--dry-run` | off | List the stale Docs and delete nothing. |
| `--yes`, `-y` | off | Delete without the prompt. |
| `--force` | off | Required to prune the `project` Collection. Without it the command exits `1` before any listing. |

A Doc's age is the date of its last git commit, or its file's modification time when it has none. The list header goes to stderr, and each stale Doc prints as `YYYY-MM-DD  <absolute path>` on stdout. Without a `--yes` flag, a non-interactive run refuses with `refusing to delete without confirmation; pass --yes (or --dry-run to only list)` and exits `1`. On a terminal it asks `Delete these N Doc(s)? [y/N]`. Only `y` or `yes` deletes. Otherwise it prints `Nothing deleted.` and exits `1`. Empty folders left behind inside the Collection are removed too.

<x-command>
$ adhd prune --older 30d --dry-run
</x-command>

When nothing is stale it prints `No Docs in <name> (<path>) older than <age>.` and exits `0`.

## components

Lists the Components, or shows one.

<x-command>
$ adhd components [name]
</x-command>

With no argument it prints each Component's name and `useWhen`, then `Details: adhd components <name>`. With a name it prints the tag, `useWhen`, children, props and an example. The `x-` prefix is optional. An unknown name prints `Unknown component "<name>". Available: …` and exits `1`. More than one argument exits `2`.

<x-command>
$ adhd components callout
</x-command>

## skill

Regenerates `skill/SKILL.md` from the Recipes and the Components.

<x-command>
$ adhd skill [--stdout]
</x-command>

It prints `Wrote <path>` after writing the file. With `--stdout` it writes the same content to stdout and changes nothing. Any other argument prints `unknown argument <arg>` and exits `2`.

<x-callout kind="warning">
`adhd skill` without `--stdout` overwrites `skill/SKILL.md` and the `recipes/` folder beside it. Run it after changing a Recipe or a Component, and review the diff.
</x-callout>

## mcp

Runs a [Model Context Protocol](https://modelcontextprotocol.io) server on stdin and stdout, so an MCP client can use adhd without the skill or the CLI.

<x-command>
$ adhd mcp
</x-command>

An MCP client starts it; you do not run it by hand. It reads one JSON-RPC 2.0 message per line and answers `initialize`, `ping`, `tools/list` and `tools/call`. It runs until stdin closes, then exits `0`. Paths resolve against the directory it was started in, and the config is read on every call. Anything else the process logs goes to stderr. Any argument prints `unknown argument <arg>` and exits `2`.

| Tool | Arguments | Returns |
| --- | --- | --- |
| `adhd_check` | `source` (Markdown) or `path` (a `.md` file), exactly one | What `adhd check` prints for that Doc, one `file:line:col: severity: message [code]` line per problem, then `E error(s), W warning(s)`. Diagnostics for `source` name the file `source`. |
| `adhd_render` | `source` or `path`, and optional `out` | Builds one self-contained `.html` as `adhd build <doc.md>` does and returns its path. `out` defaults to `build.out/<name>.html` for a `path`, and to `doc.html` in a new temporary folder for `source`. On check errors it writes nothing and returns the errors with `isError: true`. |
| `adhd_components` | optional `name` | The text of `adhd components [name]`. An unknown name returns `isError: true`. |
| `adhd_search` | `query`, optional `collection` and `limit` | The text of `adhd search`. |

A `source` Doc has no location, so `adhd_check` skips its relative links, and `adhd_render` resolves them against the temporary folder. Give `path` for a Doc that links to other Docs or images. Bad arguments, such as both `source` and `path`, return an `isError: true` result naming the problem. An unknown tool is a JSON-RPC error `-32602`, and an unknown method `-32601`.

To register it with Claude Code for one project, run this in the project. It writes `.mcp.json`:

<x-command>
$ claude mcp add -s project adhd -- adhd mcp
</x-command>

Other MCP clients take the same server in their JSON config:

```json
{
  "mcpServers": {
    "adhd": { "command": "adhd", "args": ["mcp"] }
  }
}
```

Both need `adhd` on the `PATH`, as the [installer](getting-started.md#1-install) puts it.

## Related

- [Getting started](getting-started.md) walks through these commands in order.
- [Configuration](config.md) lists the keys that `serve`, `build`, `publish` and `prune` read.
- [GitHub Action](github-action.md) builds the docs on every pull request.
