---
title: adhd v1 build report
order: 9
summary: What the v1 swarm built, the test and size numbers at the end of the build, and the five open follow-ups with their severities.
status: stable
---

# adhd v1 build report

<x-callout kind="note" title="Historical">
This page records the state at the end of the v1 build; its numbers are not kept current. For open work, see [the backlog](backlog.md).
</x-callout>

<x-tldr>
Nine workers built adhd v1 in three waves. Final main has **266 tests** across 21 files, **29 Components**, 5 Themes and 7 Recipes, and `adhd check` on all 7 Recipes takes 0.6 s. The one medium finding is that sketch diagrams are 10–20× larger than plain ones; the other four are low or info.
</x-tldr>

## Headline numbers

<x-stats caption="Final main, v1">
<x-stat label="Tests" value="266" />
<x-stat label="expect() calls" value="7,369" />
<x-stat label="Test run" value="~11 s" />
<x-stat label="Components" value="29" />
<x-stat label="Themes" value="5" />
<x-stat label="Recipes" value="7" />
</x-stats>

## How the build went

Nine workers ran in three waves. The test counts below are per branch, so they do not add up to the final total of 266.

<x-chart type="bar" caption="Tests per branch" unit=" tests">
| Branch | Tests |
| ------ | ----- |
| themes | 38 |
| slice1 | 66 |
| slice2 | 119 |
| slice3 | 226 |
| slice4a | 140 |
| slice4b | 125 |
| slice5 | 142 |
| slice6 | 259 |
| slice7 | 120 |
</x-chart>

## Sizes

Sketch diagrams cost the most bytes. A sketch sequence diagram is 58 KB against 5 KB for the plain look.

<x-chart type="bar" caption="Sequence diagram size, sketch vs plain" unit=" KB">
| Look  | Size |
| ----- | ---- |
| Sketch | 58 |
| Plain  | 5  |
</x-chart>

Fonts are subset to the glyphs a Doc uses, which shrinks each one a lot.

<x-chart type="bar" caption="Bundled font size, full vs subset" unit=" KB">
| Font | Full | Subset |
| ---- | ---- | ------ |
| Source Serif 4 | 429 | 68 |
| Inter | 352 | 36 |
| JetBrains Mono | 114 | 29 |
</x-chart>

## Timings

| Measure | Result |
| --- | --- |
| `adhd check` on all 7 Recipes | 0.6 s |
| Full Collection build | 1.0 s |
| Single-file architecture Page | 187 KB |

## Findings

<x-finding severity="medium" id="F-1" title="Sketch SVGs are 10–20× larger than plain ones">
roughjs strokes every shape twice and hatches fills, so a sketch diagram is 10–20× the size of the plain one.

Evidence:
- The sketch sequence diagram is 58 KB; the plain one is 5 KB.

Recommendation:
Accepted for v1 (see [the plan](plan.md)). A lighter sketch with single strokes and solid fills would shrink it, but would change the look, so it needs a decision first.
</x-finding>

<x-finding severity="low" id="F-2" title="Pie slices, sankey links and xychart lines are not sketched">
Pie slices, sankey links and xychart lines keep the plain look in a sketch diagram.

Evidence:
- Listed as not sketched in the v1 build follow-ups (see [the plan](plan.md#open-follow-ups)).

Recommendation:
Add sketching for these shapes in a follow-up.
</x-finding>

<x-finding severity="low" id="F-3" title="Errors in ctx.renderMarkdown text report the tag position">
When a Component's children are rewritten by `ctx.renderMarkdown`, an error is reported at the position of the enclosing tag, not at the line of the mistake inside the text.

Evidence:
- `proscons` joins indented continuation lines before it calls `ctx.renderMarkdown`, so the text no longer matches the source and its problems fall back to the `<x-proscons>` position.

Recommendation:
Map errors from rewritten text back to their source position.
</x-finding>

<x-finding severity="low" id="F-4" title="The tabs client.js has only a manual test">
The interactive `client.js` for `tabs` is covered by a manual test only, so a regression would not be caught automatically.

Evidence:
- `package.json` has no DOM test library, and no file in `test/` loads `src/components/tabs/client.js`. The keyboard behavior was checked by hand in WebKit.

Recommendation:
Add an automated test for the tab behaviour.
</x-finding>

<x-finding severity="info" id="F-5" title="Gantt labels render small at 1200px width">
At 1200px wide, Gantt chart labels render small.

Evidence:
- Reported at 1200px width in the v1 build review.

Recommendation:
Check label sizing at this width before relying on Gantt diagrams in reports.
</x-finding>

## Next steps

<x-callout kind="note" title="Open follow-ups">
The same five follow-ups are tracked in the [plan](plan.md#open-follow-ups). Only F-1 is medium; the rest can wait for the next diagram or Component work.
</x-callout>
