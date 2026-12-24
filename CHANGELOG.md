# Changelog

adhd follows [semantic versioning](https://semver.org). Until 1.0, a minor version may change Components, config keys or commands; the changelog says how to move.

## Unreleased

- **Embedding.** `adhd/embed` renders Docs inside another program's page, with no filesystem or WebAssembly, and `adhd/embed.css` styles them. Four Markdown Viewer, the VS Code extension, uses it.
- Syntax highlighting uses Shiki's JavaScript engine instead of its WebAssembly one.

## 0.1.0 (2026-12-22)

The first release.

- **Docs from agents.** 29 Components, 7 Recipes and the agent skill. Agents write Markdown with `x-*` tags and run `adhd check` until it passes.
- **Themes.** 10 bundled Themes in light and dark Mode, plus your own in `~/.adhd/themes` or shared `themeDirs`.
- **Commands.** `init`, `serve` (live reload, `/gallery`, `/playground`), `check` (with `--source` for paths and names the code no longer has), `search`, `build` (a self-contained page, a static site, `--versions`, or `--markdown` for plain Markdown that reads well on GitHub), `publish` (GitHub Pages or a gist), `promote`, `prune`, `components`, `skill`, and `mcp` for any MCP client.
- **Install with one line**, with Bun or with Node 22.18+ and npm: `curl -fsSL https://raw.githubusercontent.com/iamnumberfourrrr/adhd/main/install.sh | sh`.
- **CI.** A GitHub Action that checks and builds Docs, and a Claude Code plugin manifest.
- **MIT license.**
