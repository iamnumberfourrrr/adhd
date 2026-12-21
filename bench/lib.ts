import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { parse } from "yaml";

export const ROOT = resolve(import.meta.dirname, "..");
export const BENCH_DIR = join(ROOT, "bench");
export const OUT_DIR = join(ROOT, "dist", "bench");
/** Session workspaces live here, so nothing in the path an agent sees names this repo. */
const WS_ROOT = join(realpathSync(tmpdir()), "docbench");
export const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export type Arm = "raw" | "strong" | "adhd";
export type Stage = "write" | "restyle" | "edit";
export const STAGES: Stage[] = ["write", "restyle", "edit"];
/** The headless agent CLI a session runs in. Runs from different harnesses are not comparable. */
export type Harness = "omp" | "claude" | "codex";

/** A source repository the docs are written about. */
export interface Repo {
  name: string;
  url: string;
  /** The edit follow-up for docs about this repo; `{doc}` is the doc's path. */
  edit: string;
  /** A pattern (case-insensitive) the edited doc's text must contain for the edit to count as done. */
  editCheck: string;
}

export interface Task {
  id: string;
  goal: string;
  prompt: string;
  repo: Repo;
}

interface BenchFile {
  harness: Harness;
  model: string;
  /** The judge's harness; defaults to `harness`, so a judge from another family can run elsewhere. */
  judgeHarness?: Harness;
  judgeModel: string;
  seeds: number;
  concurrency: number;
  repos: Repo[];
  arms: Arm[];
  /** `repo` names one of `repos`; omitted means the first. */
  tasks: (Omit<Task, "repo"> & { repo?: string })[];
  followups: { restyle: string; rebrand: string };
}

export interface Bench extends Omit<BenchFile, "tasks" | "judgeHarness"> {
  judgeHarness: Harness;
  tasks: Task[];
}

/** The value after `--<name>` on the command line. */
export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function loadBench(): Bench {
  const file = parse(readFileSync(join(BENCH_DIR, "tasks.yaml"), "utf8")) as BenchFile;
  const tasks = file.tasks.map((t) => {
    const repo = t.repo === undefined ? file.repos[0] : file.repos.find((r) => r.name === t.repo);
    if (!repo) throw new Error(`tasks.yaml: task ${t.id} names repo ${t.repo}, which is not in repos`);
    return { ...t, repo };
  });
  // --tasks a,b limits every stage to those tasks, so one task can be re-run without editing tasks.yaml.
  const only = arg("tasks")?.split(",").filter(Boolean);
  const unknown = only?.filter((id) => !tasks.some((t) => t.id === id)) ?? [];
  if (unknown.length > 0) throw new Error(`--tasks: no task ${unknown.join(", ")}; tasks.yaml has ${tasks.map((t) => t.id).join(", ")}`);
  return { ...file, judgeHarness: file.judgeHarness ?? file.harness, tasks: only ? tasks.filter((t) => only.includes(t.id)) : tasks };
}

/** tasks.yaml, with `tasks` limited by `--tasks` and each task's repo resolved. */
export const bench = loadBench();
/** The repos the selected tasks are about. */
export const repos = bench.repos.filter((r) => bench.tasks.some((t) => t.repo === r));
export const repoCache = (repo: Repo) => join(OUT_DIR, "cache", repo.name);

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
/** Where a task's doc sits in the rebrand workspace, which holds all of an arm's docs for one seed and repo. */
export const rebrandDoc = (arm: Arm, taskId: string) => `out/${taskId}.${arm === "adhd" ? "md" : "html"}`;

/** The run directory: `--run <id>` or the newest run. */
export function runDir(create = false): string {
  const given = arg("run");
  if (given) return join(OUT_DIR, given);
  if (create) return join(OUT_DIR, new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
  const runs = existsSync(OUT_DIR) ? readdirSync(OUT_DIR).filter((d) => /^\d{4}-/.test(d)).sort() : [];
  const last = runs.at(-1);
  if (!last) throw new Error("no run yet: bun bench/run.ts");
  return join(OUT_DIR, last);
}

export const stageDir = (run: string, job: Job, stage: Stage) => join(run, "jobs", job.id, stage);

/** An arm's docs for one seed and repo: the unit of the rebrand follow-up, which works in one copy of the repo. */
export interface Group {
  repo: Repo;
  arm: Arm;
  seed: number;
  tasks: Task[];
}

export function groups(): Group[] {
  return Array.from({ length: bench.seeds }, (_, i) =>
    repos.flatMap((repo) => bench.arms.map((arm) => ({ repo, arm, seed: i + 1, tasks: bench.tasks.filter((t) => t.repo === repo) }))),
  ).flat();
}
/** Where the judge works on a repo's sessions; the first repo's is `judge/`, where runs from before several repos have it. Blind copies of the judged files go next to its workspace, in `<ws>-inputs`. */
export const judgeDir = (run: string, repo: Repo) => join(run, repo === bench.repos[0] ? "judge" : `judge-${repo.name}`);
/** The first repo keeps the `<arm>.s<seed>` name runs had before there were several. */
export const groupDir = (run: string, g: Group) => join(run, "groups", g.repo === bench.repos[0] ? `${g.arm}.s${g.seed}` : `${g.repo.name}.${g.arm}.s${g.seed}`);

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

/**
 * Create a session workspace outside the repo from a copy of `from` (followed if it is a link),
 * linked as `dir/ws` so scoring finds it. Returns the real path, which the agent runs in.
 */
export function makeWorkspace(dir: string, from: string): string {
  const real = join(WS_ROOT, relative(OUT_DIR, dir));
  if (existsSync(join(dir, "ws"))) return realpathSync(join(dir, "ws"));
  copyDir(realpathSync(from), real);
  mkdirSync(dir, { recursive: true });
  symlinkSync(real, join(dir, "ws"));
  return real;
}

/** One headless agent session, reduced to the numbers the benchmark compares. */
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

export interface AgentOptions {
  harness: Harness;
  prompt: string;
  cwd: string;
  model: string;
  /** Appended to the harness's system prompt; the only thing that differs between arms. */
  systemFile?: string;
  /** Tools the session may use (omp). Writers get file and shell tools; judges only read, which codex gets as its read-only sandbox. */
  tools: string[];
  env?: Record<string, string>;
  logDir: string;
  timeoutMs?: number;
}

const FAILED = (error: string): Session => ({ ok: false, error, costUSD: 0, outputTokens: 0, inputTokens: 0, turns: 0, durationMs: 0, result: "" });

/** The command line for one headless session, isolated from the user's setup: no skills, rules, context files, extensions, MCP or memory. */
export function harnessArgs(o: Omit<AgentOptions, "env" | "logDir" | "timeoutMs">): string[] {
  const writes = o.tools.some((t) => t === "bash" || t === "write" || t === "edit");
  switch (o.harness) {
    case "omp":
      return ["omp", "-p", "--mode", "json", "--model", o.model, "--no-session", "--no-title", "--no-skills", "--no-rules", "--no-context-files", "--no-extensions", "--no-lsp", "--no-tools", "--tools", o.tools.join(","), "--auto-approve", ...(o.systemFile ? ["--append-system-prompt", o.systemFile] : []), o.prompt];
    case "claude":
      return ["claude", "-p", o.prompt, "--model", o.model, "--output-format", "json", "--disable-slash-commands", "--setting-sources", "project", "--strict-mcp-config", "--dangerously-skip-permissions", ...(o.systemFile ? ["--append-system-prompt-file", o.systemFile] : [])];
    case "codex":
      // No user config.toml, execpolicy rules, AGENTS.md (project_doc_max_bytes=0), apps, hooks, memories or saved session.
      // codex has no flag to append to its system prompt; developer_instructions is the closest (a TOML string; JSON's escapes are valid TOML).
      return [
        "codex", "exec", "--json", "--model", o.model, "--cd", o.cwd, "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules",
        "--disable", "apps", "--disable", "hooks", "--disable", "memories", "--disable", "multi_agent", "-c", "project_doc_max_bytes=0",
        ...(writes ? ["--dangerously-bypass-approvals-and-sandbox"] : ["--sandbox", "read-only"]),
        ...(o.systemFile ? ["-c", `developer_instructions=${JSON.stringify(readFileSync(o.systemFile, "utf8"))}`] : []),
        o.prompt,
      ];
  }
}

/** Run one headless session with `o.harness`, isolated as `harnessArgs` describes. */
export async function agent(o: AgentOptions): Promise<Session> {
  mkdirSync(o.logDir, { recursive: true });
  writeFileSync(join(o.logDir, "prompt.txt"), o.prompt);
  const started = Date.now();
  const proc = Bun.spawn(harnessArgs(o), { cwd: o.cwd, env: { ...process.env, ...o.env }, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => proc.kill(), o.timeoutMs ?? 25 * 60_000);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  await proc.exited;
  clearTimeout(timer);
  writeFileSync(join(o.logDir, `${o.harness}.out`), stdout);
  if (stderr) writeFileSync(join(o.logDir, `${o.harness}.stderr`), stderr);
  const parsed = o.harness === "omp" ? parseOmp(stdout) : o.harness === "claude" ? parseClaude(stdout) : parseCodex(stdout);
  if (!parsed) return FAILED(`exit ${proc.exitCode}: ${stderr.slice(0, 500) || stdout.slice(0, 500)}`);
  return { ...parsed, durationMs: parsed.durationMs || Date.now() - started, ok: parsed.ok && proc.exitCode === 0 };
}

interface OmpMessage {
  role?: string;
  content?: { type: string; text?: string }[];
  stopReason?: string;
  errorMessage?: string;
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number; cost?: { total: number } };
}

/** omp `--mode json` prints one event per line; every assistant `message_end` carries its usage. */
export function parseOmp(stdout: string): Session | undefined {
  const assistant: OmpMessage[] = [];
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    const event = JSON.parse(line) as { type?: string; message?: OmpMessage };
    if (event.type === "message_end" && event.message?.role === "assistant") assistant.push(event.message);
  }
  const last = assistant.at(-1);
  if (!last) return undefined;
  const failed = last.stopReason === "error" || last.stopReason === "aborted";
  return {
    ok: !failed,
    error: failed ? (last.errorMessage ?? last.stopReason) : undefined,
    costUSD: assistant.reduce((s, m) => s + (m.usage?.cost?.total ?? 0), 0),
    outputTokens: assistant.reduce((s, m) => s + (m.usage?.output ?? 0), 0),
    inputTokens: assistant.reduce((s, m) => s + (m.usage ? m.usage.input + m.usage.cacheRead + m.usage.cacheWrite : 0), 0),
    turns: assistant.length,
    durationMs: 0,
    result: (last.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n"),
  };
}

interface ClaudeJson {
  is_error?: boolean;
  result?: string;
  total_cost_usd?: number;
  num_turns?: number;
  duration_ms?: number;
  modelUsage?: Record<string, { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number }>;
}

/** `claude -p --output-format json` prints one summary object. */
function parseClaude(stdout: string): Session | undefined {
  let json: ClaudeJson;
  try {
    json = JSON.parse(stdout) as ClaudeJson;
  } catch {
    return undefined;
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

interface CodexEvent {
  type?: string;
  message?: string;
  error?: { message?: string };
  item?: { type?: string; text?: string };
  usage?: { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number };
}

/**
 * `codex exec --json` prints one event per line: `item.completed` for each message, command and file change,
 * `turn.completed` with token usage, `turn.failed` or `error` on failure. It reports no cost, so costUSD stays 0.
 */
function parseCodex(stdout: string): Session | undefined {
  const events = stdout.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as CodexEvent);
  const items = events.filter((e) => e.type === "item.completed" && e.item?.type !== "reasoning").map((e) => e.item!);
  const usage = events.filter((e) => e.type === "turn.completed").map((e) => e.usage ?? {});
  const failure = events.find((e) => e.type === "turn.failed" || e.type === "error");
  if (items.length === 0 && usage.length === 0 && !failure) return undefined;
  return {
    ok: !failure,
    error: failure ? (failure.error?.message ?? failure.message ?? failure.type) : undefined,
    costUSD: 0,
    outputTokens: usage.reduce((s, u) => s + (u.output_tokens ?? 0), 0),
    inputTokens: usage.reduce((s, u) => s + (u.input_tokens ?? 0), 0),
    turns: items.length,
    durationMs: 0,
    result: items.filter((i) => i.type === "agent_message").at(-1)?.text ?? "",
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
