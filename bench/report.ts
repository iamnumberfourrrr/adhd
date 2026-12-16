#!/usr/bin/env bun
/**
 * Stage 4: aggregate sessions, scores and verdicts into report.md (an adhd report Doc) and build
 * it to report.html. A findings.md in the run directory, if present, becomes the Findings section, and a
 * ratings.json (human rankings, see humans.ts) adds them next to the judge's.
 *
 *   bun bench/report.ts [--run <id>] [--tasks a,b]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FactCheck, Preference } from "./judge.ts";
import type { Ratings } from "./humans.ts";
import { type Arm, bench, type Group, groupDir, groups, type Harness, type Job, jobs, ROOT, readJson, repos, runDir, type Session, type Stage, stageDir } from "./lib.ts";
import type { Metrics, Score } from "./score.ts";

const run = runDir();
/** Runs from before several repos recorded one `repoCommit`, for the first repo. */
const meta = readJson<{ repos?: Record<string, { commit: string }>; repoCommit?: string; adhdCommit: string; model: string }>(join(run, "meta.json"));
const repoCommit = (name: string) => (meta?.repos?.[name]?.commit ?? (name === bench.repos[0]!.name ? meta?.repoCommit : undefined))?.slice(0, 7) ?? "?";
const HARNESS: Record<Harness, string> = { omp: "omp", claude: "Claude Code", codex: "Codex" };
const repoNames = repos.map((r) => r.name).join(" and ");
const NAME: Record<Arm, string> = { raw: "Raw HTML", strong: "Raw HTML + design brief", adhd: "adhd" };
const arms = bench.arms;

type Recorded = Session & { produced: boolean; misplaced?: string };
const session = (job: Job, stage: Stage) => readJson<Recorded>(join(stageDir(run, job, stage), "session.json"));
const score = (job: Job, stage: Stage) => readJson<Score>(join(stageDir(run, job, stage), "score", "metrics.json"));
const metrics = (job: Job, stage: Stage): Metrics | undefined => {
  const s = score(job, stage);
  return s && !("failure" in s) ? s : undefined;
};
const text = (job: Job, stage: Stage) => {
  const f = join(stageDir(run, job, stage), "score", "doc.txt");
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};
const fact = (job: Job) => readJson<{ verdict?: FactCheck; session: Session }>(join(run, "judge", "fact", `${job.id}.json`));
const prefDir = join(run, "judge", "pref");
const prefs = existsSync(prefDir)
  ? readdirSync(prefDir)
      .filter((f) => bench.tasks.some((t) => t.id === /^(.+)\.s\d+\.o\d+\.json$/.exec(f)?.[1]))
      .map((f) => ({ file: f, ...readJson<{ labels: Record<string, Arm>; verdict?: Preference; session: Session }>(join(prefDir, f))! }))
  : [];

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Number.NaN);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const int = (n: number) => (Number.isNaN(n) ? "–" : Math.round(n).toLocaleString("en-US"));
const usd = (n: number) => (Number.isNaN(n) ? "–" : `$${n.toFixed(2)}`);
const one = (n: number) => (Number.isNaN(n) ? "–" : n.toFixed(1));
const pct = (n: number) => (Number.isNaN(n) ? "–" : `${Math.round(n * 100)}%`);
const delta = (x: number, base: number) => (Number.isNaN(x) || !base ? "–" : `${x >= base ? "+" : ""}${Math.round(((x - base) / base) * 100)}%`);
const table = (head: string[], rows: string[][]) =>
  [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");

const byArm = (arm: Arm) => jobs().filter((j) => j.arm === arm);
const sessions = (arm: Arm, stage: Stage) => byArm(arm).map((j) => session(j, stage)).filter((s): s is Recorded => !!s);
const med = (arm: Arm, stage: Stage, f: (s: Recorded) => number) => median(sessions(arm, stage).map(f));

// Cost
const cost = Object.fromEntries(
  arms.map((arm) => {
    const ms = byArm(arm).map((j) => metrics(j, "write")).filter((m): m is Metrics => !!m);
    const src = byArm(arm).map((j) => score(j, "write")?.source).filter((s) => !!s);
    return [arm, {
      produced: sessions(arm, "write").filter((s) => s.produced).length,
      out: med(arm, "write", (s) => s.outputTokens),
      usd: med(arm, "write", (s) => s.costUSD),
      turns: med(arm, "write", (s) => s.turns),
      minutes: med(arm, "write", (s) => s.durationMs / 60000),
      chars: median(src.map((s) => s.chars)),
      styling: sum(src.map((s) => s.stylingChars)) / Math.max(1, sum(src.map((s) => s.chars))),
      words: median(ms.map((m) => m.words)),
    }];
  }),
) as Record<Arm, { produced: number; out: number; usd: number; turns: number; minutes: number; chars: number; styling: number; words: number }>;

// Pages that work
const health = Object.fromEntries(
  arms.map((arm) => {
    const all = byArm(arm).map((j) => score(j, "write")).filter((s): s is Score => !!s);
    const ms = all.filter((s): s is Metrics => !("failure" in s));
    const seriousAxe = (m: Metrics) => sum(m.axe.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.nodes));
    return [arm, [
      `${all.filter((s) => "failure" in s && s.failure === "build").length} / ${all.filter((s) => "failure" in s && s.failure === "page").length}`,
      `${ms.filter((m) => m.errors.length > 0).length} of ${ms.length}`,
      `${sum(ms.map((m) => m.diagramErrors))}`,
      `${sum(ms.map((m) => m.brokenAnchors.length + m.brokenImages))}`,
      `${ms.filter((m) => m.mobileOverflow).length} of ${ms.length}`,
      `${sum(ms.map(seriousAxe))}`,
      `${ms.filter((m) => Math.abs(m.bgLuminance.light - m.bgLuminance.dark) > 0.3).length} of ${ms.length}`,
      `${median(ms.map((m) => m.diagrams))}`,
    ]];
  }),
) as Record<Arm, string[]>;

// Consistency: distinct values of each fingerprint field across an arm's docs.
const FIELDS = ["font", "size", "lineHeight", "width", "background", "textColor", "headingFont", "headingSize", "link"];
const looks = (arm: Arm) => byArm(arm).map((j) => metrics(j, "write")?.fingerprint).filter((f): f is Record<string, string> => !!f);
const distinct = (arm: Arm, field: string) => new Set(looks(arm).map((f) => f[field])).size;

// Accuracy
const accuracy = Object.fromEntries(
  arms.map((arm) => {
    const v = byArm(arm).map((j) => fact(j)?.verdict).filter((x): x is FactCheck => !!x);
    return [arm, { n: v.length, checked: sum(v.map((x) => x.checked)), wrong: sum(v.map((x) => x.wrong.length)), unsupported: sum(v.map((x) => x.unsupported.length)), coverage: mean(v.map((x) => x.coverage)) }];
  }),
) as Record<Arm, { n: number; checked: number; wrong: number; unsupported: number; coverage: number }>;

// Preference
const judged = prefs.filter((p) => p.verdict);
const pref = Object.fromEntries(
  arms.map((arm) => {
    const ranks: number[] = [];
    const scores: { content: number; visual: number; overall: number }[] = [];
    let first = 0;
    for (const p of judged) {
      const label = Object.keys(p.labels).find((l) => p.labels[l] === arm);
      if (!label) continue;
      const r = p.verdict!.ranking.indexOf(label);
      if (r >= 0) ranks.push(r + 1);
      if (r === 0) first++;
      const s = p.verdict!.scores[label];
      if (s) scores.push(s);
    }
    return [arm, { first, n: ranks.length, rank: mean(ranks), content: mean(scores.map((s) => s.content)), visual: mean(scores.map((s) => s.visual)), overall: mean(scores.map((s) => s.overall)) }];
  }),
) as Record<Arm, { first: number; n: number; rank: number; content: number; visual: number; overall: number }>;
const winner = (p: (typeof judged)[number]) => p.labels[p.verdict!.ranking[0]!];
const pairs = new Map<string, Arm[]>();
for (const p of judged) {
  const key = p.file.replace(/\.o\d\.json$/, "");
  pairs.set(key, [...(pairs.get(key) ?? []), winner(p)!]);
}
const agree = [...pairs.values()].filter((w) => w.length === 2);
const agreeCount = agree.filter(([a, b]) => a === b).length;
// Length check: how often the judge's winner was also the longest doc in its ranking.
const longestWon = judged.filter((p) => {
  const [, taskId, seed] = p.file.match(/^(.+)\.s(\d+)\.o\d\.json$/) ?? [];
  const words = (arm: Arm) => metrics(jobs().find((j) => j.task.id === taskId && j.arm === arm && j.seed === Number(seed))!, "write")?.words ?? 0;
  return words(winner(p)!) === Math.max(...Object.values(p.labels).map(words));
}).length;

// Human ratings of a sample of the same rankings (humans.ts), compared with the judge's on that sample.
const ratings = readJson<Ratings>(join(run, "ratings.json"));
const rated = (ratings?.ratings ?? []).flatMap((r) => {
  const p = judged.find((j) => j.file === `${r.id}.json`);
  return p && r.ranking.length > 0 ? [{ r, p, arms: r.ranking.map((l) => p.labels[l]!) }] : [];
});
const humans = Object.fromEntries(
  arms.map((arm) => {
    const ranks = rated.map((x) => x.arms.indexOf(arm) + 1).filter((n) => n > 0);
    return [arm, { first: rated.filter((x) => x.arms[0] === arm).length, rank: mean(ranks), judgeFirst: rated.filter((x) => winner(x.p) === arm).length }];
  }),
) as Record<Arm, { first: number; rank: number; judgeFirst: number }>;
const humanSection = ratings
  ? `\n## Human ratings\n\n${rated.length} of the ${ratings.ratings.length} sampled rankings (${pct(ratings.share)} of the judge's) are rated, by ${new Set(rated.map((x) => x.r.rater || "?")).size} rater(s), from the same blind screenshots and text the judge saw. The humans picked the judge's winner in ${rated.filter((x) => x.arms[0] === winner(x.p)).length} of ${rated.length}.\n\n${table(["", ...arms.map((a) => NAME[a])], [
      ["First place (humans)", ...arms.map((a) => `${humans[a].first} of ${rated.length}`)],
      ["Mean rank (humans)", ...arms.map((a) => one(humans[a].rank))],
      ["First place (judge, same rankings)", ...arms.map((a) => `${humans[a].judgeFirst} of ${rated.length}`)],
    ])}\n${rated.filter((x) => x.r.note).map((x) => `\n- **${x.r.id}** (${x.r.rater || "?"}): ${x.arms.map((a) => NAME[a]).join(" > ")}. ${x.r.note}`).join("")}\n`
  : "";

// Follow-ups
const followups = Object.fromEntries(
  arms.map((arm) => {
    const restyled = byArm(arm).map((j) => metrics(j, "restyle")).filter((m): m is Metrics => !!m);
    const edited = byArm(arm).flatMap((j) => {
      const m = metrics(j, "edit");
      return m ? [{ m, before: metrics(j, "write")?.diagrams ?? 0, text: text(j, "edit"), check: j.task.repo.editCheck }] : [];
    });
    return [arm, {
      restyleUsd: med(arm, "restyle", (s) => s.costUSD),
      restyleOut: med(arm, "restyle", (s) => s.outputTokens),
      darkLight: restyled.filter((m) => m.bgLuminance.light < 0.2).length,
      darkDark: restyled.filter((m) => m.bgLuminance.dark < 0.2).length,
      serif: restyled.filter((m) => m.serif).length,
      restyled: restyled.length,
      editUsd: med(arm, "edit", (s) => s.costUSD),
      editOut: med(arm, "edit", (s) => s.outputTokens),
      editDone: edited.filter((e) => new RegExp(e.check, "i").test(e.text) && e.m.diagrams > e.before).length,
      edited: edited.length,
    }];
  }),
) as Record<Arm, { restyleUsd: number; restyleOut: number; darkLight: number; darkDark: number; serif: number; restyled: number; editUsd: number; editOut: number; editDone: number; edited: number }>;

// Rebrand: one session per arm and seed over all of its docs; on brand = body links (and, separately, headings) in the brand colour.
const BRAND = (bench.followups.rebrand.match(/#([0-9a-f]{6})/i)?.[1] ?? "000000").match(/../g)!.map((h) => Number.parseInt(h, 16));
const onBrand = (rgb: string) => {
  const c = (rgb.match(/\d+/g) ?? []).map(Number);
  return c.length >= 3 && BRAND.every((v, i) => Math.abs(v - c[i]!) <= 12);
};
const rebrandDir = (g: Group) => join(groupDir(run, g), "rebrand");
const rebrand = Object.fromEntries(
  arms.map((arm) => {
    const runs = groups().filter((g) => g.arm === arm).flatMap((g) => {
      const s = readJson<Recorded>(join(rebrandDir(g), "session.json"));
      if (!s) return [];
      const looks = g.tasks.map((t) => readJson<Score>(join(rebrandDir(g), `score-${t.id}`, "metrics.json"))).map((m) => (m && !("failure" in m) ? m.fingerprint : undefined));
      return [{ s, looks }];
    });
    const looks = runs.flatMap((r) => r.looks);
    const same = (l: (Record<string, string> | undefined)[]) => l.every((f) => f && ["link", "headingColor", "font", "headingFont", "headingSize"].every((k) => f[k] === l[0]?.[k]));
    return [arm, {
      usd: median(runs.map((r) => r.s.costUSD)),
      out: median(runs.map((r) => r.s.outputTokens)),
      onBrand: looks.filter((f) => f && onBrand(f.link ?? "")).length,
      headings: looks.filter((f) => f && onBrand(f.headingColor ?? "")).length,
      docs: looks.length,
      same: runs.filter((r) => same(r.looks)).length,
      runs: runs.length,
    }];
  }),
) as Record<Arm, { usd: number; out: number; onBrand: number; headings: number; docs: number; same: number; runs: number }>;

const allSessions = [
  ...jobs().flatMap((j) => (["write", "restyle", "edit"] as const).map((s) => session(j, s))),
  ...groups().map((g) => readJson<Recorded>(join(rebrandDir(g), "session.json"))),
].filter((s): s is Recorded => !!s);
const judgeSessions = [...jobs().map((j) => fact(j)?.session), ...prefs.map((p) => p.session)].filter((s): s is Session => !!s);
const base = arms.includes("raw") ? "raw" : arms[0]!;
const findings = join(run, "findings.md");

const md = `---
title: "adhd vs raw Claude: benchmark"
summary: "${bench.tasks.length} tasks × ${arms.length} arms × ${bench.seeds} seed(s) on ${bench.model}, judged by ${bench.judgeModel}."
---

# adhd vs raw Claude: benchmark

<x-tldr>
On ${bench.tasks.length} documentation tasks about ${repoNames}, written by ${bench.model}, adhd's median output was ${int(cost.adhd.out)} tokens per doc against ${int(cost.raw.out)} for raw HTML (${delta(cost.adhd.out, cost.raw.out)}) and ${int(cost.strong.out)} with a design brief (${delta(cost.adhd.out, cost.strong.out)}). Median cost per doc: ${usd(cost.adhd.usd)}, ${usd(cost.raw.usd)} and ${usd(cost.strong.usd)}. The judge put adhd first in ${pref.adhd.first} of ${pref.adhd.n} rankings.
</x-tldr>

<x-stats caption="adhd against ${NAME[base]}, median per doc">
<x-stat label="Output tokens" value="${int(cost.adhd.out)}" delta="${delta(cost.adhd.out, cost[base].out)}" better="down" />
<x-stat label="Cost per doc" value="${usd(cost.adhd.usd)}" delta="${delta(cost.adhd.usd, cost[base].usd)}" better="down" />
<x-stat label="Restyle cost" value="${usd(followups.adhd.restyleUsd)}" delta="${delta(followups.adhd.restyleUsd, followups[base].restyleUsd)}" better="down" />
<x-stat label="Judge's first place" value="${pref.adhd.first} of ${pref.adhd.n}" />
</x-stats>

## Setup

${table(["Setting", "Value"], [
  ["Writer", `\`${bench.model}\` through ${HARNESS[bench.harness]}, headless, no skills, rules, MCP, memory or user settings`],
  ["Judge", `\`${bench.judgeModel}\` through ${HARNESS[bench.judgeHarness]}`],
  ["Source", `${repos.map((r) => `[${r.name}](${r.url}) at \`${repoCommit(r.name)}\``).join(", ")}; adhd at \`${meta?.adhdCommit.slice(0, 7) ?? "?"}\``],
  ["Tasks", bench.tasks.map((t) => t.id).join(", ")],
  ["Arms", arms.map((a) => NAME[a]).join(", ")],
  ["Sessions", `${allSessions.length} writing (${usd(sum(allSessions.map((s) => s.costUSD)))}), ${judgeSessions.length} judging (${usd(sum(judgeSessions.map((s) => s.costUSD)))})`],
])}

The arms differ only in what is appended to ${HARNESS[bench.harness]}'s system prompt: nothing (${NAME.raw}), a ${int(readFileSync(join(run, "arms", "strong.md"), "utf8").length)}-character design brief (${NAME.strong}), or the adhd skill, ${int(readFileSync(join(run, "arms", "adhd.md"), "utf8").length)} characters, with \`adhd\` on PATH (adhd). adhd Docs are built to HTML by the harness, which costs no model tokens.

## Cost of writing a doc

<x-chart type="bar" caption="Output tokens per doc" unit=" tok">
${table(["Task", ...arms.map((a) => NAME[a])], bench.tasks.map((t) => [t.id, ...arms.map((a) => `${median(jobs().filter((j) => j.task.id === t.id && j.arm === a).map((j) => session(j, "write")?.outputTokens ?? Number.NaN).filter((n) => !Number.isNaN(n)))}`)]))}
</x-chart>

${table(["Median per doc", ...arms.map((a) => NAME[a])], [
  ["Docs saved", ...arms.map((a) => `${cost[a].produced} of ${byArm(a).length}`)],
  ["Saved in the wrong folder", ...arms.map((a) => `${sessions(a, "write").filter((s) => s.misplaced).length}`)],
  ["Output tokens", ...arms.map((a) => int(cost[a].out))],
  ["Cost", ...arms.map((a) => usd(cost[a].usd))],
  ["Turns", ...arms.map((a) => int(cost[a].turns))],
  ["Minutes", ...arms.map((a) => one(cost[a].minutes))],
  ["Authored characters", ...arms.map((a) => int(cost[a].chars))],
  ["Share spent on styling", ...arms.map((a) => pct(cost[a].styling))],
  ["Words a reader sees", ...arms.map((a) => int(cost[a].words))],
])}

## Pages that work

The same checks run on every page in headless Chrome: load errors, Mermaid failures, links to missing anchors, sideways scrolling on a 390 px phone, and axe WCAG 2 A/AA violations.

${table(
  ["", ...arms.map((a) => NAME[a])],
  ["Build refused / page hung", "Pages with console or load errors", "Diagram failures", "Broken anchors and images", "Phone overflow", "Serious or critical axe issues (elements)", "Follows the system dark mode", "Diagrams per page (median)"].map((label, i) => [
    label,
    ...arms.map((a) => health[a][i]!),
  ]),
)}

## Consistency

How many different values each style property took across an arm's ${bench.tasks.length * bench.seeds} docs. One means every doc looks the same.

${table(["Property", ...arms.map((a) => NAME[a])], FIELDS.map((f) => [f, ...arms.map((a) => `${distinct(a, f)}`)]))}

## Accuracy

${bench.judgeModel} checked each doc's text (no styling) against the source.

${table(["", ...arms.map((a) => NAME[a])], [
  ["Docs checked", ...arms.map((a) => `${accuracy[a].n}`)],
  ["Claims checked", ...arms.map((a) => `${accuracy[a].checked}`)],
  ["Wrong claims", ...arms.map((a) => `${accuracy[a].wrong}`)],
  ["Unsupported claims", ...arms.map((a) => `${accuracy[a].unsupported}`)],
  ["Coverage of the ask (1-5)", ...arms.map((a) => one(accuracy[a].coverage))],
])}

## Reader preference

${bench.judgeModel} ranked each task's docs from screenshots and text, with labels shuffled and file paths that don't name the arm, twice per task in reversed order. The two orders picked the same winner in ${agreeCount} of ${agree.length} tasks, and the longest doc won ${longestWon} of ${judged.length} rankings.

${table(["", ...arms.map((a) => NAME[a])], [
  ["First place", ...arms.map((a) => `${pref[a].first} of ${pref[a].n}`)],
  ["Mean rank (1 is best)", ...arms.map((a) => one(pref[a].rank))],
  ["Content (1-10)", ...arms.map((a) => one(pref[a].content))],
  ["Visual (1-10)", ...arms.map((a) => one(pref[a].visual))],
  ["Overall (1-10)", ...arms.map((a) => one(pref[a].overall))],
])}

${judged.map((p) => `- **${p.file.replace(/\.json$/, "")}**: ${p.verdict!.ranking.map((l) => NAME[p.labels[l]!]).join(" > ")}. ${p.verdict!.reason}`).join("\n")}
${humanSection}
## Follow-ups

Fresh sessions on a copy of each finished doc. Restyle: "${bench.followups.restyle.replace("{doc}", "…").trim()}" ${repos.map((r) => `Edit${repos.length > 1 ? ` (${r.name})` : ""}: "${r.edit.replace("{doc}", "…").trim()}"`).join(" ")}

${table(["", ...arms.map((a) => NAME[a])], [
  ["Restyle: median cost", ...arms.map((a) => usd(followups[a].restyleUsd))],
  ["Restyle: median output tokens", ...arms.map((a) => int(followups[a].restyleOut))],
  ["Dark with the OS in light mode", ...arms.map((a) => `${followups[a].darkLight} of ${followups[a].restyled}`)],
  ["Dark with the OS in dark mode", ...arms.map((a) => `${followups[a].darkDark} of ${followups[a].restyled}`)],
  ["Serif body text", ...arms.map((a) => `${followups[a].serif} of ${followups[a].restyled}`)],
  ["Edit: median cost", ...arms.map((a) => usd(followups[a].editUsd))],
  ["Edit: median output tokens", ...arms.map((a) => int(followups[a].editOut))],
  ["Edit added the section and a diagram", ...arms.map((a) => `${followups[a].editDone} of ${followups[a].edited}`)],
])}

## Rebrand

One session per arm, seed and repo over all of its docs about that repo: "${bench.followups.rebrand.replace("{docs}", "…").trim()}"

${table(["", ...arms.map((a) => NAME[a])], [
  ["Median cost", ...arms.map((a) => usd(rebrand[a].usd))],
  ["Median output tokens", ...arms.map((a) => int(rebrand[a].out))],
  ["Docs with brand-coloured links", ...arms.map((a) => `${rebrand[a].onBrand} of ${rebrand[a].docs}`)],
  ["Docs with brand-coloured headings", ...arms.map((a) => `${rebrand[a].headings} of ${rebrand[a].docs}`)],
  ["Sessions whose docs all look the same", ...arms.map((a) => `${rebrand[a].same} of ${rebrand[a].runs}`)],
])}
${existsSync(findings) ? `\n## Findings\n\n${readFileSync(findings, "utf8").trim()}\n` : ""}`;

writeFileSync(join(run, "report.md"), md);
const build = Bun.spawnSync(["bun", join(ROOT, "src", "cli", "main.ts"), "build", join(run, "report.md"), "--out", join(run, "report.html")], { stdout: "inherit", stderr: "inherit" });
process.exit(build.exitCode ?? 1);
