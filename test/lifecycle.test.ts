import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prune, type PruneIO } from "../src/cli/commands/prune.ts";
import { LifecycleError, parseAge } from "../src/lifecycle.ts";
import { PACKAGE_ROOT } from "../src/paths.ts";

const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");
const DAY = 86_400_000;
const NOW = new Date("2026-12-15T12:00:00Z");

let root: string;
let home: string;
let project: string;
let scratch: string;
let docs: string;
const savedHome = process.env.ADHD_HOME;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "adhd-lifecycle-")));
  home = join(root, "home");
  project = join(root, "proj");
  scratch = join(home, "scratch", "proj");
  docs = join(project, "docs");
  mkdirSync(scratch, { recursive: true });
  mkdirSync(project, { recursive: true });
  process.env.ADHD_HOME = home;
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  if (savedHome === undefined) delete process.env.ADHD_HOME;
  else process.env.ADHD_HOME = savedHome;
});

function write(path: string, text: string, ageDays?: number): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  if (ageDays !== undefined) {
    const t = new Date(NOW.getTime() - ageDays * DAY);
    utimesSync(path, t, t);
  }
}

function adhd(args: string[]) {
  const p = Bun.spawnSync(["bun", MAIN, ...args], {
    cwd: project,
    env: { ...process.env, ADHD_HOME: home },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}

describe("adhd promote", () => {
  test("moves a scratch Doc by name into ./docs with its same-folder assets and prints the new path", () => {
    write(join(scratch, "auth", "plan.md"), "# Plan\n\n![flow](flow.png)\n\nSee [notes](notes.md).\n");
    write(join(scratch, "auth", "flow.png"), "png");
    write(join(scratch, "auth", "notes.md"), "# Notes\n");

    const r = adhd(["promote", "plan"]);
    expect(r.code).toBe(0);
    expect(r.out.trim()).toBe(join("docs", "auth", "plan.md"));
    expect(readFileSync(join(docs, "auth", "plan.md"), "utf8")).toContain("# Plan");
    expect(existsSync(join(scratch, "auth", "plan.md"))).toBe(false);
    expect(readFileSync(join(docs, "auth", "flow.png"), "utf8")).toBe("png");
    expect(existsSync(join(scratch, "auth", "flow.png"))).toBe(false);
    // The sibling Doc stayed in scratch, so the link to it now breaks and is reported.
    expect(r.err).toContain("Broken link: notes.md");
  });

  test("copies an asset another scratch Doc still links to", () => {
    write(join(scratch, "a.md"), "# A\n\n![shot](shot.png)\n");
    write(join(scratch, "b.md"), "# B\n\n<img src=\"shot.png\" alt=\"shot\">\n");
    write(join(scratch, "shot.png"), "png");

    const r = adhd(["promote", join(scratch, "a.md")]);
    expect(r.code).toBe(0);
    expect(existsSync(join(docs, "shot.png"))).toBe(true);
    expect(existsSync(join(scratch, "shot.png"))).toBe(true);
  });

  test("refuses to overwrite an existing Doc and leaves both files untouched", () => {
    write(join(scratch, "plan.md"), "# Scratch plan\n");
    write(join(docs, "plan.md"), "# Project plan\n");

    const r = adhd(["promote", "plan.md"]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("refusing to overwrite");
    expect(readFileSync(join(docs, "plan.md"), "utf8")).toBe("# Project plan\n");
    expect(readFileSync(join(scratch, "plan.md"), "utf8")).toBe("# Scratch plan\n");
  });

  test("an unknown Doc or Collection fails without moving anything", () => {
    write(join(scratch, "plan.md"), "# Plan\n");
    expect(adhd(["promote", "missing"]).code).toBe(1);
    const r = adhd(["promote", "plan", "nowhere"]);
    expect(r.code).toBe(1);
    expect(r.err).toContain('unknown Collection "nowhere"');
    expect(existsSync(join(scratch, "plan.md"))).toBe(true);
  });
});

describe("parseAge", () => {
  test("accepts m, h, d and w", () => {
    expect(parseAge("30d")).toBe(30 * DAY);
    expect(parseAge("12h")).toBe(12 * 3_600_000);
    expect(parseAge("2w")).toBe(14 * DAY);
    expect(parseAge("90m")).toBe(90 * 60_000);
  });

  test("rejects anything else", () => {
    for (const bad of ["30", "d", "0d", "-1d", "3y", "1.d", ""]) expect(() => parseAge(bad)).toThrow(LifecycleError);
  });
});

describe("adhd prune", () => {
  function io(overrides: Partial<PruneIO> = {}) {
    const out: string[] = [];
    const err: string[] = [];
    const asked: string[] = [];
    const value: PruneIO = {
      cwd: project,
      isTTY: true,
      confirm: async (q) => {
        asked.push(q);
        return false;
      },
      out: (l) => out.push(l),
      err: (l) => err.push(l),
      now: NOW,
      ...overrides,
    };
    return { io: value, out, err, asked };
  }

  function seed(): void {
    write(join(scratch, "old.md"), "# Old\n", 40);
    write(join(scratch, "deep", "older.md"), "# Older\n", 100);
    write(join(scratch, "fresh.md"), "# Fresh\n", 2);
  }

  test("--dry-run lists only Docs older than the age and deletes nothing", async () => {
    seed();
    const t = io();
    expect(await prune(["--older", "30d", "--dry-run"], t.io)).toBe(0);
    expect(t.out.map((l) => l.split("  ")[1])).toEqual([join(scratch, "deep", "older.md"), join(scratch, "old.md")]);
    expect(t.asked).toEqual([]);
    expect(existsSync(join(scratch, "old.md"))).toBe(true);
  });

  test("on a TTY it asks, and declining deletes nothing", async () => {
    seed();
    const t = io();
    expect(await prune(["--older=30d"], t.io)).toBe(1);
    expect(t.asked).toHaveLength(1);
    expect(existsSync(join(scratch, "old.md"))).toBe(true);
  });

  test("confirming on a TTY deletes the stale Docs and their emptied folders", async () => {
    seed();
    const t = io({ confirm: async () => true });
    expect(await prune(["--older", "30d"], t.io)).toBe(0);
    expect(existsSync(join(scratch, "old.md"))).toBe(false);
    expect(existsSync(join(scratch, "deep"))).toBe(false);
    expect(existsSync(join(scratch, "fresh.md"))).toBe(true);
  });

  test("--yes deletes without asking", async () => {
    seed();
    const t = io({ isTTY: false });
    expect(await prune(["--older", "50d", "--yes"], t.io)).toBe(0);
    expect(t.asked).toEqual([]);
    expect(existsSync(join(scratch, "deep", "older.md"))).toBe(false);
    expect(existsSync(join(scratch, "old.md"))).toBe(true);
  });

  test("without a TTY and without --yes it refuses (via the real CLI)", () => {
    write(join(scratch, "old.md"), "# Old\n", 400);
    const r = adhd(["prune", "--older", "30d"]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(join(scratch, "old.md"));
    expect(r.err).toContain("pass --yes");
    expect(existsSync(join(scratch, "old.md"))).toBe(true);
  });

  test("refuses the project Collection unless --force is given", async () => {
    write(join(docs, "old.md"), "# Old\n", 40);
    const refused = io({ isTTY: false });
    expect(await prune(["--older", "30d", "--collection", "project", "--yes"], refused.io)).toBe(1);
    expect(refused.err.join("\n")).toContain("--force");
    expect(existsSync(join(docs, "old.md"))).toBe(true);

    const forced = io({ isTTY: false });
    expect(await prune(["--older", "30d", "--collection", "project", "--yes", "--force"], forced.io)).toBe(0);
    expect(existsSync(join(docs, "old.md"))).toBe(false);
    expect(existsSync(docs)).toBe(true);
  });

  test("a bad age is reported, not thrown", async () => {
    const t = io();
    expect(await prune(["--older", "soon"], t.io)).toBe(1);
    expect(t.err.join("\n")).toContain('invalid age "soon"');
  });
});
