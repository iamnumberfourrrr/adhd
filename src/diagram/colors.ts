/**
 * Theme-independent diagram colors. Mermaid 13 writes every themed color as
 * `--_alias:var(--mermaid-<name>,<fallback>)` on the SVG root, where the fallback is either a base
 * color or a CSS derivation (`color-mix`, relative colors) of other aliases. We replace each such
 * reference with a semantic Token when we pin the variable, and otherwise keep its derivation,
 * which then derives from Tokens too. A variable whose derivation still holds a literal color
 * (a diagram-specific default such as gantt's `critBkgColor: red`) gets a Token picked by its role
 * in the name (text, border, fill).
 *
 * Palettes (pie slices, timeline sections, git branches, chart series) are written as literal
 * colors, so we render with sentinel palettes (`#0a<palette><slot>`) and swap each sentinel, also
 * one brightened by a constant factor, for its Token. The few constants diagrams hardcode (journey
 * faces, architecture's built-in icons, sankey's Tableau palette) are mapped from a fixed table,
 * and any other literal by lightness. The SVG then recolors with the Theme and Mode, with no
 * re-render, and its cache key holds no Theme or Mode.
 */

/** Semantic Token for each Mermaid theme variable we pin; the rest derive from these. */
const VARIABLES: Record<string, string> = {
  // Base inputs: everything else derives from them.
  background: "var(--color-surface)",
  primaryColor: "var(--color-accent-soft)",
  secondaryColor: "var(--color-surface-sunken)",
  tertiaryColor: "var(--color-surface-sunken)",
  primaryTextColor: "var(--color-text)",
  secondaryTextColor: "var(--color-text)",
  tertiaryTextColor: "var(--color-text)",
  lineColor: "var(--color-text-muted)",
  textColor: "var(--color-text)",
  // Derived by Mermaid with black/white mixes; pinned so they follow the Theme's own pairs.
  primaryBorderColor: "var(--color-accent)",
  secondaryBorderColor: "var(--color-border-strong)",
  tertiaryBorderColor: "var(--color-border-strong)",
  mainBkg: "var(--color-accent-soft)",
  nodeBorder: "var(--color-accent)",
  nodeTextColor: "var(--color-text)",
  clusterBkg: "var(--color-surface-sunken)",
  clusterBorder: "var(--color-border-strong)",
  titleColor: "var(--color-text)",
  edgeLabelBackground: "var(--color-surface)",
  arrowheadColor: "var(--color-text-muted)",
  defaultLinkColor: "var(--color-text-muted)",
  border1: "var(--color-border-strong)",
  border2: "var(--color-border)",
  noteBkgColor: "var(--status-warning-soft)",
  noteBorderColor: "var(--status-warning)",
  noteTextColor: "var(--color-text)",
  errorBkgColor: "var(--status-danger-soft)",
  errorTextColor: "var(--status-danger)",
  gridColor: "var(--color-border)",
  // Sequence.
  activationBkgColor: "var(--color-surface-sunken)",
  activationBorderColor: "var(--color-border-strong)",
  // Gantt.
  sectionBkgColor: "var(--color-surface-sunken)",
  altSectionBkgColor: "var(--color-surface)",
  sectionBkgColor2: "var(--color-surface-sunken)",
  taskBkgColor: "var(--color-accent-soft)",
  taskBorderColor: "var(--color-accent)",
  activeTaskBkgColor: "var(--color-accent-soft)",
  activeTaskBorderColor: "var(--color-accent)",
  doneTaskBkgColor: "var(--color-surface-sunken)",
  doneTaskBorderColor: "var(--color-border-strong)",
  critBkgColor: "var(--status-danger-soft)",
  critBorderColor: "var(--status-danger)",
  todayLineColor: "var(--status-danger)",
  // Pie.
  pieStrokeColor: "var(--color-surface)",
  pieOuterStrokeColor: "var(--color-border)",
  pieTitleTextColor: "var(--color-text)",
  pieSectionTextColor: "var(--color-text)",
  pieLegendTextColor: "var(--color-text)",
  // ER, journey, packet, radar.
  erMarkerFill: "var(--color-surface)",
  faceColor: "var(--status-warning-soft)",
  packetBlockFillColor: "var(--color-accent-soft)",
  packetBlockStrokeColor: "var(--color-accent)",
  packetLabelColor: "var(--color-text)",
  packetStartByteColor: "var(--color-text-muted)",
  packetEndByteColor: "var(--color-text-muted)",
  radarGraticuleColor: "var(--color-border)",
  // C4: people and our systems in the accent, external ones muted.
  c4PersonBgColor: "var(--color-accent)",
  c4PersonBorderColor: "var(--color-accent)",
  c4SystemBgColor: "var(--color-accent)",
  c4SystemBorderColor: "var(--color-accent)",
  c4ElementTextColor: "var(--color-accent-fg)",
};

const CHART_COUNT = 6;
const chart = (i: number) => `var(--chart-${(i % CHART_COUNT) + 1})`;
/** A chart color softened toward the surface, for boxes that carry text in the Theme's text color. */
const softChart = (i: number) => `color-mix(in srgb, ${chart(i)} 40%, var(--color-surface))`;
for (let i = 1; i <= 12; i++) VARIABLES[`pie${i}`] = chart(i - 1);

/** Palette name → what each of its slots becomes. */
const PALETTES: [name: string, size: number, token: (slot: number) => string][] = [
  // Section boxes (timeline, mindmap, kanban) carry text: soft fills, the full color for their rules.
  ["cScale", 12, softChart],
  ["seriesColorArray", 12, chart],
  ["plotColorArray", 12, chart],
  ["git", 8, chart],
  ["cScaleInv", 12, chart],
  ["gitInv", 8, () => "var(--color-text)"],
  ["cScaleLabel", 12, () => "var(--color-text)"],
  // Branch labels sit on the full branch color: the page background reads on every Theme's chart colors.
  ["gitBranchLabel", 8, () => "var(--color-bg)"],
];

/** The literal sentinel's first byte; Mermaid brightens some palette entries by a factor (timeline events). */
const SENTINEL_BASE = 10;
const hex2 = (n: number) => n.toString(16).padStart(2, "0");

/** `themeVariables` entries that replace every palette with sentinels (and journey's actor dots). */
export const PALETTE_SENTINELS: Record<string, string[]> = Object.fromEntries(
  PALETTES.map(([name, size], p) => [name, Array.from({ length: size }, (_, i) => `#${hex2(SENTINEL_BASE)}${hex2(p + 1)}${hex2(i)}`)]),
);
/** Config sections with literal color lists, also set to sentinels. */
export const CONFIG_SENTINELS = {
  journey: { actorColours: PALETTE_SENTINELS.cScale!.slice(0, CHART_COUNT) },
};

/** The Token of a sentinel, also one scaled by a constant factor (`#0c0901` is `#0a0901` × 1.2). */
function sentinelToken(r: number, g: number, b: number): string | undefined {
  if (r < SENTINEL_BASE || r > SENTINEL_BASE * 1.5) return undefined;
  const f = r / SENTINEL_BASE;
  const p = Math.round(g / f) - 1;
  const slot = Math.round(b / f);
  const palette = PALETTES[p];
  if (!palette || slot >= palette[1]) return undefined;
  if (Math.abs(g - (p + 1) * f) > 1 || Math.abs(b - slot * f) > 1) return undefined;
  return palette[2](slot);
}

/** Constants diagrams draw in every Mermaid theme, by the role they play. */
const KNOWN: Record<string, string> = {
  // Journey: box outlines, faces, actor dot outlines.
  "#666": "var(--color-text-muted)",
  "#666666": "var(--color-text-muted)",
  "#999": "var(--color-border-strong)",
  "#999999": "var(--color-border-strong)",
  "#000": "var(--color-text)",
  "#000000": "var(--color-text)",
  // Architecture's built-in icons: blue squares with white strokes.
  "#087ebf": "var(--color-accent)",
  "#fff": "var(--color-accent-fg)",
  "#ffffff": "var(--color-accent-fg)",
};
// Sankey's d3 Tableau 10 node palette.
["#4e79a7", "#f28e2c", "#e15759", "#76b7b2", "#59a14f", "#edc949", "#af7aa1", "#ff9da7", "#9c755f", "#bab0ab"].forEach(
  (hex, i) => {
    KNOWN[hex] = chart(i);
  },
);

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  grey: [128, 128, 128],
  gray: [128, 128, 128],
  lightgrey: [211, 211, 211],
  lightgray: [211, 211, 211],
};

function rgbOf(color: string): [number, number, number] | undefined {
  const named = NAMED[color.toLowerCase()];
  if (named) return named;
  let h = color.slice(1);
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join("");
  if (h.length !== 6 && h.length !== 8) return undefined;
  return [Number.parseInt(h.slice(0, 2), 16), Number.parseInt(h.slice(2, 4), 16), Number.parseInt(h.slice(4, 6), 16)];
}

/** A Token for any literal color: sentinel, known constant, else by lightness. */
function literalToken(color: string): string {
  const known = KNOWN[color.toLowerCase()];
  if (known) return known;
  const rgb = rgbOf(color);
  if (!rgb) return "var(--color-text-muted)";
  const sentinel = sentinelToken(...rgb);
  if (sentinel) return sentinel;
  const light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  if (light > 0.85) return "var(--color-surface-sunken)";
  if (light > 0.55) return "var(--color-border)";
  if (light > 0.3) return "var(--color-text-muted)";
  return "var(--color-text)";
}

/** A Token for an unpinned variable whose default is a literal, by the role its name gives it. */
function roleToken(name: string): string {
  if (/Text|Label|Title|Font/i.test(name)) return "var(--color-text)";
  if (/Border|Stroke|Line|Grid|Graticule|Outline|Edge/i.test(name)) return "var(--color-border-strong)";
  if (/Crit|Error|Danger/i.test(name)) return "var(--status-danger-soft)";
  if (/Done|Alt|Section|Bkg|Bg|Fill|Background/i.test(name)) return "var(--color-surface-sunken)";
  return "var(--color-text-muted)";
}

/** Index just past the `)` matching the `(` at `open`. */
function closeParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i + 1;
  }
  return s.length;
}

const MERMAID_VAR = "var(--mermaid-";
const RAW_COLOR =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?!\s*from\b)|(?<![-\w&#])(?:black|white|lightgrey|lightgray|grey|gray|red|green|blue)(?![-\w])/gi;

/** Replace `var(--mermaid-<name>,<fallback>)` with its Token, else its fallback (or a role Token). */
function rewriteVars(s: string): string {
  let out = "";
  let from = 0;
  for (let at = s.indexOf(MERMAID_VAR); at >= 0; at = s.indexOf(MERMAID_VAR, from)) {
    const end = closeParen(s, at + 3);
    const inner = s.slice(at + MERMAID_VAR.length, end - 1);
    const comma = inner.indexOf(",");
    const name = comma < 0 ? inner : inner.slice(0, comma);
    let value = VARIABLES[name];
    if (value === undefined) {
      value = withLiteralSentinels(rewriteVars(comma < 0 ? "" : inner.slice(comma + 1)));
      if (/color|bkg|bg|fill|stroke|border/i.test(name) && rawColors(value).length > 0) value = roleToken(name);
    }
    out += s.slice(from, at) + value;
    from = end;
  }
  return out + s.slice(from);
}

const HEX = /#[0-9a-f]{6}\b/gi;
const withLiteralSentinels = (s: string) =>
  s.replace(HEX, (hex) => {
    const rgb = rgbOf(hex)!;
    return sentinelToken(...rgb) ?? hex;
  });

/** Color-bearing attributes and style declarations whose literal values we replace. */
const PAINT_ATTR = /\b(fill|stroke|stop-color|flood-color|color)="([^"]*)"/g;

/** Theme-independent SVG: every color a semantic Token (or a CSS derivation of Tokens). */
export function tokenizeColors(svg: string): string {
  const rewritten = withLiteralSentinels(rewriteVars(svg));
  return rewritten.replace(PAINT_ATTR, (_, attr: string, value: string) => `${attr}="${value.replace(RAW_COLOR, literalToken)}"`);
}

/** Raw colors left in SVG or CSS (should be none): hex, color functions over literals, named colors. */
export function rawColors(svg: string): string[] {
  const body = svg.replace(/<text\b[^>]*>[^<]*<\/text>/g, "").replace(/\bdata-[a-z-]+="[^"]*"/g, "");
  return [...new Set(body.match(RAW_COLOR) ?? [])];
}
