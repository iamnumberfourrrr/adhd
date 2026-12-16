---
title: Using adhd with an agent
order: 2
summary: How to ask a coding agent for a Doc, what it does on its own, and how you steer, review and keep the result.
status: stable
---

# Using adhd with an agent

<x-tldr>
Install once, keep `adhd serve` running, and ask your agent for what you want to read: "explain how auth works", "write a decision doc for the queue". The agent writes Markdown with Components, runs `adhd check` until it passes and hands you a URL. It never writes styles, so you get a finished-looking Page for the tokens of the content alone, and you change the look with a Theme instead of asking again.
</x-tldr>

adhd, short for Agent Docs, Human Design, is built for this loop: the agent writes the Doc, and the look comes from design people made once. The skill in `skill/SKILL.md` tells the agent which [Recipe](#pick-the-shape-of-the-doc) fits a request, which Components exist and how to check its work. You decide what the Doc says, where it lives and how it looks.

## Set up once

<x-command cwd="~/repo/adhd">
$ bun install
$ bun scripts/install.ts
Linked /Users/you/.agents/skills/adhd -> /Users/you/repo/adhd/skill
</x-command>

That puts `adhd` on your `PATH` and links the skill where agents look for skills. Agents that read `~/.agents/skills` pick it up in their next session; for others, point them at `skill/SKILL.md`. [Getting started](getting-started.md#1-install) has the details and flags.

An agent that speaks MCP but reads no skills can use adhd through `adhd mcp`, which serves `adhd_check`, `adhd_render`, `adhd_components` and `adhd_search`. The [CLI reference](cli.md#mcp) shows how to register it.

Then, in the project you want to write about, leave the server running:

<x-command cwd="~/repo/my-project">
$ adhd serve
adhd serve: http://localhost:4321/
</x-command>

## Ask for a Doc

Say what you want to understand or record, in plain words. You don't need to name Components or files.

| You ask | The agent starts from |
| --- | --- |
| "How does a request reach the database?" | the architecture Recipe: a component map, a sequence diagram |
| "Should we use Kafka or SQS?" | the decision Recipe: pros and cons per option, a comparison table, the decision |
| "Plan the move to signed tokens" | the plan Recipe: steps with owners and status, a timeline |
| "Walk me through `KeyStore.rotate`" | the code walkthrough Recipe: a file tree, annotated code, a diff |
| "How did checkout latency do last month?" | the report Recipe: headline stats, charts, findings |
| "Steps to rotate the signing key" | the runbook Recipe: copyable commands with expected output |
| "Document the orders API" | the API Recipe: endpoints, parameters, schemas |

The agent then works through the same three steps every time:

1. Writes the Doc to the scratch Collection, `~/.adhd/scratch/<project>/<name>.md`, outside your repo.
2. Runs `adhd check` on it and fixes every problem: unknown Components, wrong props, styling in raw HTML, broken links.
3. Gives you the Page URL, such as `http://localhost:4321/scratch/request-flow.md`.

<x-callout kind="tip" title="Keep it, or say so up front">
Scratch is for throwaway explainers. If the Doc should live with the code, say "put it in docs" and the agent writes it to the project's `./docs/` instead, ready to commit.
</x-callout>

## Pick the shape of the Doc

The agent chooses a Recipe from your request, but you can name one: "as a runbook", "make it a decision record". The seven Recipes are in `recipes/`, and the agent lists the Components it may use with `adhd components`. To see every Component rendered, open the [Gallery](getting-started.md#6-pin-a-theme-in-the-gallery); to try one with your own content, use the playground at `http://localhost:4321/playground`.

## Review and steer

`serve` reloads the Page every time the agent saves, so you can read while it works. Ask for content changes the way you would of a colleague: "drop the history section", "add the retry path to the diagram", "the cache owner is the platform team".

Ask for content only. When something looks wrong, change the setting that owns it instead of asking the agent to restyle:

| What you want | Where to change it |
| --- | --- |
| A different look | The Theme switcher at the top right of any Page, then pin it in the Gallery |
| Your own look | A Theme in `~/.adhd/themes/`, usually three lines extending a bundled one ([Themes](themes.md)) |
| Text as wide as the figures | `chrome: { textWidth: wide }` in a config file or the Doc's frontmatter ([Configuration](config.md)) |
| No table of contents, header or toggles | `chrome:` in the Doc's frontmatter |
| Plain diagrams instead of hand-drawn | `diagrams: mermaid` |

<x-callout kind="warning" title="Don't ask the agent for styles">
`adhd check` rejects `<style>`, `style=` and hard-coded colors, so a request like "make the title red" ends in an error. Pick or make a Theme instead; it changes every Page at once and costs the agent nothing.
</x-callout>

## Keep what you like

<x-command>
$ adhd promote request-flow
docs/request-flow.md
$ adhd build
adhd build: dist/adhd/project/index.html
</x-command>

`promote` moves a scratch Doc into the project's `./docs`, with any images it links to. `build` turns the project's Docs into a static site, or one Doc into a single self-contained HTML file to share with `adhd build docs/request-flow.md --out request-flow.html`. Old scratch Docs can go with `adhd prune --older 30d`. The [CLI reference](cli.md) has every flag.
