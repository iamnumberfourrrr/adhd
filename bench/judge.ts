#!/usr/bin/env bun
/**
 * Stage 3: judge the written docs with a different, stronger model (judgeModel, run by judgeHarness).
 * - Fact-check: text only (no styling to recognise), checked against the repository.
 * - Preference: screenshots plus text of every arm's doc for a task, labels shuffled, run twice
 *   with the order reversed so position bias shows up as disagreement.
 *
 *   bun bench/judge.ts [--run <id>] [--tasks a,b]
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { agent, type Arm, bench, copyDir, type Job, jobs, judgeDir, jsonIn, makeWorkspace, pool, type Repo, readJson, repoCache, runDir, stageDir, writeJson } from "./lib.ts";
import type { Score } from "./score.ts";

const run = runDir();
/** The judge's copy of a repo, made on first use (makeWorkspace returns an existing one). */
const workspace = (repo: Repo) => makeWorkspace(judgeDir(run, repo), repoCache(repo));
/** Judges read the files they judge from paths that don't name the arm. */
const JUDGE_TOOLS = ["read", "grep", "glob", "find"];
function blind(repo: Repo, src: string, ...parts: string[]): string {
  const to = join(`${workspace(repo)}-inputs`, ...parts);
  if (!existsSync(to)) copyDir(src, to);
  return to;
}

export interface FactCheck {
  checked: number;
  wrong: { claim: string; evidence: string }[];
  unsupported: { claim: string; note: string }[];
  coverage: number;
  note: string;
}

export interface Preference {
  ranking: string[];
  scores: Record<string, { content: number; visual: number; overall: number }>;
  reason: string;
}

const scored = (job: Job) => {
  const dir = join(stageDir(run, job, "write"), "score");
  const m = readJson<Score>(join(dir, "metrics.json"));
  return m && !("failure" in m) ? dir : undefined;
};

async function factCheck(job: Job): Promise<void> {
  const out = join(run, "judge", "fact", `${job.id}.json`);
  const dir = scored(job);
  if (existsSync(out) || !dir) return;
  const repo = job.task.repo;
  const text = blind(repo, join(dir, "doc.txt"), `doc-${createHash("sha1").update(job.id).digest("hex").slice(0, 8)}`, "doc.txt");
  const prompt = `You are fact-checking a technical document about the repository in the current directory. The document's text is in ${text}. Its author was asked: "${job.task.prompt}"

1. Find the document's concrete technical claims about ${repo.name}: behaviour, defaults, option and function names, file paths, code it shows. Check each against the source here.
2. Count the claims you checked. List every claim that is wrong (the source contradicts it) or unsupported (stated as fact about ${repo.name} but not found in the source). Ignore claims about other libraries unless they are clearly false.
3. Rate how fully the document covers what the author was asked, from 1 to 5.

Don't modify any files. Reply with only this JSON:
{"checked": <int>, "wrong": [{"claim": "...", "evidence": "..."}], "unsupported": [{"claim": "...", "note": "..."}], "coverage": <1-5>, "note": "<one sentence>"}`;
  const s = await agent({ harness: bench.judgeHarness, prompt, cwd: workspace(repo), model: bench.judgeModel, tools: JUDGE_TOOLS, logDir: join(run, "judge", "logs", `fact-${job.id}`) });
  writeJson(out, { session: s, verdict: jsonIn<FactCheck>(s.result) });
  console.log(`fact ${job.id}: ${jsonIn<FactCheck>(s.result) ? "ok" : "UNPARSED"}`);
}

/** A fixed shuffle per task, so reruns judge the same order. */
function shuffled(arms: Arm[], key: string): Arm[] {
  const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return [...arms].sort((a, b) => hash(key + a) - hash(key + b));
}

async function prefer(taskId: string, seed: number, order: number): Promise<void> {
  const out = join(run, "judge", "pref", `${taskId}.s${seed}.o${order}.json`);
  if (existsSync(out)) return;
  const group = jobs().filter((j) => j.task.id === taskId && j.seed === seed && scored(j));
  const task = group[0]?.task;
  if (!task || group.length < 2) return;
  let arms = shuffled(group.map((j) => j.arm), `${taskId}.${seed}`);
  if (order === 2) arms = arms.reverse();
  const labels = Object.fromEntries(arms.map((arm, i) => [String.fromCharCode(65 + i), arm]));
  const docs = Object.entries(labels).map(([label, arm]) => {
    const dir = scored(group.find((j) => j.arm === arm)!)!;
    const key = `${taskId}.s${seed}.o${order}`;
    const shots = ["desktop-top", "desktop-mid", "desktop-late", "mobile-top"].map((n) => blind(task.repo, join(dir, "shots", `${n}.png`), key, label, `${n}.png`));
    return `${label}: screenshots ${shots.join(", ")}; text ${blind(task.repo, join(dir, "doc.txt"), key, label, "doc.txt")}`;
  });
  const keys = Object.keys(labels);
  const prompt = `${keys.length} documents (${keys.join(", ")}) answer the same request: "${task.prompt}" The reader wants to ${task.goal}.

For each document there are screenshots of how it looks in a browser (desktop at the top, middle and late in the page, then a phone) and its full text:
${docs.join("\n")}

Look at every screenshot with the Read tool and read every text. Judge them as that reader would: how quickly they get what they need, clarity and correctness, layout and visual quality, figures and diagrams, and the phone view. Length alone is not a virtue. Don't modify any files.

Reply with only this JSON:
{"ranking": [best label first], "scores": {${keys.map((k) => `"${k}": {"content": <1-10>, "visual": <1-10>, "overall": <1-10>}`).join(", ")}}, "reason": "<two sentences>"}`;
  const s = await agent({ harness: bench.judgeHarness, prompt, cwd: workspace(task.repo), model: bench.judgeModel, tools: JUDGE_TOOLS, logDir: join(run, "judge", "logs", `pref-${taskId}.s${seed}.o${order}`) });
  writeJson(out, { labels, session: s, verdict: jsonIn<Preference>(s.result) });
  console.log(`pref ${taskId}.s${seed}.o${order}: ${jsonIn<Preference>(s.result)?.ranking.map((l) => labels[l]).join(" > ") ?? "UNPARSED"}`);
}

const prefWork = bench.tasks.flatMap((t) => Array.from({ length: bench.seeds }, (_, i) => [1, 2].map((order) => ({ t: t.id, seed: i + 1, order }))).flat());
await pool<() => Promise<void>>(
  [...jobs().map((j) => () => factCheck(j)), ...prefWork.map((p) => () => prefer(p.t, p.seed, p.order))],
  bench.concurrency,
  (fn) => fn(),
);
