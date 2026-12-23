/**
 * Diagram rendering with a two-level cache. `prepareDiagram` (async, from a Component's `prepare`)
 * renders Mermaid source to a Theme-independent SVG; `diagramResult` (sync, from `render`) reads
 * it back. Cache key: source + look (`diagrams` setting) + Mermaid, plugin and renderer versions.
 * No Theme or Mode: colors are `var(--…)` Tokens, so one SVG serves every Theme and Mode.
 * Memory first, then `$ADHD_HOME/cache/diagrams/<key>.svg`. Concurrent prepares of one key share
 * one render. Failures (Mermaid syntax errors, colors in the source) are kept in memory only.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { adhdHome } from "../paths.ts";
import { tokenizeColors } from "./colors.ts";
import { HAND_DRAWN_VERSION, type Look, LOOK_FONT, MERMAID_VERSION, mermaidSvg } from "./engine.ts";
import { lintDiagram } from "./lint.ts";
import { compactPaths, sketchPlainShapes } from "./sketch.ts";

export type { Look } from "./engine.ts";
export { LOOK_FONT, MERMAID_VERSION } from "./engine.ts";

/** Bump when anything that shapes the SVG changes (colors, sketch pass, engine config). */
export const RENDERER_VERSION = "3";

export type DiagramResult = { svg: string } | { error: string };

const memory = new Map<string, DiagramResult>();
const inflight = new Map<string, Promise<DiagramResult>>();
let renders = 0;

/** How many times the Mermaid engine ran in this process (cache misses). */
export function engineRenderCount(): number {
  return renders;
}

export function diagramCacheDir(): string {
  return join(adhdHome(), "cache", "diagrams");
}

/** Mermaid source as the author wrote it, minus surrounding blank lines and common indentation. */
export function normalizeSource(source: string): string {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && lines[0]!.trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === "") lines.pop();
  let min = Number.POSITIVE_INFINITY;
  for (const l of lines) if (l.trim() !== "") min = Math.min(min, /^[ \t]*/.exec(l)![0].length);
  return lines.map((l) => (Number.isFinite(min) ? l.slice(min) : l).trimEnd()).join("\n");
}

function cacheKey(source: string, look: Look): string {
  return createHash("sha256")
    .update(JSON.stringify([RENDERER_VERSION, MERMAID_VERSION, HAND_DRAWN_VERSION, look, source]))
    .digest("hex")
    .slice(0, 32);
}

function readDisk(key: string): string | undefined {
  try {
    return readFileSync(join(diagramCacheDir(), `${key}.svg`), "utf8");
  } catch {
    return undefined;
  }
}

function writeDisk(key: string, svg: string): void {
  const dir = diagramCacheDir();
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = join(dir, `${key}.${process.pid}.tmp`);
    writeFileSync(tmp, svg);
    renameSync(tmp, join(dir, `${key}.svg`));
  } catch {
    // A read-only or full disk only costs a re-render next time.
  }
}

/** The first line of Mermaid's message, which carries the position and the fix. */
function mermaidMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const first = message.split("\n")[0]!.trim();
  if (/No diagram type detected/.test(first)) {
    return "Mermaid: unknown diagram type; the first line must name one, e.g. `flowchart LR`, `sequenceDiagram`, `classDiagram`";
  }
  return `Mermaid: ${first}`;
}

/** Stands in for a literal `#` while Mermaid parses a sequence diagram (private use, so Doc text can't collide). */
const HASH = "\uE010";
const SEQUENCE = /^(?:\s*(?:%%.*)?\n)*\s*sequenceDiagram\b/;

/**
 * Mermaid's sequence diagram parser treats `#` as the start of a comment, so `participant #run` or `A->>B: #retry()`
 * renders blank. Hide every literal `#` (not an entity such as `#35;`) from the parser, and put it back in the SVG.
 */
export function protectSequenceHashes(source: string): string {
  if (!SEQUENCE.test(source)) return source;
  return source
    .split("\n")
    .map((line) => (line.trimStart().startsWith("%%") ? line : line.replace(/#(?!\w+;)/g, HASH)))
    .join("\n");
}

async function renderFresh(key: string, source: string, look: Look): Promise<DiagramResult> {
  renders++;
  try {
    const raw = await mermaidSvg(`adhd-${key.slice(0, 12)}`, protectSequenceHashes(source), look);
    const svg = raw.svg.replaceAll(HASH, "#");
    const themed = tokenizeColors(svg);
    const out = look === "sketch" ? compactPaths(sketchPlainShapes(themed)) : themed;
    writeDisk(key, out);
    return { svg: out };
  } catch (err) {
    return { error: mermaidMessage(err) };
  }
}

/** The cached result for `source`, if `prepareDiagram` (in any process) produced it. Synchronous. */
export function diagramResult(source: string, look: Look): DiagramResult | undefined {
  const src = normalizeSource(source);
  const lint = lintDiagram(src);
  if (lint) return { error: lint };
  const key = cacheKey(src, look);
  const hit = memory.get(key);
  if (hit) return hit;
  const svg = readDisk(key);
  if (svg === undefined) return undefined;
  const result = { svg };
  memory.set(key, result);
  return result;
}

/** Render `source` into the cache unless it is there already. Never rejects. */
export function prepareDiagram(source: string, look: Look): Promise<DiagramResult> {
  const src = normalizeSource(source);
  const cached = diagramResult(src, look);
  if (cached) return Promise.resolve(cached);
  const key = cacheKey(src, look);
  let pending = inflight.get(key);
  if (!pending) {
    pending = renderFresh(key, src, look).then((result) => {
      memory.set(key, result);
      inflight.delete(key);
      return result;
    });
    inflight.set(key, pending);
  }
  return pending;
}

