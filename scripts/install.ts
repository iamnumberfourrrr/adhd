#!/usr/bin/env bun
/**
 * Install adhd for the current user:
 *   1. `bun link` so the `adhd` bin is on PATH;
 *   2. symlink `skill/` into `${AGENTS_SKILLS_DIR:-~/.agents/skills}/adhd`.
 * Pass `--no-bun-link` to skip step 1.
 */
import { lstatSync, mkdirSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { expandHome, PACKAGE_ROOT, SKILL_DIR } from "../src/paths.ts";

const args = process.argv.slice(2);
const unknown = args.filter((a) => a !== "--no-bun-link");
if (unknown.length > 0) {
  console.error(`install: unknown argument ${unknown[0]}\nUsage: bun scripts/install.ts [--no-bun-link]`);
  process.exit(2);
}

if (!args.includes("--no-bun-link")) {
  const link = Bun.spawnSync(["bun", "link"], { cwd: PACKAGE_ROOT, stdout: "inherit", stderr: "inherit" });
  if (!link.success) {
    console.error("install: `bun link` failed");
    process.exit(1);
  }
}

const skillsDir = resolve(expandHome(process.env.AGENTS_SKILLS_DIR || "~/.agents/skills"));
const target = join(skillsDir, "adhd");
mkdirSync(skillsDir, { recursive: true });
const existing = lstatSync(target, { throwIfNoEntry: false });
if (existing) {
  if (!existing.isSymbolicLink()) {
    console.error(`install: ${target} exists and is not a symlink; move it away and re-run`);
    process.exit(1);
  }
  if (readlinkSync(target) !== SKILL_DIR) unlinkSync(target);
}
if (!lstatSync(target, { throwIfNoEntry: false })) symlinkSync(SKILL_DIR, target, "dir");
console.log(`Linked ${target} -> ${SKILL_DIR}`);
