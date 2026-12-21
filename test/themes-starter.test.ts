import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { MODED_TOKENS, SHARED_TOKENS } from "../src/theme/tokens.ts";

const ROOT = join(import.meta.dirname, "..");
const MODES = ["light", "dark"] as const;

type Mode = (typeof MODES)[number];
type Values = Record<string, string | number>;
interface ThemeFile {
  name: string;
  extends?: string;
  primitives: Record<string, string>;
  shared: Values;
  modes: Record<Mode, Values>;
}
interface FontEntry {
  family: string;
  slug: string;
  license: string;
  licenseFile: string;
  source: string;
  files: { path: string; weight: string; style: string }[];
}

const COLOR_TOKEN = /^(color|status|syntax|chart)-/;
const HEX = /^#[0-9a-f]{6}$/i;
const AA = 4.5;
/** WCAG AAA body text, required of Themes in `AAA_THEMES`. */
const AAA = 7;
/** WCAG 1.4.11 non-text contrast, for chart series against the page. */
const NON_TEXT = 3;

function loadTheme(name: string): ThemeFile {
  return parse(readFileSync(join(ROOT, "themes", `${name}.yaml`), "utf8")) as ThemeFile;
}

/**
 * The designed Themes: every bundled Theme with its own palette that extends `base` directly.
 * `base` is the root and `familiar` is `base` renamed, so neither is a design of its own.
 */
const DESIGNED_THEMES = readdirSync(join(ROOT, "themes"))
  .filter((f) => f.endsWith(".yaml"))
  .map((f) => loadTheme(f.slice(0, -".yaml".length)))
  .filter((t) => t.extends === "base" && t.primitives !== undefined)
  .map((t) => t.name)
  .sort();
/** Designed Themes whose body text and links must reach AAA on the page and surfaces. */
const AAA_THEMES = new Set(["legible"]);

const fonts = parse(readFileSync(join(ROOT, "assets/fonts/fonts.yaml"), "utf8")) as FontEntry[];

/** Resolves one Mode of a Theme against its own primitives; a value equal to a primitive name is a reference. */
function resolveMode(theme: ThemeFile, mode: Mode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [token, value] of Object.entries(theme.modes[mode])) {
    const raw = String(value);
    out[token] = theme.primitives[raw] ?? raw;
  }
  return out;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The text/background pairs every starter Theme must keep at WCAG AA. */
const TEXT_PAIRS: [fg: string, bg: string][] = [
  ...["color-text", "color-heading", "color-text-muted", "color-link"].flatMap((fg) =>
    ["color-bg", "color-surface"].map((bg): [string, string] => [fg, bg]),
  ),
  // Subtle text is still text (file-tree notes, dates, line numbers, the TOC title), on pages, on code and on marked and diff lines.
  ...["color-bg", "color-surface", "color-surface-sunken", "color-accent-soft", "status-success-soft", "status-danger-soft"].map(
    (bg): [string, string] => ["color-text-subtle", bg],
  ),
  ["color-accent-fg", "color-accent"],
  // Components use the accent as text too (TL;DR and decision labels, card titles, tabs, summaries).
  ...["color-bg", "color-surface", "color-accent-soft"].map((bg): [string, string] => ["color-accent", bg]),
];

const SYNTAX_TOKENS = MODED_TOKENS.filter((t) => t.startsWith("syntax-"));
/** Backgrounds code text sits on: code blocks, highlighted lines (`is-marked`, diff hunks) and added and removed diff lines. */
const SYNTAX_BACKGROUNDS = [
  "color-bg",
  "color-surface",
  "color-surface-sunken",
  "color-accent-soft",
  "status-success-soft",
  "status-danger-soft",
];
const CHART_TOKENS = MODED_TOKENS.filter((t) => t.startsWith("chart-"));

test("finds the designed Themes", () => {
  expect(DESIGNED_THEMES).toEqual(expect.arrayContaining(["paper", "swiss", "terminal"]));
});

function expectTextPairs(theme: ThemeFile, mode: Mode): void {
  const v = resolveMode(theme, mode);
  for (const [fg, bg] of TEXT_PAIRS) {
    const ratio = contrast(v[fg]!, v[bg]!);
    expect({ fg, bg, ok: ratio >= AA, ratio }).toMatchObject({ fg, bg, ok: true });
  }
}

// base (and familiar, which is base) has system font stacks and no `extends`, so it sits outside the designed-Theme suite.
test.each(MODES)("base meets WCAG AA for text pairs in %s", (mode) => expectTextPairs(loadTheme("base"), mode));

function expectSyntaxContrast(theme: ThemeFile, mode: Mode): void {
  const v = resolveMode(theme, mode);
  for (const token of SYNTAX_TOKENS) {
    for (const bg of SYNTAX_BACKGROUNDS) {
      const ratio = contrast(v[token]!, v[bg]!);
      expect({ token, bg, ok: ratio >= AA, ratio }).toMatchObject({ token, bg, ok: true });
    }
  }
}

test.each(MODES)("base keeps syntax Tokens legible on code backgrounds in %s", (mode) => expectSyntaxContrast(loadTheme("base"), mode));

describe.each(DESIGNED_THEMES)("designed Theme %s", (name) => {
  const theme = loadTheme(name);

  test("is named after its file and extends base", () => {
    expect(theme.name).toBe(name);
    expect(theme.extends).toBe("base");
  });

  test("sets every shared Token and no unknown ones", () => {
    expect(Object.keys(theme.shared).sort()).toEqual([...SHARED_TOKENS].sort());
    for (const token of SHARED_TOKENS) expect(String(theme.shared[token]).trim()).not.toBe("");
  });

  test.each(MODES)("sets every moded Token in %s, colors via resolvable hex primitives", (mode) => {
    const values = theme.modes[mode];
    expect(Object.keys(values).sort()).toEqual([...MODED_TOKENS].sort());
    for (const token of MODED_TOKENS) {
      const raw = String(values[token]);
      expect(raw.trim()).not.toBe("");
      if (!COLOR_TOKEN.test(token)) continue;
      expect({ token, ref: raw, resolved: raw in theme.primitives }).toEqual({ token, ref: raw, resolved: true });
      expect(theme.primitives[raw]).toMatch(HEX);
    }
  });

  test.each(MODES)("meets WCAG AA for text pairs in %s", (mode) => expectTextPairs(theme, mode));

  if (AAA_THEMES.has(name)) {
    test.each(MODES)("meets WCAG AAA for body text and links in %s", (mode) => {
      const v = resolveMode(theme, mode);
      for (const fg of ["color-text", "color-link"]) {
        for (const bg of ["color-bg", "color-surface"]) {
          const ratio = contrast(v[fg]!, v[bg]!);
          expect({ fg, bg, ok: ratio >= AAA, ratio }).toMatchObject({ fg, bg, ok: true });
        }
      }
    });
  }

  test.each(MODES)("keeps syntax Tokens legible and distinct in %s", (mode) => {
    expectSyntaxContrast(theme, mode);
    const v = resolveMode(theme, mode);
    const colors = SYNTAX_TOKENS.map((t) => v[t]!.toLowerCase());
    expect(new Set(colors).size).toBe(colors.length);
  });

  test.each(MODES)("keeps chart Tokens visible and distinct in %s", (mode) => {
    const v = resolveMode(theme, mode);
    for (const token of CHART_TOKENS) {
      for (const bg of ["color-bg", "color-surface"]) {
        const ratio = contrast(v[token]!, v[bg]!);
        expect({ token, bg, ok: ratio >= NON_TEXT, ratio }).toMatchObject({ token, bg, ok: true });
      }
    }
    const colors = CHART_TOKENS.map((t) => v[t]!.toLowerCase());
    expect(new Set(colors).size).toBe(colors.length);
  });

  test("names a bundled family first in every font stack", () => {
    const families = new Set(fonts.map((f) => f.family));
    for (const token of ["font-body", "font-heading", "font-mono"] as const) {
      const first = String(theme.shared[token]).split(",")[0]!.trim().replace(/^["']|["']$/g, "");
      expect({ token, first, registered: families.has(first) }).toEqual({ token, first, registered: true });
    }
  });
});

describe("bundled fonts", () => {
  test("registers each family once with a unique slug", () => {
    expect(new Set(fonts.map((f) => f.family)).size).toBe(fonts.length);
    expect(new Set(fonts.map((f) => f.slug)).size).toBe(fonts.length);
  });

  test.each(fonts.map((f) => [f.family, f] as const))("%s files exist as woff2 with licence and source", (_, font) => {
    expect(font.license).toMatch(/^(OFL-1\.1|Apache-2\.0)$/);
    expect(font.source).toMatch(/^https:\/\//);
    expect(font.files.length).toBeGreaterThan(0);
    const dir = join(ROOT, "assets/fonts", font.slug);
    expect(existsSync(join(dir, font.licenseFile))).toBe(true);
    for (const file of font.files) {
      const bytes = readFileSync(join(dir, file.path));
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("wOF2");
    }
  });
});
