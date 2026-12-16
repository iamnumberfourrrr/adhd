#!/usr/bin/env bun
/**
 * Human ratings for a random sample of the judge's preference rankings, so the judge can be checked
 * against people. Run after judge.ts:
 *
 *   bun bench/humans.ts [--run <id>] [--tasks a,b] [--share 0.2]
 *
 * It writes <run>/ratings.json with one entry per sampled ranking (default: 20%, at least one). Each
 * entry lists the same blind folders the judge saw (screenshots and text, labelled A, B, C), so a
 * rater ranks the docs without knowing the arms. Fill in `rater` and `ranking` (best label first),
 * then run report.ts, which adds a Human ratings section. An existing ratings.json is never overwritten.
 */
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { arg, type Arm, bench, judgeDir, readJson, runDir, writeJson } from "./lib.ts";

/** One human ranking of one judged comparison: `id` is the judge's `judge/pref/<id>.json`, labels are its labels. */
export interface Rating {
  id: string;
  /** Label to the blind folder holding that doc's screenshots and doc.txt. */
  docs: Record<string, string>;
  rater: string;
  /** Labels, best first; empty until rated. */
  ranking: string[];
  note: string;
}

export interface Ratings {
  /** The share of the judge's rankings that were sampled. */
  share: number;
  ratings: Rating[];
}

const run = runDir();
const out = join(run, "ratings.json");
if (existsSync(out)) throw new Error(`${out} exists; rate the entries in it, or move it away to draw a new sample`);
const share = Number(arg("share") ?? "0.2");
const prefDir = join(run, "judge", "pref");
/** `<task>.s<seed>.o<order>`, the judge's name for one ranking. */
const taskOf = (id: string) => bench.tasks.find((t) => t.id === /^(.+)\.s\d+\.o\d+$/.exec(id)?.[1]);
const ids = (existsSync(prefDir) ? readdirSync(prefDir) : [])
  .map((f) => f.replace(/\.json$/, ""))
  .filter((id) => taskOf(id) && readJson<{ verdict?: unknown }>(join(prefDir, `${id}.json`))?.verdict);
if (ids.length === 0) throw new Error("no judged rankings yet: bun bench/judge.ts");
// Fisher-Yates, then the first share of them.
for (let i = ids.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
}
const sample = ids.slice(0, Math.max(1, Math.round(ids.length * share))).sort();
const ratings: Rating[] = sample.map((id) => {
  const task = taskOf(id)!;
  const labels = readJson<{ labels: Record<string, Arm> }>(join(prefDir, `${id}.json`))!.labels;
  const inputs = `${realpathSync(join(judgeDir(run, task.repo), "ws"))}-inputs`;
  return { id, docs: Object.fromEntries(Object.keys(labels).map((l) => [l, join(inputs, id, l)])), rater: "", ranking: [], note: "" };
});
writeJson(out, { share, ratings } satisfies Ratings);
console.log(`${ratings.length} of ${ids.length} rankings sampled: ${out}`);
