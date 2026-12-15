import { describe, expect, test } from "bun:test";
import { type ElementNode, type Node, parseTags } from "../src/doc/tags.ts";

const elements = (nodes: Node[]): ElementNode[] => nodes.filter((n): n is ElementNode => n.type === "element");

describe("x-* tag pre-pass", () => {
  test("skips tags inside fenced code blocks (backticks and tildes, longer fences)", () => {
    const src = [
      "```html",
      '<x-callout kind="tip">not a tag</x-callout>',
      "```",
      "~~~",
      "<x-badge>also not</x-badge>",
      "~~~",
      "````md",
      "```",
      "<x-tldr>still code: inner fence is shorter</x-tldr>",
      "````",
      "<x-badge>real</x-badge>",
    ].join("\n");
    const tree = parseTags(src);
    expect(tree.diagnostics).toEqual([]);
    const els = elements(tree.nodes);
    expect(els.map((e) => e.name)).toEqual(["badge"]);
    expect(els[0]!.line).toBe(11);
  });

  test("an unclosed fence runs to the end of the document", () => {
    const tree = parseTags("```\n<x-callout>\n");
    expect(tree.diagnostics).toEqual([]);
    expect(elements(tree.nodes)).toEqual([]);
  });

  test("skips tags inside inline code spans, including multi-backtick spans", () => {
    const src = "Use `<x-badge>` or ``<x-callout>` ``, but <x-badge>this</x-badge> renders.";
    const tree = parseTags(src);
    expect(tree.diagnostics).toEqual([]);
    const els = elements(tree.nodes);
    expect(els).toHaveLength(1);
    expect(els[0]!.inline).toBe(true);
    expect(els[0]!.children).toEqual([expect.objectContaining({ type: "text", value: "this" })]);
  });

  test("an unmatched backtick is literal, so a later tag still counts", () => {
    const tree = parseTags("a ` tick then <x-badge>b</x-badge>");
    expect(elements(tree.nodes).map((e) => e.name)).toEqual(["badge"]);
  });

  test("an escaped backtick does not open a code span", () => {
    const tree = parseTags("\\`<x-badge>b</x-badge>`");
    expect(elements(tree.nodes).map((e) => e.name)).toEqual(["badge"]);
  });

  test("nests elements and keeps block content between them", () => {
    const src = '<x-callout kind="tip">\nIntro\n\n<x-callout kind="note">\nInner <x-badge>b</x-badge>\n</x-callout>\n\nOutro\n</x-callout>';
    const tree = parseTags(src);
    expect(tree.diagnostics).toEqual([]);
    const [outer] = elements(tree.nodes);
    expect(outer!.name).toBe("callout");
    expect(outer!.inline).toBe(false);
    const [inner] = elements(outer!.children);
    expect(inner!.attrs).toEqual({ kind: "note" });
    expect(inner!.line).toBe(4);
    expect(inner!.inline).toBe(false);
    const [badge] = elements(inner!.children);
    expect(badge!.name).toBe("badge");
    expect(badge!.inline).toBe(true);
    const texts = outer!.children.filter((n) => n.type === "text").map((n) => (n as { value: string }).value);
    expect(texts.join("|")).toBe("\nIntro\n\n|\n\nOutro\n");
  });

  test("self-closing tags have no children and do not need a closing tag", () => {
    const tree = parseTags('Before <x-badge tone="info" /> after\n\n<x-tldr/>');
    expect(tree.diagnostics).toEqual([]);
    const els = elements(tree.nodes);
    expect(els.map((e) => [e.name, e.selfClosing, e.inline, e.children.length])).toEqual([
      ["badge", true, true, 0],
      ["tldr", true, false, 0],
    ]);
  });

  test("parses double-quoted, single-quoted, unquoted and bare attributes", () => {
    const tree = parseTags(`<x-callout kind="warning" title='It&apos;s "late"' level=3 open data-x="a &amp; b">x</x-callout>`);
    expect(tree.diagnostics).toEqual([]);
    expect(elements(tree.nodes)[0]!.attrs).toEqual({
      kind: "warning",
      title: `It's "late"`,
      level: "3",
      open: true,
      "data-x": "a & b",
    });
  });

  test("attributes may span lines", () => {
    const tree = parseTags('<x-callout\n  kind="tip"\n  title="T">\nbody\n</x-callout>');
    expect(tree.diagnostics).toEqual([]);
    expect(elements(tree.nodes)[0]!.attrs).toEqual({ kind: "tip", title: "T" });
  });

  test("reports a duplicate attribute", () => {
    const tree = parseTags('<x-badge tone="info" tone="danger">b</x-badge>');
    expect(tree.diagnostics.map((d) => d.code)).toEqual(["duplicate-attribute"]);
  });

  test("reports an unclosed tag at its opening position", () => {
    const tree = parseTags("# Title\n\nText\n  <x-callout>\nnever closed\n");
    expect(tree.diagnostics).toHaveLength(1);
    expect(tree.diagnostics[0]).toMatchObject({ code: "unclosed-tag", line: 4, col: 3 });
    expect(tree.diagnostics[0]!.message).toContain("<x-callout>");
  });

  test("reports a closing tag that matches nothing, with the tag it expected", () => {
    const tree = parseTags("<x-callout>\nbody\n</x-tldr>\n</x-callout>");
    expect(tree.diagnostics).toHaveLength(1);
    expect(tree.diagnostics[0]).toMatchObject({ code: "mismatched-tag", line: 3, col: 1 });
    expect(tree.diagnostics[0]!.message).toContain("expected </x-callout>");
    expect(elements(tree.nodes)[0]!.end).toBe(tree.nodes.at(-1)!.end);
  });

  test("a stray closing tag with nothing open is reported", () => {
    const tree = parseTags("text </x-badge>");
    expect(tree.diagnostics[0]).toMatchObject({ code: "mismatched-tag", line: 1, col: 6 });
  });

  test("closing an outer tag reports each inner tag left open", () => {
    const tree = parseTags("<x-callout>\n<x-tldr>\ninner\n</x-callout>");
    expect(tree.diagnostics).toEqual([expect.objectContaining({ code: "unclosed-tag", line: 2, col: 1 })]);
    const [outer] = elements(tree.nodes);
    expect(outer!.name).toBe("callout");
    expect(elements(outer!.children)[0]!.name).toBe("tldr");
  });

  test("reports a malformed tag with its position", () => {
    const tree = parseTags('ok\n<x-badge tone="info>broken');
    expect(tree.diagnostics[0]).toMatchObject({ code: "malformed-tag", line: 2, col: 1 });
  });

  test("raw-children tags capture their source verbatim", () => {
    const src = "<x-chart>\n| a | b |\n<x-badge>not parsed</x-badge>\n</x-chart>";
    const tree = parseTags(src, { isRaw: (n) => n === "chart" });
    expect(tree.diagnostics).toEqual([]);
    const [chart] = elements(tree.nodes);
    expect(chart!.raw).toBe("\n| a | b |\n<x-badge>not parsed</x-badge>\n");
    expect(chart!.children).toEqual([]);
  });

  test("text nodes and elements cover the source in order", () => {
    const src = "a <x-badge>b</x-badge> c";
    const tree = parseTags(src);
    expect(tree.nodes.map((n) => src.slice(n.start, n.end))).toEqual(["a ", "<x-badge>b</x-badge>", " c"]);
  });
});
