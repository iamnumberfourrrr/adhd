import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

export const ROOT = resolve(import.meta.dir, "..");
export const BENCH_DIR = join(ROOT, "bench");
export const OUT_DIR = join(ROOT, "dist", "bench");
export const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export type Arm = "raw" | "strong" | "adhd";
export type Stage = "write" | "restyle" | "edit";
export const STAGES: Stage[] = ["write", "restyle", "edit"];

export interface Task {
  id: string;
  goal: string;
  prompt: string;
}

export interface Bench {
  model: string;
  judgeModel: string;
  seeds: number;
  concurrency: number;
  repo: { name: string; url: string };
  arms: Arm[];
  tasks: Task[];
  followups: { restyle: string; edit: string };
}

export const bench = parse(readFileSync(join(BENCH_DIR, "tasks.yaml"), "utf8")) as Bench;

/** One writing job: a task done by an arm, repeated per seed. Follow-up stages start from its output. */
export interface Job {
  task: Task;
  arm: Arm;
  seed: number;
  id: string;
}

export function jobs(): Job[] {
  const out: Job[] = [];
  for (let seed = 1; seed <= bench.seeds; seed++)
    for (const task of bench.tasks)
      for (const arm of bench.arms) out.push({ task, arm, seed, id: `${task.id}.${arm}.s${seed}` });
  return out;
}

export const docPath = (arm: Arm) => (arm === "adhd" ? "out/doc.md" : "out/doc.html");

/** The run directory: `--run <id>` or the newest run. */
export function runDir(create = false): string {
  const i = process.argv.indexOf("--run");
  const given = i >= 0 ? process.argv[i + 1] : undefined;
  if (given) return join(OUT_DIR, given);
  if (create) return join(OUT_DIR, new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
  const runs = existsSync(OUT_DIR) ? readdirSync(OUT_DIR).filter((d) => /^\d{4}-/.test(d)).sort() : [];
  const last = runs.at(-1);
  if (!last) throw new Error("no run yet: bun bench/run.ts");
  return join(OUT_DIR, last);
}

export const stageDir = (run: string, job: Job, stage: Stage) => join(run, "jobs", job.id, stage);

export function readJson<T>(path: string): T | undefined {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : undefined;
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function copyDir(from: string, to: string): void {
  mkdirSync(join(to, ".."), { recursive: true });
  cpSync(from, to, { recursive: true });
}

/** What `claude -p --output-format json` reports, reduced to the numbers the benchmark compares. */
export interface Session {
  ok: boolean;
  error?: string;
  costUSD: number;
  outputTokens: number;
  inputTokens: number;
  turns: number;
  durationMs: number;
  result: string;
}

interface ClaudeJson {
  is_error?: boolean;
  result?: string;
  total_cost_usd?: number;
  num_turns?: number;
  duration_ms?: number;
  modelUsage?: Record<string, { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number }>;
}

export interface ClaudeOptions {
  prompt: string;
  cwd: string;
  model: string;
  /** Appended to Claude Code's system prompt; the only thing that differs between arms. */
  systemFile?: string;
  env?: Record<string, string>;
  logDir: string;
  timeoutMs?: number;
}

/**
 * Run one headless Claude Code session, isolated from the user's setup: project settings only,
 * no skills or slash commands, no MCP servers, permissions bypassed inside the throwaway workspace.
 */
export async function claude(o: ClaudeOptions): Promise<Session> {
  const args = [
    "claude", "-p", o.prompt,
    "--model", o.model,
    "--output-format", "json",
    "--disable-slash-commands",
    "--setting-sources", "project",
    "--strict-mcp-config",
    "--dangerously-skip-permissions",
    ...(o.systemFile ? ["--append-system-prompt-file", o.systemFile] : []),
  ];
  mkdirSync(o.logDir, { recursive: true });
  writeFileSync(join(o.logDir, "prompt.txt"), o.prompt);
  const proc = Bun.spawn(args, { cwd: o.cwd, env: { ...process.env, ...o.env }, stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => proc.kill(), o.timeoutMs ?? 25 * 60_000);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  await proc.exited;
  clearTimeout(timer);
  writeFileSync(join(o.logDir, "claude.json"), stdout);
  if (stderr) writeFileSync(join(o.logDir, "claude.stderr"), stderr);
  let json: ClaudeJson;
  try {
    json = JSON.parse(stdout) as ClaudeJson;
  } catch {
    return { ok: false, error: `exit ${proc.exitCode}: ${stderr.slice(0, 500) || stdout.slice(0, 500)}`, costUSD: 0, outputTokens: 0, inputTokens: 0, turns: 0, durationMs: 0, result: "" };
  }
  const usage = Object.values(json.modelUsage ?? {});
  return {
    ok: !json.is_error,
    error: json.is_error ? json.result : undefined,
    costUSD: json.total_cost_usd ?? 0,
    outputTokens: usage.reduce((s, u) => s + u.outputTokens, 0),
    inputTokens: usage.reduce((s, u) => s + u.inputTokens + u.cacheReadInputTokens + u.cacheCreationInputTokens, 0),
    turns: json.num_turns ?? 0,
    durationMs: json.duration_ms ?? 0,
    result: json.result ?? "",
  };
}

/** Run `fn` over `items` with at most `limit` in flight. */
export async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
    }),
  );
}

/** The first JSON object in a model's reply. */
export function jsonIn<T>(text: string): T | undefined {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return undefined;
  }
}
