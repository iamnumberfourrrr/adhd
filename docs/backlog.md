---
title: Backlog
order: 10
summary: The history of adhd's backlog, grouped by area, with IDs older Docs refer to. Open work is in GitHub Issues.
---

# Backlog

<x-tldr>
Open work now lives in [GitHub Issues](https://github.com/iamnumberfourrrr/adhd/issues): every open item below links to its issue, and new work starts there. This page keeps the history of what was done, with IDs (`B-3`) that older Docs and commits refer to.
</x-tldr>

<x-callout kind="note" title="How to use this page">
Boxes: `[ ]` to do, `[~]` in progress, `[!]` blocked, `[x]` done. An open item's box is its state when it moved to Issues; the issue has the current state. Don't add items here. Each item says where it came from: the benchmark run is `dist/bench/2026-12-15T10-05-46/report.html` (its findings are `F-1` to `F-9` there).
</x-callout>

## Product fixes from the benchmark

<x-checklist title="Bugs and gaps the omp benchmark found">
- [x] **B-1** Give the decision Recipe more depth: a worked example (code or an adoption snippet), a "when to choose otherwise" section, and source evidence per option. adhd's decision docs ran about 1,100 words and lost all 6 rankings to the design brief (finding F-2). Done: `recipes/decision.md` has an Evidence line per option, "What adoption looks like" with `x-code`, and "When to choose otherwise".
- [x] **B-2** Add an accuracy rule to the skill (`src/skill.ts`): state "only", "every" and "never" only after checking each case in the source. adhd's wrong-claim rate was 2.4% against 1.2% and 0.6% (finding F-3). Done.
- [x] **B-3** Add a `color-heading` Token, defaulting to `color-text`, so a Theme can colour headings. A brand request reached 0 of 9 adhd headings (finding F-5). Done: set in every Theme, used by Doc headings, the page title and card, finding and decision titles; AA-tested.
- [x] **B-4** Fix syntax colours on highlighted code lines: familiar's keyword `#8250df` on the highlight `#ddf4ff` fails 4.5:1. Add the highlight background to the syntax-contrast test in `test/themes-starter.test.ts` and fix every Theme that fails. All 82 of adhd's serious axe issues (finding F-6). Done: syntax colours, line numbers and diff signs are tested on the line, diff-added and diff-removed backgrounds; base and four dark Modes adjusted; axe reports 0 contrast issues in all 10 Themes, light and dark.
- [x] **B-5** Let long inline code wrap on phones (`overflow-wrap: anywhere` on `:not(pre) > code`), then find why `decision.adhd.s2` still scrolls sideways at 390 px (finding F-7). Done: the second cause was the compare table's hidden labels escaping its scroll box (`position: relative` on `.x-compare-scroll`); all 27 benchmark pages now fit at 390 px.
- [x] **B-6** Stop rendering two titles when the frontmatter `title` and the `#` heading differ: always lift a leading `#` heading as the displayed title and keep the frontmatter title for the index and `<title>` (`src/doc/render.ts:350`, finding F-8). Done.
- [x] **B-7** Theme descriptions say "Dark-first" (lamplight, blueprint, terminal), but every Theme opens in light Mode unless `chrome.mode` says otherwise. Reword them; the skill lists these descriptions to agents. Done.
- [x] **B-8** After B-1, re-run only the adhd arm of the decision task: `bun bench/run.ts --reuse 2026-12-15T10-05-46` with the tasks trimmed to `decision`. Done (run `2026-12-16T02-38-20`): adhd's decision docs grew from about 1,100 to about 1,370 words, still at 6,178 median output tokens against 18,124 and 19,727, and won 1 of 6 rankings (was 0 of 6; the design brief won 5). Wrong claims: 2 of 93 checked.
- [ ] **B-9** ([#3](https://github.com/iamnumberfourrrr/adhd/issues/3)) The new decision Recipe plus the accuracy rule make agents leave options outside the repo blank: B-8's adhd docs marked nearly the whole axios column "not checked here", and the judge marked them down for it. Let the Recipe allow claims about external options with a cited public source (their docs), and keep "not checked" for what has no source.
</x-checklist>

## Docs site

<x-checklist title="The Collection build as a docs site">
- [x] **S-1** Content-hashed asset names (`shared.3f9a1c.css`), so a host can cache them for good without readers getting stale styles after a rebuild. Done: every shared asset, fonts included, is `name.<8 hex>.ext`.
- [x] **S-2** Bundle every Component stylesheet into one site file (29 KB for all 19 on the repo docs) instead of one request per Component. Done: `components.<hash>.css`; client scripts stay per Component.
- [x] **S-3** Use the site layout in `adhd serve` too (sidebar, search, previous/next), so authors preview what readers get. Done: the nav code lives in `src/site.ts`, shared by build and serve.
- [x] **S-4** Theme menu for single-file builds: off by default; an opt-in list of Themes, or Token-only switching with system fonts for the others. Fonts are the cost: 80–300 KB per Theme. Done: `chrome.themes`; only the Doc's own Theme embeds fonts.
- [x] **S-5** Move the two small inline scripts (Mode toggle, keyboard scrolling, about 1 KB) into `assets/site.js` for site pages. Done; the before-first-paint head scripts stay inline.
- [x] **S-6** "Edit this page" links back to the Doc in its repo, and update dates from git on every page. Done: `site.editUrl` with `{path}`.
- [x] **S-7** Versioned docs: build each git tag into its own folder, with a version menu in the top bar. Done: `adhd build --versions`. Old versions render with the current config and Components, and the menu opens the other version's home page, not the same page (see S-10).
- [x] **S-8** Split shared fonts by `unicode-range` (Latin, Latin-extended, …) for hosts that serve many sites; within one site, the site-wide subset is already close to optimal. Closed without change: each site's subset holds only its own glyphs, and hashed per-site font files could not be shared between sites anyway.
- [x] **S-9** Sidebar section titles come from folder names (`adr`). Let a folder name its section, for example from an `index.md` title. Done: a folder's `index.md` titles the section and is its landing page.
- [ ] **S-10** ([#4](https://github.com/iamnumberfourrrr/adhd/issues/4)) The version menu opens the other version's home page; open the same page when it exists there.
- [ ] **S-11** ([#5](https://github.com/iamnumberfourrrr/adhd/issues/5)) `adhd serve` renders every Doc of a Collection on each request to build the sidebar; cache it and refresh on file changes.
- [ ] **S-12** ([#6](https://github.com/iamnumberfourrrr/adhd/issues/6)) A site build now takes about 5 s for the repo docs (3.6 s before): it subsets every Theme's fonts each time. Cache font subsets between builds, keyed by font file, glyph text and weight range.
</x-checklist>

## Growth and distribution

<x-checklist title="Getting adhd to people">
- [x] **G-1** One-command install. Done differently: the owner chose not to publish to npm. `install.sh` installs from GitHub with one `curl … | sh`, using Bun or Node 22.18+ with npm; the CLI now runs on both. Original plan: `bunx` / `npx`. The npm name `adhd` is taken; pick another (`adhd-docs` was free when checked), drop `"private": true`, add `files`, then publish. Publishing needs the owner's npm account. Prepared: `files` is set and a packed tarball installs and runs `init`, `check` and `build`. Blocked on the owner: choose the name, drop `private`, publish. `npx` needs Bun installed, since the bin is a TypeScript file.
- [!] **G-2** ([#7](https://github.com/iamnumberfourrrr/adhd/issues/7)) List the skill in skill registries (skills directory, Claude Code plugin marketplace). Needs the owner to submit. Prepared: `.claude-plugin/plugin.json` (the skill plus the `adhd mcp` server) passes `claude plugin validate`. LICENSE (MIT), `license` and `author` are now set. Blocked on the owner: a 512–2048 px icon, then submit.
- [x] **G-3** An MCP server with `adhd_check`, `adhd_render` and `adhd_components` tools, so any MCP agent can use adhd without the skill or the CLI. Done: `adhd mcp`, with `adhd_search` too; documented with registration snippets in `cli.md`.
- [!] **G-4** ([#8](https://github.com/iamnumberfourrrr/adhd/issues/8)) Publish the benchmark: a Doc with the results and how to reproduce them, plus a launch post (Hacker News, agent communities). Be open about where adhd loses. The Doc is done: [benchmark.md](benchmark.md). Blocked on the owner: the post and a public place to link to.
- [~] **G-5** ([#9](https://github.com/iamnumberfourrrr/adhd/issues/9)) Cross-agent benchmark: add Codex (installed), Gemini CLI and Cursor as harnesses in `bench/lib.ts` and compare. The `codex` harness is in `bench/lib.ts`, checked at `--help` level only. Remaining: run it (paid sessions), and Gemini CLI and Cursor, which are not installed here.
- [x] **G-6** `adhd publish`: one command from a Doc or site to a link (GitHub Pages or a gist). Done: sites go to a `gh-pages` branch, Docs to a secret gist; nothing happens without `--yes`. Not yet run for real.
- [x] **G-7** A small "Made with adhd" footer on built pages, on by default and easy to turn off in `chrome`. Done: `chrome.credit`. It links to the adhd repository.
- [x] **G-8** A GitHub Action that builds `docs/` on every pull request and comments with a preview link. Done: `action.yml` and [github-action.md](github-action.md). The example now names `iamnumberfourrrr/adhd@main`, and `.github/workflows/pages.yml` runs it to publish adhd's own docs.
- [x] **G-9** Brand kits: a shared Theme registry a team points every agent at. The rebrand result ($0.13 against $0.37–0.48) is the pitch. Done: `themeDirs` in config, searched after `$ADHD_HOME/themes` and before the bundled Themes. Local folders only.
- [x] **G-10** A community gallery of contributed Themes. Done: [theme-gallery.md](theme-gallery.md), with the checks a contributed Theme must pass.
- [x] **G-11** `adhd init`: from nothing to a first Page in under two minutes. Done.
- [x] **G-12** Decided: keep the name adhd. Was: decide whether to lead with the full name "Agent Docs, Human Design" in enterprise settings, where the ADHD pun may land badly. Owner's decision.
- [!] **G-13** ([#10](https://github.com/iamnumberfourrrr/adhd/issues/10)) Measure: first Page within 10 minutes of install, pages opened by someone other than the author, repos running the Action, Docs promoted per week. Owner's decision: measuring needs telemetry or a hosted layer, and a privacy stance.
</x-checklist>

## New features

<x-checklist title="Features worth building">
- [x] **F-1** `adhd check --source`: flag file paths, function names and line numbers in a Doc that no longer exist in the repo, and run it in CI so docs fail when the code moves away from them. Done: warnings `source-path`, `source-line`, `source-symbol`, with a CI recipe in `cli.md`.
- [x] **F-2** Let an agent search a site's index before writing, to find which Doc already covers a question. Done: `adhd search` and the MCP tool; the skill now tells agents to search first.
- [ ] **F-3** ([#11](https://github.com/iamnumberfourrrr/adhd/issues/11)) Hosted layer, later: static hosting for `adhd publish`, shared Theme registries, PR previews. The core stays a local CLI; nothing depends on the host.
- [ ] **F-4** ([#12](https://github.com/iamnumberfourrrr/adhd/issues/12)) `check --source` warns about example paths that are meant not to exist (`.github/workflows/docs.yml`, `.mcp.json`, illustrative hashed names: 6 in this repo's docs). Let a Doc mark an example path.
- [x] **F-5** Docs readable on GitHub: GitHub drops Component tags, losing titles, stats and props. Done: `adhd build --markdown` writes every Component as GitHub-flavored Markdown (alerts, task lists, tables, Mermaid), checked against GitHub's own renderer.
</x-checklist>

## Benchmark harness

<x-checklist title="bench/">
- [!] **H-1** ([#13](https://github.com/iamnumberfourrrr/adhd/issues/13)) Re-run the Claude Code baseline when its usage limit resets, so the pilot and the omp run have a like-for-like comparison (they are not comparable today). Blocked on the owner: Claude Code's limit and the spend (about $50).
- [!] **H-2** ([#14](https://github.com/iamnumberfourrrr/adhd/issues/14)) A judge from another model family, plus human ratings on a random 20% of rankings: Opus judging Sonnet is one family. Built: `judgeHarness`/`judgeModel` take any omp model (`openrouter/~google/gemini-pro-latest`), and `bench/humans.ts` samples rankings into `ratings.json` for the report. Blocked: the OpenRouter key on this machine is rejected (401), and human ratings need people.
- [x] **H-3** More tasks (report, runbook, plan) and a second source repo, so results don't rest on ky alone. Done: report and runbook on ky, walkthrough and plan on zustand. Not run yet.
- [x] **H-4** A `--tasks` filter on `run.ts`, so one task can be re-run without editing `tasks.yaml`. Done, in every stage.
</x-checklist>

## Known issues

<x-checklist title="Carried over from earlier work">
- [x] **K-1** Sketch diagram SVGs are 10–20× larger than plain ones. Done: path data rewritten compactly, 16–35% smaller per type with no visible change (pixel-diffed). Sketch stays larger than plain because hachure fill is most of the bytes.
- [x] **K-2** Some Mermaid diagram types are not fully drawn in the sketch style. Done: pie, radar, xychart, gitGraph, C4 and architecture edges and journey dots are now sketched; what cannot be (arrowheads, icons, outline-less fills, text) is listed in `architecture.md`.
- [x] **K-3** Mermaid note text can overflow its box: the renderer measures it too narrow. Done: the cause was Mermaid sizing notes over two or more participants by the gap between them; a post-layout step widens them to fit.
- [x] **K-4** Bundled fonts miss glyphs: Atkinson Hyperlegible lacks 39, Newsreader 7. Checked, no change needed: every missing character falls back to a system font in the Theme's stack; nothing shows as a box (see K-6).
- [x] **K-5** `adhd serve` needs a restart to pick up a new Component. Done: serve watches `src/components/` and reloads; files a Component's `index.ts` imports still need a restart.
- [ ] **K-6** ([#15](https://github.com/iamnumberfourrrr/adhd/issues/15)) In legible, box-drawing characters in code come from Menlo, about 5% narrower than Atkinson Hyperlegible Mono, so ASCII trees drift out of line. Fixing it needs a `size-adjust` + `unicode-range` face borrowing another bundled mono's box glyphs.
</x-checklist>

## Housekeeping

<x-checklist title="Clean-up">
- [x] **M-1** `docs/status.md` is the v1 build report and its numbers are stale (266 tests then, 366 now). Mark it historical or fold it into this page. Done: marked historical.
- [x] **M-2** Delete the merged `swarm/*` branches; their worktrees are already gone. Done, along with this swarm's `swarm2/*` branches and worktrees.
- [ ] **M-3** ([#16](https://github.com/iamnumberfourrrr/adhd/issues/16)) `themeDirs` reaches the Theme lookup through process-wide state (`setConfigThemeDirs` in `src/paths.ts`); pass it explicitly if that ever causes trouble.
</x-checklist>
