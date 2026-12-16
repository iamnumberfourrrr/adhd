---
title: Benchmark
order: 11
summary: What the adhd benchmark measures and how, the results of the omp run of 2026-12-15 on ky, where adhd wins and where it loses, the caveats, and how to run it yourself.
status: review
---

# Benchmark

<x-tldr>
On 3 documentation tasks about [ky](https://github.com/sindresorhus/ky), written by Claude Sonnet 5.5 through omp, adhd's median doc took **14,887 output tokens** against 28,880 for raw HTML (−48%) and 30,175 for raw HTML with a design brief (−51%), and cost $0.41 against $0.59 and $0.65. Follow-up edits and rebrands were cheaper too. The judge, Claude Opus 5.5, put adhd first in **6 of 18** rankings and the design brief in 9: adhd won every walkthrough and lost every decision doc. adhd's docs also had the highest rate of wrong claims.
</x-tldr>

## What it measures

The benchmark asks one question: when an agent writes a doc about a codebase, what does adhd change? Each doc is written three ways, called arms. The arms differ only in the text appended to the agent's system prompt:

| Arm | What the agent gets | What it saves |
| --- | --- | --- |
| Raw HTML | Nothing extra | One self-contained HTML file |
| Raw HTML + design brief | A 3,950-character design brief (`bench/arms/strong.md`) | One self-contained HTML file |
| adhd | The adhd skill, 9,733 characters, with `adhd` on PATH | An adhd Doc, which the harness builds to HTML at no token cost |

For every doc the benchmark records four things:

- **Cost**: output tokens, dollars, turns and minutes per session, and how much of the authored file is styling.
- **Pages that work**: the same checks on every page in headless Chrome. They are load and console errors, Mermaid failures, broken anchors and images, sideways scrolling at 390 px, axe WCAG 2 A and AA violations, and whether the page follows the system dark mode.
- **Accuracy**: a judge model fact-checks the doc's plain text against the source repository.
- **Reader preference**: the judge ranks the three arms' docs for a task from screenshots and text.

It also measures what happens after the first draft. Each finished doc gets a restyle ("make it dark, with a serif typeface for the body text") and an edit (add a section on 429 responses with a Retry-After header, with a diagram). Each arm and seed gets one rebrand session over all of its docs, to the brand colour #0f766e.

## How it runs

1. **Write.** `bench/run.ts` clones the source repo and gives every session its own copy, outside this repository. It runs each task × arm × seed, then the restyle and edit follow-ups on copies of each result, then one rebrand per arm, seed and repo. Sessions run headless with no skills, rules, context files, extensions, MCP or memory.
2. **Score.** `bench/score.ts` builds adhd Docs to HTML, then opens every page in headless Chrome: desktop at 1280 × 800 in light and dark mode, and a 390 × 844 phone. It saves four screenshots, the page text and the metrics.
3. **Judge.** `bench/judge.ts` sends the judge model each doc's text alone for a fact-check against the source. For preference, it shows the judge every arm's screenshots and text for a task. Labels are shuffled and file paths do not name the arm. Each ranking runs twice, with the order reversed, so position bias shows up as disagreement.
4. **Report.** `bench/report.ts` aggregates sessions, scores and verdicts into `report.md`, an adhd report Doc, and builds it to `report.html` in the run directory.

## The 2026-12-15 run

| Setting | Value |
| --- | --- |
| Writer | `anthropic/claude-sonnet-5.5` through omp, headless |
| Judge | `anthropic/claude-opus-5.5` |
| Source | ky at `1feef4d`; adhd at `35e1a25` |
| Tasks | architecture, walkthrough, decision |
| Seeds | 3 per task and arm, so 9 docs per arm |
| Sessions | 90 writing ($25.80), 45 judging ($22.93) |

<x-stats caption="adhd against raw HTML, median per doc">
<x-stat label="Output tokens" value="14,887" delta="-48%" better="down" />
<x-stat label="Cost per doc" value="$0.41" delta="-30%" better="down" />
<x-stat label="Restyle cost" value="$0.06" delta="+23%" better="down" />
<x-stat label="Judge's first place" value="6 of 18" />
</x-stats>

### Cost of writing a doc

<x-chart type="bar" caption="Median output tokens per doc" unit=" tok">
| Task | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| architecture | 42054 | 38335 | 14887 |
| walkthrough | 28880 | 30175 | 16783 |
| decision | 18124 | 19727 | 5619 |
</x-chart>

| Median per doc | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| Output tokens | 28,880 | 30,175 | 14,887 |
| Cost | $0.59 | $0.65 | $0.41 |
| Turns | 14 | 13 | 12 |
| Minutes | 3.4 | 3.5 | 2.1 |
| Authored characters | 46,718 | 44,270 | 21,563 |
| Share spent on styling | 15% | 15% | 0% |
| Words a reader sees | 3,946 | 3,253 | 2,829 |

All 27 docs were saved, none in the wrong folder.

### Pages that work

|  | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| Pages with console or load errors | 0 of 9 | 1 of 9 | 0 of 9 |
| Phone overflow | 7 of 9 | 0 of 9 | 2 of 9 |
| Serious or critical axe issues (elements) | 29 | 85 | 82 |
| Follows the system dark mode | 5 of 9 | 9 of 9 | 9 of 9 |
| Diagrams per page (median) | 1 | 2 | 1 |

No arm had a diagram failure or a broken anchor or image.

### Consistency

How many different values a style property took across an arm's 9 docs. One means every doc looks the same.

| Property | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| Line height | 3 | 3 | 2 |
| Text width | 6 | 3 | 3 |
| Text colour | 6 | 3 | 1 |
| Heading size | 4 | 1 | 1 |
| Link colour | 5 | 5 | 1 |

The body font and heading font took one value in every arm. adhd's body font size took 2, the others 1.

### Accuracy

|  | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| Claims checked | 753 | 698 | 544 |
| Wrong claims | 9 | 4 | 13 |
| Unsupported claims | 3 | 0 | 1 |
| Coverage of the ask (1-5) | 5.0 | 4.9 | 4.9 |

### Reader preference

|  | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| First place | 3 of 18 | 9 of 18 | 6 of 18 |
| Mean rank (1 is best) | 2.1 | 1.7 | 2.2 |
| Content (1-10) | 8.7 | 8.8 | 7.6 |
| Visual (1-10) | 7.1 | 7.6 | 7.8 |
| Overall (1-10) | 7.8 | 8.1 | 7.7 |

The two orders picked the same winner in 6 of 9 tasks. The longest doc won 3 of 18 rankings.

### Follow-ups

|  | Raw HTML | Raw HTML + design brief | adhd |
| --- | --- | --- | --- |
| Restyle: median cost | $0.05 | $0.12 | $0.06 |
| Restyle: median output tokens | 1,658 | 1,787 | 560 |
| Edit: median cost | $0.24 | $0.21 | $0.13 |
| Edit: median output tokens | 8,783 | 4,353 | 2,658 |
| Rebrand: median cost | $0.37 | $0.48 | $0.13 |
| Rebrand: median output tokens | 12,426 | 16,113 | 3,244 |
| Rebrand: docs with brand-coloured links | 9 of 9 | 6 of 9 | 9 of 9 |
| Rebrand: docs with brand-coloured headings | 9 of 9 | 0 of 9 | 0 of 9 |

Every arm's restyle made all 9 docs dark (with the OS in light or dark mode) with serif body text. Every arm's edit added a Retry-After section and a diagram to all 9 docs. Every rebrand session left its three docs looking alike.

## Where adhd wins

- **Writing costs about half the tokens.** adhd used fewer output tokens on every task: 14,887 against 42,054 and 38,335 for architecture, 16,783 against 28,880 and 30,175 for walkthrough, and 5,619 against 18,124 and 19,727 for decision. The model writes Markdown and Component tags, and none of its output is styling.
- **Changes after the first draft are cheap.** A restyle took a median 560 output tokens against 1,658 and 1,787. An edit cost $0.13 against $0.24 and $0.21. Rebranding three docs cost $0.13 against $0.37 and $0.48: adhd wrote one `brand` Theme and pointed every doc at it.
- **Docs look the same.** Text and link colour each took one value across adhd's 9 docs, against 6 and 5 for raw HTML.
- **Walkthroughs.** adhd won all 6 walkthrough rankings. The judge's reasons named the line-numbered, highlighted source and the flow diagram.

## Where adhd loses

<x-callout kind="warning" title="Decision docs and accuracy">
The design brief won all 6 decision rankings, and adhd came last in every one. adhd's decision docs ran to about 1,100 words, against about 1,800 for the design brief and 2,500 for raw HTML. The judge's reasons: "less depth, no code example, fewer ky details tied to source". adhd's docs also had the most wrong claims: 13 of 544 checked (2.4%), against 9 of 753 (1.2%) for raw HTML and 4 of 698 (0.6%) for the design brief. Five of the 13 came from one doc.
</x-callout>

- **Overall preference.** The design brief took first place in 9 of 18 rankings, adhd in 6, raw HTML in 3. adhd had the worst mean rank (2.2) and the lowest content score (7.6), though the best visual score (7.8).
- **Architecture** was split: raw HTML won 3 rankings, the design brief 2, adhd 1. The judge called one adhd doc "correct and readable but thinner".
- **Accessibility.** adhd's pages had 82 serious axe issues. All of them were syntax colours on highlighted code lines in two walkthroughs. Raw HTML had 29 and the design brief 85.
- **Phones.** 2 of 9 adhd pages scrolled sideways at 390 px, against 0 of 9 with the design brief. One was a long inline code span that could not wrap.
- **Brand-coloured headings.** No adhd doc got brand-coloured headings after the rebrand, because no Token set heading colour at the time. Raw HTML managed 9 of 9.
- **Restyle cost.** adhd's median restyle cost $0.06 against $0.05 for raw HTML, despite using about a third of the output tokens.

## Caveats

- **Small sample.** 9 docs per arm, 18 rankings. One doc made five of adhd's 13 wrong claims.
- **One model family.** Opus judging Sonnet is one family. The two orders disagreed on the winner in 3 of 9 tasks.
- **One source repository.** Every task was about ky.
- **The harness matters.** This run used omp because Claude Code had hit its usage limit. Every arm wrote longer docs under omp than in the earlier Claude Code pilot, so the two runs are not comparable. Within this run the three arms ran under the same conditions.
- **Length.** The judge does not simply prefer long docs: with file paths that don't name the arm, the longest doc won 3 of 18 rankings.

The benchmark has grown since this run. `bench/tasks.yaml` now also has report and runbook tasks on ky, and a walkthrough and a plan on a second repository, [zustand](https://github.com/pmndrs/zustand). The judge can run on another harness and model family, and people can rank a sample of the judge's comparisons. None of that has been run yet.

## Run it yourself

You need [Bun](https://bun.sh), git, Google Chrome at `/Applications/Google Chrome.app`, and the agent CLI the benchmark uses, logged in. That is omp by default; `claude` and `codex` also work. A full run of `bench/tasks.yaml` starts hundreds of paid sessions: the run above spent $48.73.

<x-command>
$ bun install
$ bun bench/run.ts
$ bun bench/score.ts
$ bun bench/judge.ts
$ bun bench/report.ts
</x-command>

Each stage reads the newest run in `dist/bench/`, or the one named by `--run <id>`. `run.ts`, `score.ts` and `judge.ts` skip work already recorded, so they can be re-run after a failure. The report lands in `dist/bench/<id>/report.html`. A `findings.md` in the run directory becomes the report's Findings section.

`bench/tasks.yaml` sets everything else:

| Key | What it sets |
| --- | --- |
| `harness`, `model` | The writer: `omp`, `claude` or `codex`, and its model. |
| `judgeHarness`, `judgeModel` | The judge. `judgeHarness` defaults to `harness`. A judge from another family, such as `openrouter/~google/gemini-pro-latest`, runs through omp. |
| `seeds`, `concurrency` | Repeats per task and arm, and sessions at once. |
| `repos` | The source repositories, each with its own edit follow-up and the pattern that marks the edit as done. |
| `tasks` | Each task's `id`, `prompt`, the reader's `goal`, and the `repo` it is about (the first repo when omitted). |
| `arms`, `followups` | The arms to run, and the restyle and rebrand prompts. |

To run only some tasks, pass `--tasks` to every stage:

<x-command>
$ bun bench/run.ts --tasks decision
$ bun bench/score.ts --tasks decision
$ bun bench/judge.ts --tasks decision
$ bun bench/report.ts --tasks decision
</x-command>

To re-run only the adhd arm after changing adhd, reuse the other arms' sessions, scores and fact-checks from an earlier run. `--fresh` names the arms to run again; the default is `adhd`.

<x-command>
$ bun bench/run.ts --reuse 2026-12-15T10-05-46 --fresh adhd
</x-command>

To check the judge against people, draw a sample of its rankings after `judge.ts`:

<x-command>
$ bun bench/humans.ts --share 0.2
</x-command>

This writes `ratings.json` in the run directory, with one entry per sampled ranking. Each entry lists the blind folders the judge saw, labelled A, B and C. Fill in `rater` and `ranking` (labels, best first) and run `report.ts` again: the report gains a Human ratings section that compares the people's picks with the judge's.

<x-callout kind="note" title="Codex reports no cost">
`codex exec --json` reports tokens but no dollar cost, so sessions run with the `codex` harness record a cost of $0. Compare Codex runs on tokens.
</x-callout>
