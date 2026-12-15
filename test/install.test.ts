import { expect, test } from "bun:test";
import { mkdirSync, readlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT, SKILL_DIR } from "../src/paths.ts";
import { tempDir } from "./helpers.ts";

const run = (skillsDir: string) =>
  Bun.spawnSync(["bun", join(PACKAGE_ROOT, "scripts", "install.ts"), "--no-bun-link"], {
    env: { ...process.env, AGENTS_SKILLS_DIR: skillsDir },
    stdout: "pipe",
    stderr: "pipe",
  });

test("install links skill/ into AGENTS_SKILLS_DIR and is idempotent", () => {
  const skills = join(tempDir(), "skills");
  expect(run(skills).exitCode).toBe(0);
  expect(run(skills).exitCode).toBe(0);
  expect(readlinkSync(join(skills, "adhd"))).toBe(SKILL_DIR);
});

test("install refuses to replace a real folder", () => {
  const skills = tempDir();
  mkdirSync(join(skills, "adhd"));
  writeFileSync(join(skills, "adhd", "keep.txt"), "mine");
  const r = run(skills);
  expect(r.exitCode).toBe(1);
  expect(r.stderr.toString()).toContain("is not a symlink");
});
