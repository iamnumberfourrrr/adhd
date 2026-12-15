import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { tempDir } from "./helpers.ts";

const registry = await loadComponents();
const codes = (src: string, docPath?: string) =>
  checkSource(src, { registry, docPath }).diagnostics.map((d) => `${d.line}:${d.col} ${d.code}`);

describe("adhd check lints", () => {
  test("styling in raw HTML", () => {
    expect(
      codes(
        [
          "<style>p { color: red }</style>",
          '<p style="margin: 0">a</p>',
          '<svg><rect fill="#ff0000"/><text font-size="2" x="1">t</text></svg>',
          '<span data-tone="hsl(0 50% 50%)">x</span>',
          '<font color="red">x</font>',
          '<div class="u-row u-grid-2">ok</div>',
          '<div class="fancy">no</div>',
          '<a href="#fade">anchor is fine</a>',
        ].join("\n"),
      ),
    ).toEqual(["1:1 style-element", "2:4 style-attribute", "3:12 hardcoded-color", "4:7 hardcoded-color", "5:7 hardcoded-color", "7:6 unknown-class"]);
  });

  test("HTML shown as code is not linted", () => {
    expect(codes('```html\n<div style="color: red">x</div>\n```\n\nInline `<style>` is fine.')).toEqual([]);
  });

  test("invalid Status", () => {
    expect(codes("---\nstatus: done\n---\nText")).toEqual(["2:1 invalid-status"]);
    expect(codes("---\nstatus: review\n---\nText")).toEqual([]);
  });

  test("unknown Theme in frontmatter", () => {
    expect(codes("---\ntheme: nope\n---\nText")).toEqual(["1:1 unknown-theme"]);
  });

  test("broken relative .md links, but not external, anchors or existing files", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "other.md"), "# Other");
    const doc = join(dir, "doc.md");
    const src = [
      "[ok](other.md#part) [ok](./other.md) [web](https://x.dev/a.md) [anchor](#a)",
      "[bad](missing.md) and `[code](gone.md)`",
      '<a href="nope.md">raw</a>',
      "[ref]: ../absent.md",
    ].join("\n");
    expect(codes(src, doc)).toEqual(["2:7 broken-link", "3:4 broken-link", "4:8 broken-link"]);
  });
});
