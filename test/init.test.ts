import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { tempDir } from "./helpers.ts";

const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");

function adhd(cwd: string, home: string, ...args: string[]) {
  const p = Bun.spawnSync(["bun", MAIN, ...args], { cwd, env: { ...process.env, ADHD_HOME: home }, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}

test("init creates docs/ at the git root with a starter Doc that passes check", () => {
  const root = realpathSync(tempDir());
  const home = join(root, "home");
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, "src"));
  const r = adhd(join(root, "src"), home, "init");
  expect(r.code).toBe(0);
  expect(r.out).toContain(`Wrote ${join(root, "docs", "getting-started.md")}`);
  expect(r.out).toContain("adhd serve");
  const check = adhd(root, home, "check", "docs");
  expect(check.code).toBe(0);
  expect(check.err).toContain("1 Doc(s) checked: 0 error(s), 0 warning(s)");
});

test("init never overwrites an existing starter Doc", () => {
  const root = tempDir();
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "getting-started.md"), "mine\n");
  const r = adhd(root, join(root, "home"), "init");
  expect(r.code).toBe(0);
  expect(r.out).toContain("Kept docs/getting-started.md (it already exists)");
  expect(readFileSync(join(root, "docs", "getting-started.md"), "utf8")).toBe("mine\n");
});
