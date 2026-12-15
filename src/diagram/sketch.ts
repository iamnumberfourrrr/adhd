/**
 * The sketch post-pass. The hand-drawn plugin sketches what diagrams draw through Mermaid's
 * outline hook (flowchart, class, state, ER, mindmap, block, …); other types (sequence, gantt,
 * journey, quadrant, …) still write plain `rect`, `line`, `polygon`, `circle` and `ellipse`
 * leaves. We sketch those leaves with the plugin's own adapter (roughjs, same roles, same fixed
 * seed), so every diagram type gets the hand-drawn look. roughjs only ever writes `<path>`, so
 * anything the plugin already sketched is left alone.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { SKETCH_SEED } from "./engine.ts";

type Attrs = Record<string, string | number | number[] | undefined>;
interface SketchPath {
  set: "fillPath" | "fillSketch" | "path";
  attrs: Attrs;
}
type SketchTag = "rect" | "circle" | "ellipse" | "polygon" | "line";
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

/** Shapes covering more than this share of the diagram get a solid fill: hachure on a whole band or quadrant is noise. */
const HACHURE_MAX_SHARE = 0.12;
/** Smaller polygons (arrowheads, markers) stay crisp. */
const MIN_POLYGON_SIZE = 16;

const NUMERIC: Record<string, true> = Object.fromEntries(
  ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2"].map((k) => [k, true]),
);
const GEOMETRY: Record<SketchTag, string[]> = {
  rect: ["x", "y", "width", "height", "rx", "ry"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  polygon: ["points"],
  line: ["x1", "y1", "x2", "y2"],
};
const PAINT = ["fill", "stroke", "stroke-width", "stroke-dasharray", "fill-opacity"];
const STROKE_ONLY = ["stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dashoffset", "stroke-miterlimit"];

/** Regions whose shapes are definitions (markers, clips, gradients), never drawn as-is. */
const DEFINITIONS = /<(defs|marker|clipPath|mask|pattern|symbol)\b[\s\S]*?<\/\1>/g;
const LEAF = /<(rect|line|polygon|circle|ellipse)\b([^>]*?)\/>/g;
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

/** The bounding box of a leaf, for the size rules. */
function box(tag: SketchTag, a: Attrs): { w: number; h: number } {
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
    case "polygon": {
      const p = (a.points as number[]) ?? [];
      const xs = p.filter((_, i) => i % 2 === 0);
      const ys = p.filter((_, i) => i % 2 === 1);
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
  }
}

function sketchLeaf(tag: SketchTag, src: string, area: number): string | undefined {
  const raw = parseAttrs(src);
  if (raw.opacity === "0" || raw.visibility === "hidden") return undefined;
  const fill = painted(raw.fill) ? raw.fill : undefined;
  // SVG's default fill is black; a leaf without a fill attribute inherits its group's.
  const stroke = painted(raw.stroke) ? raw.stroke : undefined;
  if (stroke === undefined && (tag === "line" || fill === undefined)) return undefined;
  const attrs: Attrs = { ...raw };
  for (const k of Object.keys(raw)) if (NUMERIC[k]) attrs[k] = Number.parseFloat(raw[k]!);
  if (tag === "polygon") attrs.points = (raw.points ?? "").trim().split(/[\s,]+/).map(Number);
  const { w, h } = box(tag, attrs);
  if (!(w >= 0 && h >= 0) || (tag !== "line" && (w === 0 || h === 0))) return undefined;
  if (tag === "polygon" && Math.max(w, h) < MIN_POLYGON_SIZE) return undefined;

  if (tag === "line") {
    const paths = sketch(tag, { ...attrs, fill: undefined }, ROLES.EDGE, SKETCH_SEED);
    const outline = paths?.find((p) => p.set === "path");
    if (!outline) return undefined;
    return `<path${writeAttrs({ ...without(raw, GEOMETRY.line), fill: "none", d: outline.attrs.d })}/>`;
  }

  const options = stroke !== undefined && w * h <= area * HACHURE_MAX_SHARE ? ROLES.NODE : ROLES.LABEL;
  const paths = sketch(tag, attrs, options, SKETCH_SEED);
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
  return `<g${writeAttrs(group)}>${inner}</g>`;
}

/** Sketch the plain shape leaves of a rendered SVG; definitions and existing paths are untouched. */
export function sketchPlainShapes(svg: string): string {
  const skip: [number, number][] = [];
  for (const m of svg.matchAll(DEFINITIONS)) skip.push([m.index, m.index + m[0].length]);
  const view = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  const area = view ? Number(view[1]) * Number(view[2]) : Number.POSITIVE_INFINITY;
  return svg.replace(LEAF, (all, tag: SketchTag, src: string, at: number) => {
    if (skip.some(([s, e]) => at >= s && at < e)) return all;
    return sketchLeaf(tag, src, area) ?? all;
  });
}
