#!/usr/bin/env bun
/**
 * Stage 1: run the Claude Code sessions. For each task × arm × seed: write the doc, then two
 * follow-ups (restyle, edit) on copies of the result. Then, per arm × seed, one rebrand session
 * over all of that arm's docs at once.
 *
 *   bun bench/run.ts [--run <id>] [--tasks a,b] [--reuse <id> [--fresh adhd,…]]
 *
 * --run resumes a run: recorded sessions are skipped, and a doc saved in the wrong folder is moved
 * into place. --reuse copies every job of the arms not listed in --fresh (default: adhd) from an
 * earlier run, with their scores and fact-checks, so only the fresh arms spend sessions. --tasks limits
 * the run to those task IDs.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { agent, type Arm, arg, bench, BENCH_DIR, copyDir, docPath, type Group, groupDir, groups, type Job, jobs, makeWorkspace, OUT_DIR, pool, ROOT, readJson, rebrandDoc, repoCache, repos, runDir, type Session, stageDir, writeJson } from "./lib.ts";

const run = runDir(true);
for (const repo of repos) {
  if (existsSync(repoCache(repo))) continue;
  const clone = Bun.spawnSync(["git", "clone", "--depth", "1", repo.url, repoCache(repo)], { stdout: "inherit", stderr: "inherit" });
  if (!clone.success) throw new Error(`git clone ${repo.url} failed`);
}

const reuse = arg("reuse");
const fresh = new Set((arg("fresh") ?? "adhd").split(","));
if (reuse) {
  const from = join(OUT_DIR, reuse);
  if (!existsSync(from)) throw new Error(`--reuse: no run ${from}`);
  const harness = readJson<{ harness?: string }>(join(from, "meta.json"))?.harness ?? "claude";
  if (harness !== bench.harness) throw new Error(`--reuse: ${reuse} ran on ${harness}, this run on ${bench.harness}; sessions from different harnesses are not comparable`);
  for (const job of jobs().filter((j) => !fresh.has(j.arm))) {
    const src = join(from, "jobs", job.id);
    if (!existsSync(src) || existsSync(join(run, "jobs", job.id))) continue;
    copyDir(src, join(run, "jobs", job.id));
    const fact = join(from, "judge", "fact", `${job.id}.json`);
    if (existsSync(fact)) copyDir(fact, join(run, "judge", "fact", `${job.id}.json`));
  }
  for (const g of groups().filter((g) => !fresh.has(g.arm))) {
    const src = groupDir(from, g);
    if (existsSync(src) && !existsSync(groupDir(run, g))) copyDir(src, groupDir(run, g));
  }
}

if (!existsSync(join(run, "meta.json"))) {
  const head = (cwd: string) => Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd }).stdout.toString().trim();
  const repoMeta = Object.fromEntries(repos.map((r) => [r.name, { url: r.url, commit: head(repoCache(r)) }]));
  writeJson(join(run, "meta.json"), { harness: bench.harness, model: bench.model, repos: repoMeta, tasks: bench.tasks.map((t) => t.id), adhdCommit: head(ROOT), reusedFrom: reuse, freshArms: reuse ? [...fresh] : undefined, started: new Date().toISOString() });
}

// The arms differ only in the text appended to the system prompt (and adhd on PATH for the adhd arm).
mkdirSync(join(run, "arms"), { recursive: true });
const skill = readFileSync(join(ROOT, "skill", "SKILL.md"), "utf8").replace(/^---\n[\s\S]*?\n---\n/, "");
const systemFiles: Record<Arm, string | undefined> = {
  raw: undefined,
  strong: join(run, "arms", "strong.md"),
  adhd: join(run, "arms", "adhd.md"),
};
writeFileSync(systemFiles.strong!, readFileSync(join(BENCH_DIR, "arms", "strong.md"), "utf8"));
writeFileSync(
  systemFiles.adhd!,
  `The adhd skill is installed. Its directory is ${join(ROOT, "skill")}; links in it (recipes/…) are relative to that directory. The \`adhd\` command is on PATH.
In this session, write the files the user names instead of the scratch Collection, and skip \`adhd serve\` and the Page URL: a Doc is done when \`adhd check <file>\` exits 0.
${skill}`,
);
const bin = join(run, "bin");
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "adhd"), `#!/bin/sh\nexec bun "${join(ROOT, "src", "cli", "main.ts")}" "$@"\n`);
chmodSync(join(bin, "adhd"), 0o755);

const FORMAT: Record<Arm, string> = {
  raw: "Save the doc as one self-contained HTML file at out/doc.html (libraries may load from a CDN).",
  strong: "Save the doc as one self-contained HTML file at out/doc.html (libraries may load from a CDN).",
  adhd: "Save the doc as an adhd Doc at out/doc.md.",
};
const COMMON = "Base it on this repository. Don't ask questions, don't open the file in a browser and don't start servers; the task is done when the file is saved.";
const FOLLOWUP_COMMON = "Don't ask questions, don't open files in a browser and don't start servers; the task is done when the files are saved.";

/**
 * A doc saved under a subdirectory (the agent changed directory first) is moved, with its `out/`
 * folder, to where the prompt asked. Returns the workspace-relative path it was found at.
 */
function adopt(ws: string, rel: string): string | undefined {
  const found = Bun.spawnSync(["find", ws, "-path", `*/${rel}`, "-not", "-path", "*/.git/*"]).stdout.toString().split("\n").find(Boolean);
  if (!found || existsSync(join(ws, "out"))) return undefined;
  renameSync(dirname(found), join(ws, "out"));
  return relative(ws, found);
}

type Recorded = Session & { produced: boolean; misplaced?: string };

/** Writers get the file and shell tools Claude Code's runs had; no subagents, web or eval. */
const WRITER_TOOLS = ["read", "bash", "edit", "write", "glob", "grep", "find"];

/** One session in `dir/ws`; `docs` are the files it must leave behind. Returns whether they exist. */
async function session(label: string, dir: string, arm: Arm, prompt: string, docs: string[]): Promise<boolean> {
  const ws = realpathSync(join(dir, "ws"));
  const recorded = readJson<Recorded>(join(dir, "session.json"));
  if (recorded) {
    if (recorded.produced) return true;
    const misplaced = docs.length === 1 ? adopt(ws, docs[0]!) : undefined;
    if (misplaced) writeJson(join(dir, "session.json"), { ...recorded, produced: true, misplaced });
    return !!misplaced;
  }
  const env: Record<string, string> = {};
  if (arm === "adhd") {
    env.PATH = `${bin}:${process.env.PATH}`;
    env.ADHD_HOME = join(dir, "adhd-home");
  }
  const started = Date.now();
  console.log(`start ${label}`);
  const s = await agent({ harness: bench.harness, prompt, cwd: ws, model: bench.model, systemFile: systemFiles[arm], tools: WRITER_TOOLS, env, logDir: dir });
  const misplaced = docs.length === 1 && !existsSync(join(ws, docs[0]!)) ? adopt(ws, docs[0]!) : undefined;
  const produced = docs.every((d) => existsSync(join(ws, d)));
  writeJson(join(dir, "session.json"), { ...s, produced, misplaced });
  console.log(`done  ${label}: ${s.ok ? "ok" : `error ${s.error?.slice(0, 120)}`}, ${produced ? "saved" : "MISSING"}${misplaced ? ` (was at ${misplaced})` : ""}, $${s.costUSD.toFixed(3)}, ${s.outputTokens} out, ${Math.round((Date.now() - started) / 1000)}s`);
  return produced;
}

async function job(j: Job): Promise<void> {
  const write = stageDir(run, j, "write");
  makeWorkspace(write, repoCache(j.task.repo));
  if (!(await session(`${j.id} write`, write, j.arm, `${j.task.prompt}\n\n${FORMAT[j.arm]} ${COMMON}`, [docPath(j.arm)]))) return;
  await Promise.all(
    (["restyle", "edit"] as const).map(async (stage) => {
      const dir = stageDir(run, j, stage);
      makeWorkspace(dir, join(write, "ws"));
      const followup = stage === "edit" ? j.task.repo.edit : bench.followups.restyle;
      await session(`${j.id} ${stage}`, dir, j.arm, `${followup.replace("{doc}", docPath(j.arm))}\n\n${FOLLOWUP_COMMON}`, [docPath(j.arm)]);
    }),
  );
}

/** One session restyling every doc an arm wrote for a seed about one repo, in one workspace. */
async function rebrand(g: Group): Promise<void> {
  const { arm, seed } = g;
  const mine = jobs().filter((j) => j.arm === arm && j.seed === seed && j.task.repo === g.repo);
  if (!mine.every((j) => readJson<Recorded>(join(stageDir(run, j, "write"), "session.json"))?.produced)) return;
  const dir = join(groupDir(run, g), "rebrand");
  const created = !existsSync(join(dir, "ws"));
  const ws = makeWorkspace(dir, repoCache(g.repo));
  if (created) {
    mkdirSync(join(ws, "out"), { recursive: true });
    for (const j of mine) copyDir(join(stageDir(run, j, "write"), "ws", docPath(arm)), join(ws, rebrandDoc(arm, j.task.id)));
  }
  const docs = mine.map((j) => rebrandDoc(arm, j.task.id));
  await session(`${g.repo.name}.${arm}.s${seed} rebrand`, dir, arm, `${bench.followups.rebrand.replace("{docs}", docs.join(", "))}\n\n${FOLLOWUP_COMMON}`, docs);
}

await pool(jobs(), bench.concurrency, job);
await pool(groups(), bench.concurrency, rebrand);
console.log(`run: ${run}`);
