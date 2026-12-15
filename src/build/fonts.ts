import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import subsetFont from "subset-font";
import type { FontFile } from "../theme/fonts.ts";

const { unescapeAll } = new MarkdownIt().utils;

/** Printable ASCII: always kept, so text that scripts or readers add (toggle labels, a typed filter) still renders. */
const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");

/**
 * The characters a set of built files can show: every character in them (markup, styles and scripts included, so
 * CSS `content:` and script-set labels count), with HTML entities decoded, plus printable ASCII.
 */
export function glyphText(texts: Iterable<string>): string {
  const chars = new Set<string>(ASCII);
  for (const text of texts) {
    for (const c of text) chars.add(c);
    if (text.includes("&")) for (const c of unescapeAll(text)) chars.add(c);
  }
  return [...chars].join("");
}

/**
 * The OpenType features browsers apply by default (no Component or Theme turns others on). Keeping only these drops
 * the glyphs behind optional features (small caps, old-style figures, stylistic sets), the bulk of a subset otherwise.
 */
const DEFAULT_FEATURES = ["rvrn", "ccmp", "locl", "mark", "mkmk", "kern", "liga", "clig", "calt", "rlig", "rclt", "curs", "dist"];

/** Subset each font file to `text`'s glyphs (variation axes kept), as woff2 bytes. */
export async function subsetFonts(files: Iterable<FontFile>, text: string): Promise<Map<FontFile, Uint8Array>> {
  const unique = [...new Set(files)];
  const subsets = await Promise.all(
    unique.map((f) => subsetFont(readFileSync(f.path), text, { targetFormat: "woff2", keepFeatures: DEFAULT_FEATURES })),
  );
  return new Map(unique.map((f, i) => [f, subsets[i]!]));
}
