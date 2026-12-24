import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderPage } from "../src/chrome/page.ts";
import type { Registry } from "../src/component.ts";
import { loadComponents } from "../src/registry.ts";
import { loadConfig } from "../src/config.ts";
import { renderDocPage } from "../src/pages.ts";
import { tempDir } from "./helpers.ts";

const registry = await loadComponents();
let dir: string;
beforeEach(() => {
  dir = tempDir();
  process.env.ADHD_HOME = join(dir, "home");
  mkdirSync(join(dir, "proj"));
});

const page = (source: string) => {
  const file = join(dir, "doc.md");
  writeFileSync(file, source);
  return renderDocPage({ path: file, collection: "project" }, { config: loadConfig(join(dir, "proj")), registry });
};

test("header and TOC appear by default at 3+ headings", () => {
  const html = page("---\nstatus: stable\n---\n# Title\n\n## A\n\n## B\n\n## C\n");
  expect(html).toContain('<h1 class="adhd-title">Title</h1>');
  expect(html).toContain('<span class="x-badge x-badge--success">stable</span>');
  expect(html).toContain('<nav class="adhd-toc"');
  expect(html).toContain('class="adhd-layout has-toc"');
});

test("no TOC below minHeadings", () => {
  expect(page("# Title\n\n## A\n\n## B\n")).not.toContain('<nav class="adhd-toc"');
});

test("frontmatter chrome switches pieces off; the h1 returns to the content without a header", () => {
  const html = page("---\nchrome: { header: false, toc: false, toggles: false }\n---\n# Title\n\n## A\n\n## B\n\n## C\n");
  expect(html).not.toContain('class="adhd-header"');
  expect(html).not.toContain('<nav class="adhd-toc"');
  expect(html).not.toContain('class="adhd-toggles"');
  expect(html).toContain('<h1 id="title">Title</h1>');
});

test("a frontmatter title that differs from the # heading: one h1 shows the heading, <title> keeps the frontmatter title", () => {
  const source = "---\ntitle: Short\n---\n# Long Heading\n\nBody.\n";
  for (const html of [page(source), page(source.replace("title: Short", "title: Short\nchrome: { header: false }"))]) {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Long Heading</h1>");
    expect(html).toContain("<title>Short</title>");
  }
});

test("a used Component's client.js is inlined once", () => {
  const base = registry.get("badge")!;
  const fake: Registry = new Map([["badge", { ...base, client: "window.__badgeClient = 1;" }]]);
  const html = renderPage({
    title: "t",
    content: "",
    themeName: "familiar",
    themeCss: "",
    chrome: { header: true, toc: { enabled: true, minHeadings: 3 }, toggles: false, textWidth: "measure", mode: "auto", themes: [], credit: false },
    registry: fake,
    used: ["badge", "badge"],
    status: "draft",
  });
  expect(html.split("window.__badgeClient = 1;")).toHaveLength(2);
});

test("chrome.textWidth: wide gives the layout the wide-text class; the default keeps the reading measure", () => {
  expect(page("---\nchrome: { textWidth: wide }\n---\n# T\n")).toContain('class="adhd-layout adhd-layout--wide-text"');
  expect(page("# T\n")).toContain('<div class="adhd-layout">');
});

test("chrome.mode opens the Page in that Mode as a default the reader's toggle can override; auto sets no Mode", () => {
  expect(page("---\nchrome: { mode: dark }\n---\n# T\n")).toContain('<html lang="en" data-theme="familiar" data-mode="dark" data-mode-default>');
  expect(page("# T\n")).toContain('<html lang="en" data-theme="familiar">');
});

test("fonts a Component asks for get their own @font-face, outside the swappable Theme style", async () => {
  const compDir = join(dir, "components");
  mkdirSync(join(compDir, "sketchy"), { recursive: true });
  writeFileSync(
    join(compDir, "sketchy", "index.ts"),
    `import { z } from ${JSON.stringify(Bun.resolveSync("zod", import.meta.dirname))};
import { defineComponent } from ${JSON.stringify(join(import.meta.dirname, "../src/component.ts"))};
export default defineComponent({
  name: "sketchy", useWhen: "test", props: z.object({}).strict(), children: "markdown", interactive: false,
  example: "<x-sketchy />",
  render: ({ ctx }) => { ctx.useFont("Excalifont"); return "<span>s</span>"; },
});`,
  );
  const custom = await loadComponents(compDir);
  const file = join(dir, "doc.md");
  writeFileSync(file, "# T\n\n<x-sketchy />\n");
  const html = renderDocPage({ path: file, collection: "project" }, { config: loadConfig(join(dir, "proj")), registry: custom });
  const themeStyle = html.match(/<style id="adhd-theme">([\s\S]*?)<\/style>/)![1]!;
  expect(themeStyle).not.toContain('font-family: "Excalifont"');
  expect(html.slice(0, html.indexOf('<style id="adhd-theme">'))).toContain('font-family: "Excalifont"');
});
