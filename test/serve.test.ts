import { afterEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { type RunningServer, startServer } from "../src/serve.ts";
import { tempDir } from "./helpers.ts";

const componentSource = (text: string) => `import { z } from ${JSON.stringify(join(PACKAGE_ROOT, "node_modules", "zod"))};
export default {
  name: "hello",
  useWhen: "Test.",
  props: z.object({}),
  children: "markdown",
  interactive: false,
  example: "<x-hello></x-hello>",
  render: () => '<p class="x-hello">${text}</p>',
};
`;

let server: RunningServer | undefined;
afterEach(() => server?.stop());

/** Resolves once the server sends a live-reload event. */
async function nextReload(base: string): Promise<() => Promise<void>> {
  const reader = (await fetch(`${base}/__adhd/events`)).body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes(": connected")) text += decoder.decode((await reader.read()).value);
  return async () => {
    // A deadline, not a wait: fails the test instead of hanging when no reload comes.
    const timeout = setTimeout(() => reader.cancel(), 5_000);
    while (!text.includes("event: reload")) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    clearTimeout(timeout);
    await reader.cancel();
    expect(text).toContain("event: reload");
  };
}

test("serve picks up a new or edited Component without a restart", async () => {
  const dir = tempDir();
  const project = join(dir, "proj");
  const components = join(dir, "components");
  process.env.ADHD_HOME = join(dir, "home");
  mkdirSync(join(project, ".git"), { recursive: true });
  mkdirSync(join(project, "docs"), { recursive: true });
  mkdirSync(components);
  writeFileSync(join(project, "docs", "doc.md"), "# Doc\n\n<x-hello></x-hello>\n");
  server = await startServer({ cwd: project, port: 0, componentsDir: components });
  const base = `http://127.0.0.1:${server.port}`;
  const doc = async () => (await fetch(`${base}/project/doc.md`)).text();

  expect(await doc()).not.toContain('class="x-hello"');

  let reloaded = await nextReload(base);
  mkdirSync(join(components, "hello"));
  writeFileSync(join(components, "hello", "index.ts"), componentSource("first"));
  await reloaded();
  expect(await doc()).toContain('<p class="x-hello">first</p>');

  reloaded = await nextReload(base);
  writeFileSync(join(components, "hello", "index.ts"), componentSource("second"));
  await reloaded();
  expect(await doc()).toContain('<p class="x-hello">second</p>');
});
