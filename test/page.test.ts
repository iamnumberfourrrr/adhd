import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderPage } from "../src/chrome/page.ts";
import { loadComponents, type Registry } from "../src/component.ts";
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

test("a used Component's client.js is inlined once", () => {
  const base = registry.get("badge")!;
  const fake: Registry = new Map([["badge", { ...base, client: "window.__badgeClient = 1;" }]]);
  const html = renderPage({
    title: "t",
    content: "",
    themeName: "familiar",
    themeCss: "",
    chrome: { header: true, toc: { enabled: true, minHeadings: 3 }, toggles: false },
    registry: fake,
    used: ["badge", "badge"],
    status: "draft",
  });
  expect(html.split("window.__badgeClient = 1;")).toHaveLength(2);
});
