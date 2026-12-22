# adhd: Agent Docs, Human Design

Agents write the docs; the design is made by people, once. So your agent never spends tokens on how a page looks.

You ask a coding agent for something to read: an architecture explainer, a decision record, a plan, a runbook. It writes Markdown with prebuilt Components (`<x-callout>`, `<x-compare>`, `<x-diagram>` and 26 more), runs `adhd check`, and hands you a URL. A Theme supplies the whole look, so the agent never writes CSS, and a look you don't like is a Theme switch away, not another round of generation.

![On the left, the Markdown an agent writes: a TL;DR, three stats, a sequence diagram and a warning, as x- tags. On the right, the same Doc as a finished Page in the paper Theme.](docs/images/readme-hero.png)

In our [benchmark](docs/benchmark.md), docs written this way took about half the output tokens of raw HTML, and a rebrand of three docs cost $0.13 against $0.37 to $0.48. It also shows where adhd still loses. Read adhd's own docs, built with adhd, at **[iamnumberfourrrr.github.io/adhd](https://iamnumberfourrrr.github.io/adhd/)**.

## Install

Needs [Bun](https://bun.sh) or [Node.js](https://nodejs.org) 22.18+ with npm.

```sh
curl -fsSL https://raw.githubusercontent.com/iamnumberfourrrr/adhd/main/install.sh | sh
```

It installs adhd into `~/.adhd/app` with Bun if you have it, else with npm, puts the `adhd` command in `~/.local/bin`, and links the agent skill into `~/.agents/skills/adhd`. Re-run it to update. `ADHD_RUNTIME=node` (or `bun`) picks the runtime; the [getting started](docs/getting-started.md#1-install) guide lists every setting.

From a checkout instead: `bun install && bun scripts/install.ts` (`--no-bun-link` skips the PATH step; `AGENTS_SKILLS_DIR` links the skill somewhere else).

## Use it with an agent

In the project you want to write about:

```sh
adhd serve               # http://localhost:4321/, live-reloads as Docs change
```

Then ask your agent in plain words: "explain how a request reaches the database", "write a decision doc: Kafka or SQS". Following `skill/SKILL.md`, it picks a Recipe, writes the Doc to `~/.adhd/scratch/<project>/`, fixes everything `adhd check` reports, and gives you the Page URL. Say "put it in docs" when the Doc should be committed with the code.

To change how Docs look, change settings instead of asking the agent:

![The same Doc in the familiar, paper and terminal Themes.](docs/images/readme-themes.png)

- **Theme:** the switcher on any Page, pinned from `/gallery`. Ten ship with adhd (`familiar`, `paper`, `swiss`, `terminal`, `lamplight`, `blueprint`, `broadsheet`, `riso`, `legible`, `base`); your own go in `~/.adhd/themes/`.
- **Text width:** `chrome: { textWidth: wide }` makes text as wide as figures.
- **Diagrams:** `diagrams: mermaid` for plain instead of hand-drawn.

Settings cascade: Doc frontmatter, then the project's `.adhd.yaml`, then `~/.adhd/config.yaml`.

## Use it by hand

```sh
adhd init                # docs/ with a starter Doc (never overwrites)
adhd components          # every Component and when to use it
adhd components compare  # one Component's props and a working example
adhd search key rotation # which Docs and sections already cover a question
adhd check docs/         # unknown tags, bad props, styling, broken links; exits 1 on errors
adhd promote <doc>       # move a scratch Doc into ./docs
adhd build               # static site in dist/adhd/<collection>/
adhd build doc.md --out doc.html   # one self-contained file, works offline
adhd prune --older 30d   # clear old scratch Docs (asks first)
```

Any MCP client can use adhd without the skill: `adhd mcp` serves the tools `adhd_check`, `adhd_render`, `adhd_components` and `adhd_search` over stdio. Register it with `claude mcp add -s project adhd -- adhd mcp`; see the [CLI reference](docs/cli.md#mcp).

While `serve` runs, `/gallery` shows every Component under any Theme, and `/playground` lets you edit a Component's markup with a live preview.

## Documentation

adhd documents itself: the Docs in [`docs/`](docs/) are written with its own Components and built with `adhd build`.

```sh
adhd serve               # from this repo: the docs/ Collection, live
adhd build               # or a static site: open dist/adhd/project/index.html
```

| Doc | For |
| --- | --- |
| [Using adhd with an agent](docs/using-with-an-agent.md) | Asking for Docs, steering them, keeping what you like |
| [Getting started](docs/getting-started.md) | The whole loop by hand, step by step |
| [CLI reference](docs/cli.md) | Every command, flag and exit code |
| [Configuration](docs/config.md) | The settings cascade and every key |
| [Themes](docs/themes.md) | Tokens, the ten bundled Themes, making your own |
| [Architecture](docs/architecture.md) | How a Doc becomes a Page |
| [Adding a Component](docs/adding-a-component.md) | The Component contract, for contributors |
| [Decisions](docs/adr/) | Why it works the way it does |

GitHub doesn't know the Component tags, so it shows these Docs with titles and stats missing. `adhd serve` or the built site renders them properly, and `adhd build --markdown` writes a copy that reads well on GitHub ([details](docs/cli.md#docs-on-github)).

## Develop

```sh
bun run check            # typecheck
bun test                 # the suite
bun src/cli/main.ts skill   # regenerate skill/SKILL.md after changing a Component or Recipe
```

The CLI runs on Bun and on Node 22.18+ (as TypeScript with erasable syntax only), so keep runtime-specific calls in `src/runtime.ts`.

Vocabulary lives in [`GLOSSARY.md`](GLOSSARY.md).

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md), and the [changelog](CHANGELOG.md) for what changed.

## License

[MIT](LICENSE)
