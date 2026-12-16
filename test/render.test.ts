import { describe, expect, test } from "bun:test";
import { loadComponents } from "../src/component.ts";
import { renderDoc } from "../src/doc/render.ts";

const registry = await loadComponents();
const render = (src: string) => renderDoc(src, { registry });

describe("Doc rendering", () => {
  test("Markdown inside a Component, across blank lines, renders as Markdown", () => {
    const doc = render('<x-callout kind="tip">\nFirst **bold**.\n\nSecond paragraph.\n</x-callout>');
    expect(doc.diagnostics).toEqual([]);
    expect(doc.html).toContain('class="x-callout x-callout--tip"');
    expect(doc.html).toContain("<p>First <strong>bold</strong>.</p>");
    expect(doc.html).toContain("<p>Second paragraph.</p>");
  });

  test("an inline Component stays inside its paragraph", () => {
    const doc = render('Shipped <x-badge tone="success">v2</x-badge> today.');
    expect(doc.html.trim()).toBe('<p>Shipped <span class="x-badge x-badge--success">v2</span> today.</p>');
  });

  test("file names in prose stay text; URLs with a scheme become links", () => {
    const doc = render("See SKILL.md, notes.py and https://example.com/guide.");
    expect(doc.html.trim()).toBe(
      '<p>See SKILL.md, notes.py and <a href="https://example.com/guide">https://example.com/guide</a>.</p>',
    );
  });

  test("a Markdown table sits in a wrapper that scrolls, so the table itself can fill the width", () => {
    const doc = render("| a | b |\n| - | - |\n| 1 | 2 |\n");
    expect(doc.html).toStartWith('<div class="adhd-table">\n<table>\n');
    expect(doc.html.trim()).toEndWith("</table>\n</div>");
  });

  test("indented nested Components render, not as code blocks", () => {
    const doc = render("<x-callout>\n    <x-callout kind=\"danger\">\n    Inner\n    </x-callout>\n</x-callout>");
    expect(doc.diagnostics).toEqual([]);
    expect(doc.html).toContain("x-callout--danger");
    expect(doc.html).not.toContain("<pre>");
  });

  test("a frontmatter title that differs from the leading h1 names the Doc; the h1 is still lifted as the displayed title", () => {
    const doc = render("---\ntitle: Short name\n---\n# The Long Displayed Title\n\nIntro.");
    expect(doc.title).toBe("Short name");
    expect(doc.heading).toBe("The Long Displayed Title");
    expect(doc.titleHtml).toContain("The Long Displayed Title");
    expect(doc.html).not.toContain("<h1");
  });

  test("lifts a leading h1 into the title and collects headings for the TOC", () => {
    const doc = render("# My Doc\n\nIntro text.\n\n## A\n\n### B\n\n#### C\n\n## A");
    expect(doc.title).toBe("My Doc");
    expect(doc.titleHtml).toContain("<h1");
    expect(doc.html).not.toContain("<h1");
    expect(doc.headings).toEqual([
      { level: 2, id: "a", text: "A" },
      { level: 3, id: "b", text: "B" },
      { level: 2, id: "a-1", text: "A" },
    ]);
    expect(doc.summary).toBe("Intro text.");
  });

  test("TOC entries show the heading as rendered: no backticks, emphasis markers or link URLs", () => {
    const doc = render("# T\n\n## Lifecycle of `ky.get(url)`\n\n## The *retry* [loop](https://example.com/retry)\n");
    expect(doc.headings.map((h) => h.text)).toEqual(["Lifecycle of ky.get(url)", "The retry loop"]);
    expect(doc.headings[1]!.id).not.toContain("example");
  });

  test("summary prefers frontmatter, then tldr", () => {
    expect(render("---\nsummary: From FM\n---\n<x-tldr>From tldr</x-tldr>").summary).toBe("From FM");
    expect(render("Para first.\n\n<x-tldr>\nFrom *tldr*\n</x-tldr>").summary).toBe("From tldr");
  });

  test("diagnostics keep file line numbers after frontmatter", () => {
    const doc = render("---\ntitle: T\nstatus: done\n---\n\n<x-nope>x</x-nope>");
    expect(doc.diagnostics.map((d) => [d.code, d.line])).toEqual([
      ["invalid-status", 3],
      ["unknown-component", 6],
    ]);
    expect(doc.meta.title).toBe("T");
  });

  test("unknown Components and bad props render a visible error and keep their content", () => {
    const doc = render('<x-nope>kept</x-nope>\n\n<x-badge tone="loud">b</x-badge>');
    expect(doc.html).toContain('class="adhd-error"');
    expect(doc.html).toContain("kept");
    expect(doc.diagnostics.map((d) => d.code)).toEqual(["unknown-component", "invalid-prop"]);
  });
});
