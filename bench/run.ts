#!/usr/bin/env bun
/**
 * Stage 1: run the Claude Code sessions. For each task × arm × seed: write the doc, then two
 * follow-ups (restyle, edit) on copies of the result. Re-running with --run <id> resumes:
 * recorded sessions are skipped, and a doc saved in the wrong folder is moved into place.
 *
 *   bun bench/run.ts [--run <id>]
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { type Arm, bench, BENCH_DIR, claude, copyDir, docPath, type Job, jobs, OUT_DIR, pool, ROOT, readJson, runDir, type Session, type Stage, stageDir, writeJson } from "./lib.ts";

const run = runDir(true);
const repo = join(OUT_DIR, "cache", bench.repo.name);
if (!existsSync(repo)) {
  const clone = Bun.spawnSync(["git", "clone", "--depth", "1", bench.repo.url, repo], { stdout: "inherit", stderr: "inherit" });
  if (!clone.success) throw new Error(`git clone ${bench.repo.url} failed`);
}
const commit = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: repo }).stdout.toString().trim();
const adhdCommit = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: ROOT }).stdout.toString().trim();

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
In this session, write the file the user names instead of the scratch Collection, and skip \`adhd serve\` and the Page URL: the Doc is done when \`adhd check <file>\` exits 0.
${skill}`,
);
const bin = join(run, "bin");
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "adhd"), `#!/bin/sh\nexec bun "${join(ROOT, "src", "cli", "main.ts")}" "$@"\n`);
chmodSync(join(bin, "adhd"), 0o755);
writeJson(join(run, "meta.json"), { model: bench.model, repo: bench.repo, repoCommit: commit, adhdCommit, started: new Date().toISOString() });

const FORMAT: Record<Arm, string> = {
  raw: "Save the doc as one self-contained HTML file at out/doc.html (libraries may load from a CDN).",
  strong: "Save the doc as one self-contained HTML file at out/doc.html (libraries may load from a CDN).",
  adhd: "Save the doc as an adhd Doc at out/doc.md.",
};
const COMMON = "Base it on this repository. Don't ask questions, don't open the file in a browser and don't start servers; the task is done when the file is saved.";
const FOLLOWUP_COMMON = "Don't ask questions, don't open the file in a browser and don't start servers; the task is done when the file is saved.";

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

async function session(job: Job, stage: Stage, prompt: string): Promise<boolean> {
  const dir = stageDir(run, job, stage);
  const doc = join(dir, "ws", docPath(job.arm));
  const recorded = readJson<Session & { produced: boolean; misplaced?: string }>(join(dir, "session.json"));
  if (recorded) {
    if (recorded.produced) return true;
    const misplaced = adopt(join(dir, "ws"), docPath(job.arm));
    if (misplaced) writeJson(join(dir, "session.json"), { ...recorded, produced: true, misplaced });
    return !!misplaced;
  }
  const env: Record<string, string> = {};
  if (job.arm === "adhd") {
    env.PATH = `${bin}:${process.env.PATH}`;
    env.ADHD_HOME = join(dir, "adhd-home");
  }
  const started = Date.now();
  console.log(`start ${job.id} ${stage}`);
  const s = await claude({ prompt, cwd: join(dir, "ws"), model: bench.model, systemFile: systemFiles[job.arm], env, logDir: dir });
  const misplaced = existsSync(doc) ? undefined : adopt(join(dir, "ws"), docPath(job.arm));
  const produced = existsSync(doc);
  writeJson(join(dir, "session.json"), { ...s, produced, misplaced });
  console.log(`done  ${job.id} ${stage}: ${s.ok ? "ok" : `error ${s.error?.slice(0, 120)}`}, doc ${produced ? "saved" : "MISSING"}, $${s.costUSD.toFixed(3)}, ${s.outputTokens} out, ${Math.round((Date.now() - started) / 1000)}s`);
  return produced;
}

await pool(jobs(), bench.concurrency, async (job) => {
  const write = stageDir(run, job, "write");
  if (!existsSync(join(write, "ws"))) copyDir(repo, join(write, "ws"));
  if (!(await session(job, "write", `${job.task.prompt}\n\n${FORMAT[job.arm]} ${COMMON}`))) return;
  await Promise.all(
    (["restyle", "edit"] as const).map(async (stage) => {
      const dir = stageDir(run, job, stage);
      if (!existsSync(join(dir, "ws"))) copyDir(join(write, "ws"), join(dir, "ws"));
      await session(job, stage, `${bench.followups[stage].replace("{doc}", docPath(job.arm))}\n\n${FOLLOWUP_COMMON}`);
    }),
  );
});
console.log(`run: ${run}`);
