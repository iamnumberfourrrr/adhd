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

const nodeVersion = (() => {
  const p = Bun.spawnSync(["node", "-p", "process.versions.node"], { stdout: "pipe", stderr: "ignore" });
  if (p.exitCode !== 0) return undefined;
  const [major, minor] = p.stdout.toString().trim().split(".").map(Number);
  return { major: major!, minor: minor! };
})();
const nodeOk = !!nodeVersion && (nodeVersion.major > 22 || (nodeVersion.major === 22 && nodeVersion.minor >= 18));

test.skipIf(!nodeOk)("the CLI runs on Node: init, check and build a starter Doc", () => {
  const project = tempDir();
  Bun.spawnSync(["git", "init", "-q"], { cwd: project });
  const cli = join(PACKAGE_ROOT, "src", "cli", "main.ts");
  const env = { ...process.env, ADHD_HOME: join(project, ".adhd-home") };
  for (const args of [["init"], ["check", "docs/"], ["build"]]) {
    const r = Bun.spawnSync(["node", cli, ...args], { cwd: project, env, stdout: "pipe", stderr: "pipe" });
    expect(r.stderr.toString()).not.toContain("Error");
    expect(r.exitCode).toBe(0);
  }
}, 60_000);

test("install.sh installs from a local checkout with Bun, writes the command and links the skill", () => {
  const home = tempDir();
  const r = Bun.spawnSync(["sh", join(PACKAGE_ROOT, "install.sh")], {
    env: { ...process.env, HOME: home, ADHD_RUNTIME: "bun", ADHD_SOURCE: PACKAGE_ROOT, ADHD_INSTALL_DIR: "", ADHD_BIN_DIR: "", AGENTS_SKILLS_DIR: "" },
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(r.stderr.toString()).toBe("");
  expect(r.exitCode).toBe(0);
  const app = join(home, ".adhd", "app");
  expect(readlinkSync(join(home, ".agents", "skills", "adhd"))).toBe(join(app, "skill"));
  const help = Bun.spawnSync([join(home, ".local", "bin", "adhd"), "--help"], { stdout: "pipe" });
  expect(help.exitCode).toBe(0);
  expect(help.stdout.toString()).toContain("Usage: adhd <command>");
}, 120_000);

test("install.sh refuses an unknown runtime", () => {
  const r = Bun.spawnSync(["sh", join(PACKAGE_ROOT, "install.sh")], {
    env: { ...process.env, HOME: tempDir(), ADHD_RUNTIME: "deno" },
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(r.exitCode).toBe(1);
  expect(r.stderr.toString()).toContain("ADHD_RUNTIME must be bun or node");
});
