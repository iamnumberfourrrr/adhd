import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { tempDir } from "./helpers.ts";

const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");

function project(): { root: string; adhd: (...args: string[]) => { code: number; out: string } } {
  const root = tempDir();
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, "docs", "ops"), { recursive: true });
  writeFileSync(
    join(root, "docs", "auth.md"),
    "# Sessions\n\nWe sign tokens.\n\n## Key rotation\n\nRotating the signing key logs everyone out, so rotate it at night.\n\n## Cookies\n\nThe old cookie store goes away.\n",
  );
  writeFileSync(join(root, "docs", "ops", "deploy.md"), "---\ntitle: Deploying\n---\n\nShip with `make deploy`. Rotate nothing here.\n");
  const home = join(root, "home");
  return {
    root,
    adhd: (...args) => {
      const p = Bun.spawnSync(["bun", MAIN, "search", ...args], { cwd: root, env: { ...process.env, ADHD_HOME: home }, stdout: "pipe", stderr: "pipe" });
      return { code: p.exitCode, out: p.stdout.toString() };
    },
  };
}

test("search prints the matching section with its anchor and a snippet, best first", () => {
  const { adhd } = project();
  const r = adhd("signing", "key");
  expect(r.code).toBe(0);
  expect(r.out.split("\n").slice(0, 3)).toEqual([
    "docs/auth.md#key-rotation  (project)",
    "  Sessions > Key rotation",
    "  Rotating the signing key logs everyone out, so rotate it at night.",
  ]);
  expect(r.out).not.toContain("deploy.md");
});

test("search needs every word and ranks a heading match above a text match", () => {
  const { adhd } = project();
  const r = adhd("rotat");
  expect(r.out).toContain("docs/ops/deploy.md  (project)\n  Deploying");
  expect(r.out.indexOf("docs/auth.md#key-rotation")).toBeLessThan(r.out.indexOf("docs/ops/deploy.md"));
  expect(r.out.indexOf("docs/auth.md#key-rotation")).toBeGreaterThanOrEqual(0);
  expect(adhd("rotate", "cookie").out).toBe('No Doc matches "rotate cookie".\n');
});

test("search --limit and --collection narrow the results", () => {
  const { adhd } = project();
  expect(adhd("rotat", "--limit", "1").out.match(/\(project\)/g)).toHaveLength(1);
  expect(adhd("rotate", "--collection", "scratch").out).toBe('No Doc matches "rotate".\n');
  expect(adhd("rotate", "--collection", "nope").code).toBe(2);
});
