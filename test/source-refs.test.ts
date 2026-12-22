import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { loadConfig } from "../src/config.ts";
import { checkSourceRefs } from "../src/source-refs.ts";
import { tempDir } from "./helpers.ts";

const registry = await loadComponents();
const MAIN = join(import.meta.dirname, "..", "src", "cli", "main.ts");

/** A git project with src/http.ts (5 lines, defines `retryDelay` and `Client.send`) and docs/. */
function project(): string {
  const dir = tempDir();
  mkdirSync(join(dir, "src"));
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "src", "http.ts"), "export class Client {\n  send() {}\n}\nexport function retryDelay() {}\n// end\n");
  writeFileSync(join(dir, "package.json"), '{ "main": "dist/index.js" }\n');
  Bun.spawnSync(["git", "init", "-q"], { cwd: dir });
  return dir;
}

function warnings(dir: string, body: string): string[] {
  const path = join(dir, "docs", "doc.md");
  writeFileSync(path, body);
  const { doc } = checkSource(body, { registry, docPath: path });
  return checkSourceRefs(doc, path).map((d) => `${d.line} ${d.code} ${d.message}`);
}

describe("adhd check --source", () => {
  test("flags missing paths, lines past the end and unknown names", () => {
    const dir = project();
    expect(
      warnings(
        dir,
        [
          "Fine: `src/http.ts`, `src/http.ts:4`, `http.ts`, `../src/http.ts`, `src/`, `retryDelay()`, `Client.send`.",
          "Gone: `src/old.ts`, `lib/util.js`, `src/http.ts:9`, `sendLater()`, `Client.close`.",
          "",
          '<x-code lang="ts" title="src/gone.ts">',
          "x",
          "</x-code>",
          "",
          '<x-code lang="ts" title="src/http.ts" start="4">',
          "export function retryDelay() {}",
          "// end",
          "more",
          "</x-code>",
        ].join("\n"),
      ),
    ).toEqual([
      "2 source-path src/old.ts does not exist in the project",
      "2 source-path lib/util.js does not exist in the project",
      "2 source-line src/http.ts has 5 line(s); the Doc points at line 9",
      "2 source-symbol sendLater appears nowhere in the project's code",
      "2 source-symbol Client.close appears nowhere in the project's code",
      "4 source-path src/gone.ts does not exist in the project",
      "8 source-line src/http.ts has 5 line(s); the Doc points at lines 4-6",
    ]);
  });

  test("leaves URLs, commands, home paths, MIME types, globals and build outputs alone", () => {
    const dir = project();
    expect(
      warnings(
        dir,
        [
          "`https://example.com/a.ts`, `~/notes/a.md`, `$HOME/x.ts`, `text/html`, `and/or`, `src/*.ts`, `fetch()`, `JSON.parse`, `dist/index.js`.",
          "",
          "<x-command>",
          "$ cat src/missing.ts",
          "</x-command>",
          "",
          "```sh",
          "cat src/missing.ts",
          "```",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  test("checks a file tree that shows the project, dropping a top folder named after it", () => {
    const dir = project();
    expect(warnings(dir, "<x-filetree>\nmyproject/\n  src/\n    http.ts\n    gone.ts  # removed\n  package.json\n</x-filetree>\n")).toEqual([
      "5 source-path src/gone.ts does not exist in the project",
    ]);
    // A tree that shares nothing with the project is a proposal, not a map of it.
    expect(warnings(dir, "<x-filetree>\napp/\n  routes/\n    home.ts\n</x-filetree>\n")).toEqual([]);
  });

  test("the CLI reports them as warnings and still exits 0", () => {
    const dir = project();
    writeFileSync(join(dir, "docs", "doc.md"), "See `src/old.ts`.\n");
    const env = { ...process.env, ADHD_HOME: join(dir, ".adhd") };
    const run = (...args: string[]) => Bun.spawnSync(["bun", MAIN, "check", ...args], { cwd: dir, env, stdout: "pipe", stderr: "pipe" });
    const plain = run("docs");
    expect(plain.stdout.toString()).toBe("");
    const source = run("--source", "docs");
    expect(source.exitCode).toBe(0);
    expect(source.stdout.toString()).toBe("docs/doc.md:1:5: warning: src/old.ts does not exist in the project [source-path]\n");
    expect(source.stderr.toString()).toContain("1 Doc(s) checked: 0 error(s), 1 warning(s)");
  });

  test("a scratch Doc, kept outside the repo, is checked against the current project", () => {
    const dir = project();
    const home = tempDir();
    const before = process.env.ADHD_HOME;
    process.env.ADHD_HOME = home;
    const scratch = loadConfig(dir).collections.find((c) => c.name === "scratch")!.path;
    process.env.ADHD_HOME = before;
    mkdirSync(scratch, { recursive: true });
    writeFileSync(join(scratch, "notes.md"), "Fine: `src/http.ts`. Gone: `src/old.ts`.\n");
    const r = Bun.spawnSync(["bun", MAIN, "check", "--source", join(scratch, "notes.md")], {
      cwd: dir,
      env: { ...process.env, ADHD_HOME: home },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(r.exitCode).toBe(0);
    expect(r.stdout.toString()).toContain("src/old.ts does not exist in the project [source-path]");
    expect(r.stdout.toString()).not.toContain("src/http.ts does not");
  });
});
