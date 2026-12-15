import { createInterface } from "node:readline/promises";
import { formatDate } from "../../chrome/page.ts";
import { loadConfig } from "../../config.ts";
import { deleteDocs, findCollection, LifecycleError, parseAge, staleDocs } from "../../lifecycle.ts";
import { defineCommand, UsageError } from "../command.ts";

export interface PruneIO {
  cwd: string;
  isTTY: boolean;
  /** Asks a yes/no question; resolves true only on an explicit yes. */
  confirm(question: string): Promise<boolean>;
  out(line: string): void;
  err(line: string): void;
  now: Date;
}

async function askTTY(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}

interface PruneArgs {
  older: string;
  collection: string;
  yes: boolean;
  force: boolean;
  dryRun: boolean;
}

function parseArgs(args: string[]): PruneArgs {
  const parsed: Partial<PruneArgs> = { collection: "scratch", yes: false, force: false, dryRun: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const eq = arg.indexOf("=");
    const [name, inline] = arg.startsWith("--") && eq > 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [arg, undefined];
    const value = () => {
      const v = inline ?? args[++i];
      if (v === undefined || v === "") throw new UsageError(`${name} needs a value`);
      return v;
    };
    if (name === "--older") parsed.older = value();
    else if (name === "--collection") parsed.collection = value();
    else if (name === "--yes" || name === "-y") parsed.yes = true;
    else if (name === "--force") parsed.force = true;
    else if (name === "--dry-run") parsed.dryRun = true;
    else throw new UsageError(name.startsWith("-") ? `unknown option ${name}` : `unexpected argument ${name}`);
  }
  if (parsed.older === undefined) throw new UsageError("--older <age> is required");
  return parsed as PruneArgs;
}

/** `adhd prune` with its terminal injected, so tests can drive the confirmation. Returns the exit code. */
export async function prune(args: string[], io: PruneIO): Promise<number> {
  const opts = parseArgs(args);
  try {
    const age = parseAge(opts.older);
    const config = loadConfig(io.cwd);
    const collection = findCollection(config, opts.collection);
    if (collection.name === "project" && !opts.force) {
      throw new LifecycleError("refusing to prune the project Collection without --force");
    }
    const stale = staleDocs(collection, age, io.now);
    if (stale.length === 0) {
      io.err(`No Docs in ${collection.name} (${collection.path}) older than ${opts.older}.`);
      return 0;
    }
    io.err(`${stale.length} Doc(s) in ${collection.name} (${collection.path}) not updated in ${opts.older}:`);
    for (const d of stale) io.out(`${formatDate(d.updated)}  ${d.entry.path}`);
    if (opts.dryRun) return 0;
    if (!opts.yes) {
      if (!io.isTTY) throw new LifecycleError("refusing to delete without confirmation; pass --yes (or --dry-run to only list)");
      if (!(await io.confirm(`Delete these ${stale.length} Doc(s)? [y/N] `))) {
        io.err("Nothing deleted.");
        return 1;
      }
    }
    deleteDocs(stale, collection);
    io.err(`Deleted ${stale.length} Doc(s).`);
    return 0;
  } catch (err) {
    if (!(err instanceof LifecycleError)) throw err;
    io.err(`adhd prune: ${err.message}`);
    return 1;
  }
}

export default defineCommand({
  summary: "Delete Docs not updated within an age (scratch Collection by default), after confirmation.",
  usage: "adhd prune --older <age: 30d|12h|2w> [--collection scratch] [--dry-run] [--yes] [--force]",
  run(args) {
    return prune(args, {
      cwd: process.cwd(),
      isTTY: Boolean(process.stdin.isTTY && process.stderr.isTTY),
      confirm: askTTY,
      out: (line) => console.log(line),
      err: (line) => console.error(line),
      now: new Date(),
    });
  },
});
