import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../src/paths.ts";

const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");
const root = realpathSync(mkdtempSync(join(tmpdir(), "adhd-e2e-")));
const home = join(root, "adhd-home");
const project = join(root, "hello-proj");
const scratch = join(home, "scratch", "hello-proj");
const env = { ...process.env, ADHD_HOME: home };

const GOOD = `---
title: Hello adhd
---

<x-tldr>
The tracer bullet works end to end.
</x-tldr>

## Status

Build is <x-badge tone="success">green</x-badge> today.

<x-callout kind="warning" title="Heads up">
Rotating the key **logs everyone out**.
</x-callout>
`;

const BAD = `# Bad

<x-sparkle>shiny</x-sparkle>

<div style="padding: 0">raw</div>
`;

function adhd(args: string[]) {
  const p = Bun.spawnSync(["bun", MAIN, ...args], { cwd: project, env, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}

beforeAll(() => {
  mkdirSync(project, { recursive: true });
  mkdirSync(scratch, { recursive: true });
  writeFileSync(join(scratch, "hello.md"), GOOD);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("adhd check", () => {
  test("a Doc using all three Components passes", () => {
    const r = adhd(["check", join(scratch, "hello.md")]);
    expect(r.out).toBe("");
    expect(r.code).toBe(0);
  });

  test("an unknown tag and style= fail with both errors at file:line:col", () => {
    const bad = join(root, "bad.md");
    writeFileSync(bad, BAD);
    const r = adhd(["check", bad]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`${bad}:3:1: error: Unknown component <x-sparkle>`);
    expect(r.out).toContain(`${bad}:5:6: error: style= is not allowed`);
  });

  test("without paths it checks every Collection", () => {
    const r = adhd(["check"]);
    expect(r.code).toBe(0);
    expect(r.err).toContain("1 Doc(s) checked");
  });
});

describe("adhd serve", () => {
  let proc: Bun.Subprocess<"ignore", "pipe", "pipe">;
  let base = "";

  beforeAll(async () => {
    proc = Bun.spawn(["bun", MAIN, "serve", "--port", "0"], { cwd: project, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    const reader = proc.stdout.getReader();
    let text = "";
    const deadline = Date.now() + 10_000;
    while (!/adhd serve: http:\/\/localhost:(\d+)\//.test(text)) {
      if (Date.now() > deadline) throw new Error(`serve did not start: ${text}`);
      const { value, done } = await reader.read();
      if (done) throw new Error(`serve exited: ${text}${await new Response(proc.stderr).text()}`);
      text += new TextDecoder().decode(value);
    }
    reader.releaseLock();
    const port = /localhost:(\d+)/.exec(text)![1];
    base = `http://127.0.0.1:${port}`;
  });
  afterAll(() => proc?.kill());

  test("the index lists the Doc under its Collection", async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('<a href="/scratch/hello.md">Hello adhd</a>');
    expect(page).toContain("The tracer bullet works end to end.");
    expect(page).toContain('class="adhd-index-filter"');
  });

  test("the Page has the rendered Components and the Theme CSS", async () => {
    const res = await fetch(`${base}/scratch/hello.md`);
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('<section class="x-tldr"');
    expect(page).toContain('<span class="x-badge x-badge--success">green</span>');
    expect(page).toContain('<aside class="x-callout x-callout--warning" role="note">');
    expect(page).toContain("--color-bg: #ffffff;");
    expect(page).toContain('<h1 class="adhd-title">Hello adhd</h1>');
    expect(page).not.toContain('class="adhd-error adhd-problems"');
  });

  test("unknown paths are 404", async () => {
    expect((await fetch(`${base}/scratch/nope.md`)).status).toBe(404);
    expect((await fetch(`${base}/scratch/../../etc/passwd`)).status).toBe(404);
  });

  test("saving the Doc sends an SSE reload event", async () => {
    const res = await fetch(`${base}/__adhd/events`);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    // Wait for the connection preamble so the client is registered before the change.
    while (!text.includes(": connected")) text += decoder.decode((await reader.read()).value);
    writeFileSync(join(scratch, "hello.md"), `${GOOD}\nOne more line.\n`);
    const timeout = setTimeout(() => reader.cancel(), 5_000);
    while (!text.includes("event: reload")) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    clearTimeout(timeout);
    await reader.cancel();
    expect(text).toContain("event: reload");
    expect(text).toContain("hello.md");
  });

  test("check problems show inline on the Page", async () => {
    writeFileSync(join(scratch, "broken.md"), BAD);
    const page = await (await fetch(`${base}/scratch/broken.md`)).text();
    expect(page).toContain('class="adhd-error adhd-problems"');
    expect(page).toContain("Unknown component &lt;x-sparkle&gt;");
  });
});
