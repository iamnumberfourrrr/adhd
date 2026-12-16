---
title: CLI reference
order: 3
summary: Every adhd command with its usage, flags, defaults, output, exit codes and an example.
status: stable
---

# CLI reference

<x-tldr>
`adhd` has seven commands: `serve`, `check`, `build`, `promote`, `prune`, `components` and `skill`. Run `adhd <command> --help` for the summary and usage, and read on for the details below.
</x-tldr>

<x-callout kind="note" title="Exit codes">
Every command exits `0` on success. `1` means the work failed: check errors, a refused operation, a config error, or a missing Doc. `2` means the arguments were wrong, and the command prints the usage. `adhd`, `adhd help`, `adhd --help` and `-h` print the top-level help and exit `0`. An unknown command prints `adhd: unknown command "<name>"` and exits `2`.
</x-callout>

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
| `/<collection>/<path>.md` | A Page, for example `/scratch/hello.md`. Accepts `?theme=<name>` and `?mode=light` or `?mode=dark`. |
| `/gallery` | The Gallery, with the pin form and a "Try it" link per Component. |
| `/playground` | The playground: pick a Component (`?component=<name>`), edit its markup, and see it render live under the Theme and Mode chosen at the top right. Problems show with their source lines, and the edit is kept in the URL, so a copied link reproduces it. |
| `POST /__adhd/render` | Body `{source, theme?, mode?}`. Renders the source as a Page without Chrome and returns `{page, diagnostics}`; the playground's preview uses it. |
| `POST /__adhd/pin` | Body `{theme, scope}`, where `scope` is `global` or `project`. Writes `theme:` into that scope's config file, keeping other keys and comments, and returns `{file}`. |
| `/__adhd/events` | Server-sent events that drive live reload. |

It watches every Collection recursively, the `themes/` folder and the config folders. A Collection that does not exist yet is retried every 2 seconds. The scratch folder is created when it lies under `ADHD_HOME`.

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

`--source` also compares each Doc with the project it lives in: the git work tree that holds the Doc's folder. A Doc outside a git work tree gets no extra checks. It reports three kinds of warning:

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

## build

Builds Collections or one Doc into static HTML. It runs `check` first and writes nothing if there are any errors.

<x-command>
$ adhd build [<doc.md> | <collection>] [--out <path>]
</x-command>

| Argument or flag | Default | Meaning |
| --- | --- | --- |
| `<collection>` | every Collection except scratch | Builds a site into `<out>/<collection>/`: `index.html`, one `.html` per Doc, and `assets/`. Every page has a top bar with search, a Theme menu and the Mode toggle, a sidebar of the Collection's Docs (top-level Docs first, then a section per folder, ordered by frontmatter `order` and then title), the table of contents on the right on wide screens, and previous/next links. A reader's Theme choice applies across the site; each Theme's fonts load only when it is picked. |
| `<doc.md>` | none | Builds one self-contained `.html` file, with everything inlined. |
| `--out <path>` | `build.out` (`<root>/dist/adhd`) | Output folder for a Collection, or the output file for a Doc. A relative path resolves against the project root. |

Give at most one positional argument, otherwise `give one Doc or Collection` and exit `2`. A name that is neither a Doc nor a Collection prints `"<x>" is neither a Doc (.md file) nor a Collection (...)` and exits `2`. With no argument and no Collection folders, it prints `no Collection folders to build (scratch is never built in bulk)` and exits `2`.

If `check` finds errors, it prints them, writes nothing and prints `adhd build: N error(s) in M file(s); nothing written. Fix them (see \`adhd check\`) and build again.` It exits `1`.

It refuses to replace a non-empty folder that lacks the `.adhd-build` marker. A rebuild replaces only folders it marked.

<x-command>
$ adhd build docs/hello.md --out /tmp/hello.html
adhd build: /tmp/hello.html
</x-command>

On success it prints `adhd build: <path>` to stderr and exits `0`.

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

## Related

- [Getting started](getting-started.md) walks through these commands in order.
- [Configuration](config.md) lists the keys that `serve`, `build` and `prune` read.
