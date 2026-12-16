/**
 * The sketch post-pass. The hand-drawn plugin sketches what diagrams draw through Mermaid's
 * outline hook (flowchart, class, state, ER, mindmap, block, …); other types (sequence, gantt,
 * journey, quadrant, pie, xychart, …) still write plain `rect`, `line`, `polygon`, `circle`,
 * `ellipse` and `path` leaves. We sketch those leaves with the plugin's own adapter (roughjs,
 * same roles, same fixed seed), so every diagram type gets the hand-drawn look. roughjs draws
 * every outline twice, so a path the plugin already sketched has two or more subpaths and is
 * left alone.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { SKETCH_SEED } from "./engine.ts";

type Attrs = Record<string, string | number | number[] | undefined>;
interface SketchPath {
  set: "fillPath" | "fillSketch" | "path";
  attrs: Attrs;
}
type SketchTag = "rect" | "circle" | "ellipse" | "polygon" | "line" | "path";
interface SketchOptions {
  roughness: number;
  fillStyle: "solid" | "hachure";
  fillWeight: number;
  hachureGap: number;
}

const PLUGIN_DIR = dirname(createRequire(import.meta.url).resolve("@mermaid-js/plugin-hand-drawn/package.json"));
// The plugin's adapter and role table are not in its package `exports`, so they load by file path.
const { sketch } = (await import(join(PLUGIN_DIR, "dist", "sketch.js"))) as {
  sketch(tag: SketchTag, attrs: Attrs, options: SketchOptions, seed: number): SketchPath[] | undefined;
};
const ROLES = (await import(join(PLUGIN_DIR, "dist", "roles.js"))) as Record<"NODE" | "LABEL" | "EDGE", SketchOptions>;

/** Shapes of a kind whose largest covers more than this share of the diagram get a solid fill: hachure on a whole band, ring or quadrant is noise. */
const HACHURE_MAX_SHARE = 0.12;
/** Smaller polygons and paths (arrowheads, markers, axis ticks) stay crisp. */
const MIN_POLYGON_SIZE = 16;
/**
 * A path we sketch: one absolute subpath, as Mermaid writes its own geometry (pie slices, radar
 * curves, axes, gitGraph branches, C4 and architecture edges). roughjs output has two or more
 * subpaths; icon-pack glyphs are written in relative commands and keep their exact shape.
 */
const PLAIN_PATH = /^M[^Mm]*$/;

const NUMERIC: Record<string, true> = Object.fromEntries(
  ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2"].map((k) => [k, true]),
);
const GEOMETRY: Record<SketchTag, string[]> = {
  rect: ["x", "y", "width", "height", "rx", "ry"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  polygon: ["points"],
  line: ["x1", "y1", "x2", "y2"],
  path: ["d"],
};
const PAINT = ["fill", "stroke", "stroke-width", "stroke-dasharray", "fill-opacity"];
const STROKE_ONLY = ["stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dashoffset", "stroke-miterlimit"];

/** Regions whose shapes are definitions (markers, clips, gradients), never drawn as-is. */
const DEFINITIONS = /<(defs|marker|clipPath|mask|pattern|symbol)\b[\s\S]*?<\/\1>/g;
/** A self-closing leaf, or one that holds only a tooltip `<title>` (journey's actor dots). */
const LEAF = /<(rect|line|polygon|circle|ellipse|path)\b([^>]*?)(?:\/>|>(<title>[^<]*<\/title>)<\/\1>)/g;
const ATTR = /([a-zA-Z_:][-\w:.]*)="([^"]*)"/g;

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of src.matchAll(ATTR)) out[m[1]!] = m[2]!;
  return out;
}

function writeAttrs(attrs: Attrs): string {
  let out = "";
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue;
    out += ` ${k}="${Array.isArray(v) ? v.join(" ") : String(v)}"`;
  }
  return out;
}

function without(attrs: Record<string, string>, names: string[]): Record<string, string> {
  const out = { ...attrs };
  for (const n of names) delete out[n];
  return out;
}

const painted = (v: string | undefined) => v !== undefined && v !== "none" && v !== "transparent";

/** The bounding box of a leaf, for the size rules; `points` are a polygon's or a path outline's x,y pairs. */
function box(tag: SketchTag, a: Attrs, points: number[]): { w: number; h: number } {
  const n = (k: string) => (typeof a[k] === "number" ? (a[k] as number) : 0);
  switch (tag) {
    case "rect":
      return { w: n("width"), h: n("height") };
    case "circle":
      return { w: 2 * n("r"), h: 2 * n("r") };
    case "ellipse":
      return { w: 2 * n("rx"), h: 2 * n("ry") };
    case "line":
      return { w: Math.abs(n("x2") - n("x1")), h: Math.abs(n("y2") - n("y1")) };
    case "polygon":
    case "path": {
      const xs = points.filter((_, i) => i % 2 === 0);
      const ys = points.filter((_, i) => i % 2 === 1);
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
  }
}

/** The single outline roughjs draws for an unfilled line or path, as an edge. */
function edgeOutline(tag: SketchTag, attrs: Attrs): string | undefined {
  const outline = sketch(tag, { ...attrs, fill: undefined }, ROLES.EDGE, SKETCH_SEED)?.find((p) => p.set === "path");
  return outline?.attrs.d as string | undefined;
}

interface Leaf {
  tag: SketchTag;
  raw: Record<string, string>;
  attrs: Attrs;
  fill: string | undefined;
  stroke: string | undefined;
  /** Bounding-box area, for the hachure rule. */
  size: number;
  /** A path's edge outline, already drawn to measure it. */
  outline: string | undefined;
  title: string;
}

/** A leaf we can sketch, measured; `undefined` for one that stays as Mermaid wrote it. */
function measureLeaf(tag: SketchTag, src: string, title = ""): Leaf | undefined {
  const raw = parseAttrs(src);
  if (raw.opacity === "0" || raw.visibility === "hidden") return undefined;
  const fill = painted(raw.fill) ? raw.fill : undefined;
  // SVG's default fill is black; a leaf without a fill attribute inherits its group's.
  const stroke = painted(raw.stroke) ? raw.stroke : undefined;
  if (stroke === undefined && (tag === "line" || fill === undefined)) return undefined;
  // A path is sketched only where it has a stroke to roughen: a fill alone draws the same either way.
  if (tag === "path" && (stroke === undefined || stroke.startsWith("url(") || !PLAIN_PATH.test(raw.d ?? "") || /\bmarker\b/.test(raw.class ?? ""))) {
    return undefined;
  }
  const attrs: Attrs = { ...raw };
  for (const k of Object.keys(raw)) if (NUMERIC[k]) attrs[k] = Number.parseFloat(raw[k]!);
  let points: number[] = [];
  if (tag === "polygon") points = attrs.points = (raw.points ?? "").trim().split(/[\s,]+/).map(Number);
  // A path's extent, arcs and curves included, is read off the outline roughjs draws for it.
  const outline = tag === "path" ? edgeOutline(tag, attrs) : undefined;
  if (outline) points = (outline.match(/-?[\d.]+/g) ?? []).map(Number);
  const { w, h } = box(tag, attrs, points);
  if (!(w >= 0 && h >= 0) || (tag !== "line" && tag !== "path" && (w === 0 || h === 0))) return undefined;
  if ((tag === "polygon" || tag === "path") && Math.max(w, h) < MIN_POLYGON_SIZE) return undefined;
  return { tag, raw, attrs, fill, stroke, size: w * h, outline, title };
}

function drawLeaf(leaf: Leaf, hachure: boolean): string | undefined {
  const { tag, raw, attrs, title } = leaf;
  if (tag === "line" || (tag === "path" && leaf.fill === undefined)) {
    const d = leaf.outline ?? edgeOutline(tag, attrs);
    if (!d) return undefined;
    return `<path${writeAttrs({ ...without(raw, GEOMETRY[tag]), fill: "none", d })}${title ? `>${title}</path>` : "/>"}`;
  }
  const paths = sketch(tag, attrs, hachure ? ROLES.NODE : ROLES.LABEL, SKETCH_SEED);
  if (!paths || paths.length === 0) return undefined;
  const group = without(raw, [...GEOMETRY[tag], ...PAINT, ...STROKE_ONLY]);
  const inner = paths
    .map((p) => {
      const a: Attrs = { ...p.attrs };
      if (p.set === "path") for (const n of STROKE_ONLY) a[n] = raw[n];
      else if (p.set === "fillPath") a["fill-opacity"] = raw["fill-opacity"];
      else a["stroke-opacity"] = raw["fill-opacity"];
      return `<path${writeAttrs(a)}/>`;
    })
    .join("");
  return `<g${writeAttrs(group)}>${inner}${title}</g>`;
}

/** Leaves of one kind (pie slices, a bar series, graticule rings) share a fill style, so they read as one set. */
const kindOf = (leaf: Leaf) => `${leaf.tag} ${leaf.raw.class ?? ""} ${(leaf.raw["data-id"] ?? "").split(":")[0]}`;

/** Sketch the plain shape leaves of a rendered SVG; definitions and already sketched paths are untouched. */
export function sketchPlainShapes(svg: string): string {
  const skip: [number, number][] = [];
  for (const m of svg.matchAll(DEFINITIONS)) skip.push([m.index, m.index + m[0].length]);
  const view = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  const area = view ? Number(view[1]) * Number(view[2]) : Number.POSITIVE_INFINITY;
  const leaves = new Map<number, Leaf>();
  const largest = new Map<string, number>();
  for (const m of svg.matchAll(LEAF)) {
    if (skip.some(([s, e]) => m.index >= s && m.index < e)) continue;
    const leaf = measureLeaf(m[1] as SketchTag, m[2]!, m[3]);
    if (!leaf) continue;
    leaves.set(m.index, leaf);
    largest.set(kindOf(leaf), Math.max(largest.get(kindOf(leaf)) ?? 0, leaf.size));
  }
  return svg.replace(LEAF, (all, _tag: string, _src: string, _title: string | undefined, at: number) => {
    const leaf = leaves.get(at);
    if (!leaf) return all;
    const hachure = leaf.stroke !== undefined && largest.get(kindOf(leaf))! <= area * HACHURE_MAX_SHARE;
    return drawLeaf(leaf, hachure) ?? all;
  });
}

/** A path element with its `d`; roughjs writes absolute `M`/`L`/`C` only, which is what we compact. */
const PATH_D = /<path\b([^>]*?)\sd="([MLCZ][MLCZ\d\s,.-]*)"/g;
const PATH_TOKEN = /[MLCZ]|-?(?:\d+\.?\d*|\.\d+)/g;

/** A coordinate in tenths of a pixel, written as SVG's shortest number: `3`, `.5`, `-1.2`. */
function tenths(n: number): string {
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  const whole = Math.floor(a / 10);
  const frac = a % 10;
  return sign + (frac === 0 ? String(whole) : `${whole === 0 ? "" : whole}.${frac}`);
}

/** Numbers joined with the fewest separators: none before `-`, none between `.5` and `.5`. */
function joinNumbers(nums: number[]): string {
  let out = "";
  for (const n of nums) {
    const s = tenths(n);
    if (out !== "" && s[0] !== "-" && !(s[0] === "." && /\.\d*$/.test(out))) out += " ";
    out += s;
  }
  return out;
}

/**
 * One roughjs path rewritten in relative commands at a tenth of a pixel, with zero-length
 * segments dropped (roughjs draws them for hachure lines that clip to a point). Deltas are
 * taken between rounded points, so the error never accumulates past half a tenth.
 */
function compactD(d: string, keepDots: boolean): string {
  const tokens = d.match(PATH_TOKEN) ?? [];
  let out = "";
  let last = "";
  let x = 0; // the pen, in tenths
  let y = 0;
  let startX = 0;
  let startY = 0;
  let wx = 0; // the pen as written so far: differs from x,y only while a move is pending
  let wy = 0;
  let pending = false; // a move is written only once a segment follows it
  const emit = (cmd: string, nums: number[]) => {
    if (pending) {
      // Only a relative `m` makes the next pairs implicit relative `l`; after `M` they would be absolute.
      last = out === "" ? "M" : "m";
      out += last === "M" ? `M${joinNumbers([x, y])}` : `m${joinNumbers([x - wx, y - wy])}`;
      pending = false;
    }
    const body = joinNumbers(nums);
    // After `m`, implicit repeats are `l`; any other command repeats itself.
    const implicit = cmd !== "z" && (cmd === last || (cmd === "l" && last === "m"));
    out += !implicit ? cmd + body : body[0] === "-" ? body : ` ${body}`;
    last = cmd;
  };
  let i = 0;
  const num = () => Math.round(Number(tokens[i++]) * 10);
  let cmd = "";
  while (i < tokens.length) {
    if (/[MLCZ]/.test(tokens[i]!)) cmd = tokens[i++]!;
    if (cmd === "Z") {
      emit("z", []);
      x = wx = startX;
      y = wy = startY;
      cmd = "";
    } else if (cmd === "M") {
      x = startX = num();
      y = startY = num();
      pending = true;
      cmd = "L";
    } else if (cmd === "L" || cmd === "C") {
      const p = cmd === "L" ? [num(), num()] : [num(), num(), num(), num(), num(), num()];
      if (keepDots || p.some((v, k) => v !== (k % 2 === 0 ? x : y))) {
        emit(cmd.toLowerCase(), p.map((v, k) => v - (k % 2 === 0 ? x : y)));
        wx = p[p.length - 2]!;
        wy = p[p.length - 1]!;
      }
      x = p[p.length - 2]!;
      y = p[p.length - 1]!;
    } else {
      return d; // numbers with no command before them: leave the path as Mermaid wrote it
    }
  }
  return out;
}

/** Every roughjs-style path of a sketched SVG written shorter (relative, a tenth of a pixel); looks the same. */
export function compactPaths(svg: string): string {
  return svg.replace(PATH_D, (_all, before: string, d: string) => {
    const keepDots = /stroke-linecap="(?:round|square)"/.test(before);
    return `<path${before} d="${compactD(d, keepDots)}"`;
  });
}
