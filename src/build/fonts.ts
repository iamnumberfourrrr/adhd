import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import subsetFont from "subset-font";
import type { ResolvedTheme } from "../theme/compile.ts";
import { type FontFile, themeFontFiles } from "../theme/fonts.ts";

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

/** A variable font's weight axis, narrowed to the weights a page can ask for. */
export interface WeightRange {
  min: number;
  max: number;
}

const NAMED_WEIGHTS: Record<string, number> = { normal: 400, bold: 700 };

/**
 * The weights `themes` can ask each of their variable fonts for: the body and heading weights, and 700 for bold
 * text, clamped to the font's own range. Static fonts are left out (they have no axis to narrow).
 */
export function weightRanges(themes: Iterable<ResolvedTheme>): Map<FontFile, WeightRange> {
  const ranges = new Map<FontFile, WeightRange>();
  for (const theme of themes) {
    const weights = [theme.shared["font-weight-body"], theme.shared["font-weight-heading"], "700"]
      .map((w) => NAMED_WEIGHTS[w] ?? Number(w))
      .filter((w) => Number.isFinite(w));
    for (const file of themeFontFiles(theme)) {
      const [low, high] = file.weight.split(/\s+/).map(Number);
      if (low === undefined || high === undefined) continue;
      const seen = ranges.get(file);
      const min = Math.min(seen?.min ?? high, ...weights);
      const max = Math.max(seen?.max ?? low, ...weights);
      ranges.set(file, { min: Math.max(low, min), max: Math.min(high, max) });
    }
  }
  return ranges;
}

/** Subset each font file to `text`'s glyphs as woff2 bytes; a variable font in `weights` also drops the weights outside its range. */
export async function subsetFonts(files: Iterable<FontFile>, text: string, weights: Map<FontFile, WeightRange> = new Map()): Promise<Map<FontFile, Uint8Array>> {
  const unique = [...new Set(files)];
  const subsets = await Promise.all(
    unique.map((f) => {
      const range = weights.get(f);
      return subsetFont(readFileSync(f.path), text, { targetFormat: "woff2", keepFeatures: DEFAULT_FEATURES, ...(range ? { variationAxes: { wght: range } } : {}) });
    }),
  );
  return new Map(unique.map((f, i) => [f, subsets[i]!]));
}
