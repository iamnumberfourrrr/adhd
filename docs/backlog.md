---
title: Backlog
order: 10
summary: Every open task for adhd, grouped by area, with an ID to refer to it by. The issue tracker until we have a real one.
---

# Backlog

<x-tldr>
Everything we know needs doing, in one place. Refer to an item by its ID (`B-3`), change its box as work moves, and add new items at the end of their section with the next free number.
</x-tldr>

<x-callout kind="note" title="How to use this page">
Boxes: `[ ]` to do, `[~]` in progress, `[!]` blocked, `[x]` done. Keep done items until the next clean-up so their IDs still resolve. Each item says where it came from: the benchmark run is `dist/bench/2026-12-15T10-05-46/report.html` (its findings are `F-1` to `F-9` there).
</x-callout>

## Product fixes from the benchmark

<x-checklist title="Bugs and gaps the omp benchmark found">
- [ ] **B-1** Give the decision Recipe more depth: a worked example (code or an adoption snippet), a "when to choose otherwise" section, and source evidence per option. adhd's decision docs ran about 1,100 words and lost all 6 rankings to the design brief (finding F-2).
- [ ] **B-2** Add an accuracy rule to the skill (`src/skill.ts`): state "only", "every" and "never" only after checking each case in the source. adhd's wrong-claim rate was 2.4% against 1.2% and 0.6% (finding F-3).
- [ ] **B-3** Add a `color-heading` Token, defaulting to `color-text`, so a Theme can colour headings. A brand request reached 0 of 9 adhd headings (finding F-5).
- [ ] **B-4** Fix syntax colours on highlighted code lines: familiar's keyword `#8250df` on the highlight `#ddf4ff` fails 4.5:1. Add the highlight background to the syntax-contrast test in `test/themes-starter.test.ts` and fix every Theme that fails. All 82 of adhd's serious axe issues (finding F-6).
- [ ] **B-5** Let long inline code wrap on phones (`overflow-wrap: anywhere` on `:not(pre) > code`), then find why `decision.adhd.s2` still scrolls sideways at 390 px (finding F-7).
- [ ] **B-6** Stop rendering two titles when the frontmatter `title` and the `#` heading differ: always lift a leading `#` heading as the displayed title and keep the frontmatter title for the index and `<title>` (`src/doc/render.ts:350`, finding F-8).
- [ ] **B-7** Theme descriptions say "Dark-first" (lamplight, blueprint, terminal), but every Theme opens in light Mode unless `chrome.mode` says otherwise. Reword them; the skill lists these descriptions to agents.
- [ ] **B-8** After B-1, re-run only the adhd arm of the decision task: `bun bench/run.ts --reuse 2026-12-15T10-05-46` with the tasks trimmed to `decision`.
</x-checklist>

## Docs site

<x-checklist title="The Collection build as a docs site">
- [ ] **S-1** Content-hashed asset names (`shared.3f9a1c.css`), so a host can cache them for good without readers getting stale styles after a rebuild.
- [ ] **S-2** Bundle every Component stylesheet into one site file (29 KB for all 19 on the repo docs) instead of one request per Component.
- [ ] **S-3** Use the site layout in `adhd serve` too (sidebar, search, previous/next), so authors preview what readers get.
- [ ] **S-4** Theme menu for single-file builds: off by default; an opt-in list of Themes, or Token-only switching with system fonts for the others. Fonts are the cost: 80–300 KB per Theme.
- [ ] **S-5** Move the two small inline scripts (Mode toggle, keyboard scrolling, about 1 KB) into `assets/site.js` for site pages.
- [ ] **S-6** "Edit this page" links back to the Doc in its repo, and update dates from git on every page.
- [ ] **S-7** Versioned docs: build each git tag into its own folder, with a version menu in the top bar.
- [ ] **S-8** Split shared fonts by `unicode-range` (Latin, Latin-extended, …) for hosts that serve many sites; within one site, the site-wide subset is already close to optimal.
- [ ] **S-9** Sidebar section titles come from folder names (`adr`). Let a folder name its section, for example from an `index.md` title.
</x-checklist>

## Growth and distribution

<x-checklist title="Getting adhd to people">
- [ ] **G-1** One-command install: `bunx` / `npx`. The npm name `adhd` is taken; pick another (`adhd-docs` was free when checked), drop `"private": true`, add `files`, then publish. Publishing needs the owner's npm account.
- [ ] **G-2** List the skill in skill registries (skills directory, Claude Code plugin marketplace). Needs the owner to submit.
- [ ] **G-3** An MCP server with `adhd_check`, `adhd_render` and `adhd_components` tools, so any MCP agent can use adhd without the skill or the CLI.
- [ ] **G-4** Publish the benchmark: a Doc with the results and how to reproduce them, plus a launch post (Hacker News, agent communities). Be open about where adhd loses.
- [ ] **G-5** Cross-agent benchmark: add Codex (installed), Gemini CLI and Cursor as harnesses in `bench/lib.ts` and compare.
- [ ] **G-6** `adhd publish`: one command from a Doc or site to a link (GitHub Pages or a gist).
- [ ] **G-7** A small "Made with adhd" footer on built pages, on by default and easy to turn off in `chrome`.
- [ ] **G-8** A GitHub Action that builds `docs/` on every pull request and comments with a preview link.
- [ ] **G-9** Brand kits: a shared Theme registry a team points every agent at. The rebrand result ($0.13 against $0.37–0.48) is the pitch.
- [ ] **G-10** A community gallery of contributed Themes.
- [ ] **G-11** `adhd init`: from nothing to a first Page in under two minutes.
- [ ] **G-12** Decide whether to lead with the full name "Agent Docs, Human Design" in enterprise settings, where the ADHD pun may land badly.
- [ ] **G-13** Measure: first Page within 10 minutes of install, pages opened by someone other than the author, repos running the Action, Docs promoted per week.
</x-checklist>

## New features

<x-checklist title="Features worth building">
- [ ] **F-1** `adhd check --source`: flag file paths, function names and line numbers in a Doc that no longer exist in the repo, and run it in CI so docs fail when the code moves away from them.
- [ ] **F-2** Let an agent search a site's index before writing, to find which Doc already covers a question.
- [ ] **F-3** Hosted layer, later: static hosting for `adhd publish`, shared Theme registries, PR previews. The core stays a local CLI; nothing depends on the host.
</x-checklist>

## Benchmark harness

<x-checklist title="bench/">
- [ ] **H-1** Re-run the Claude Code baseline when its usage limit resets, so the pilot and the omp run have a like-for-like comparison (they are not comparable today).
- [ ] **H-2** A judge from another model family, plus human ratings on a random 20% of rankings: Opus judging Sonnet is one family.
- [ ] **H-3** More tasks (report, runbook, plan) and a second source repo, so results don't rest on ky alone.
- [ ] **H-4** A `--tasks` filter on `run.ts`, so one task can be re-run without editing `tasks.yaml`.
</x-checklist>

## Known issues

<x-checklist title="Carried over from earlier work">
- [ ] **K-1** Sketch diagram SVGs are 10–20× larger than plain ones.
- [ ] **K-2** Some Mermaid diagram types are not fully drawn in the sketch style.
- [ ] **K-3** Mermaid note text can overflow its box: the renderer measures it too narrow.
- [ ] **K-4** Bundled fonts miss glyphs: Atkinson Hyperlegible lacks 39, Newsreader 7.
- [ ] **K-5** `adhd serve` needs a restart to pick up a new Component.
</x-checklist>

## Housekeeping

<x-checklist title="Clean-up">
- [ ] **M-1** `docs/status.md` is the v1 build report and its numbers are stale (266 tests then, 366 now). Mark it historical or fold it into this page.
- [ ] **M-2** Delete the merged `swarm/*` branches; their worktrees are already gone.
</x-checklist>
