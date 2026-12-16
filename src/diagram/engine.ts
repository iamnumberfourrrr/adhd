/**
 * The Mermaid engine. Mermaid 13 is DOM-free: it parses, lays out and writes SVG in-process,
 * measuring text from font tables instead of a browser canvas. We build those tables from the
 * same bundled woff2 files the Page loads, so layout matches what the browser draws.
 * One API object per look (`sketch`, `mermaid`), created on first use.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { handDrawn } from "@mermaid-js/plugin-hand-drawn";
import { createMermaid, type Mermaid } from "mermaid";
import { BUNDLED_FONTS } from "../theme/fonts.ts";
import { CONFIG_SENTINELS, PALETTE_SENTINELS } from "./colors.ts";
import { fitNotes } from "./notes.ts";

export type Look = "sketch" | "mermaid";

const require = createRequire(import.meta.url);
const MERMAID_DIR = dirname(require.resolve("mermaid/package.json"));
const HAND_DRAWN_DIR = dirname(require.resolve("@mermaid-js/plugin-hand-drawn/package.json"));

export const MERMAID_VERSION: string = JSON.parse(readFileSync(join(MERMAID_DIR, "package.json"), "utf8")).version;
export const HAND_DRAWN_VERSION: string = JSON.parse(readFileSync(join(HAND_DRAWN_DIR, "package.json"), "utf8")).version;

/** The bundled family each look draws labels with; the Page loads it via `ctx.useFont`. */
export const LOOK_FONT: Record<Look, string> = { sketch: "Excalifont", mermaid: "Inter" };

/** Fixed roughjs seed: the same source always draws the same sketch. */
export const SKETCH_SEED = 7;

interface FontTableModule {
  fontTable(
    files: { regular: { name: string; bytes: Uint8Array }; bold?: { name: string; bytes: Uint8Array } },
    options: { family?: string; aliases?: string[]; weights?: number[] },
    brotli?: (data: Uint8Array, maxLength: number) => Uint8Array,
  ): { table: unknown; warnings: readonly string[] };
}

const brotli = (data: Uint8Array, maxLength: number) => brotliDecompressSync(data, { maxOutputLength: maxLength });

async function fontTables(): Promise<unknown[]> {
  // Not in mermaid's `exports`: the generator behind `mermaid font-table`, loaded by path.
  const { fontTable } = (await import(join(MERMAID_DIR, "dist", "font-table", "generate.js"))) as FontTableModule;
  return Object.values(LOOK_FONT).map((family) => {
    const file = BUNDLED_FONTS.get(family)?.find((f) => f.style === "normal");
    if (!file) throw new Error(`bundled font "${family}" is missing from assets/fonts/fonts.yaml`);
    const bytes = new Uint8Array(readFileSync(file.path));
    // Variable fonts: regular 400, bold 700. Static Excalifont has one weight for both.
    const variable = file.weight.includes(" ");
    return fontTable(
      { regular: { name: file.name, bytes }, bold: { name: file.name, bytes } },
      { family, weights: variable ? [400, 700] : undefined },
      brotli,
    ).table;
  });
}

let engines: Promise<Record<Look, Mermaid>> | undefined;

async function create(): Promise<Record<Look, Mermaid>> {
  const tables = await fontTables();
  const make = async (look: Look): Promise<Mermaid> => {
    const m = createMermaid();
    // Every look fits sequence notes to their text; sketch also draws hand-drawn.
    await m.registerExternalDiagrams(look === "sketch" ? [handDrawn, fitNotes] : [fitNotes]);
    m.initialize({
      theme: "base",
      deterministic: true,
      deterministicIds: true,
      securityLevel: "strict",
      fontFamily: `"${LOOK_FONT[look]}", sans-serif`,
      fontTables: tables,
      ...CONFIG_SENTINELS,
      themeVariables: { fontFamily: `"${LOOK_FONT[look]}", sans-serif`, ...PALETTE_SENTINELS },
      ...(look === "sketch" ? { handDrawn: true, handDrawnSeed: SKETCH_SEED } : {}),
    } as Parameters<Mermaid["initialize"]>[0]);
    return m;
  };
  return { sketch: await make("sketch"), mermaid: await make("mermaid") };
}

/** Raw Mermaid SVG for `source` (throws Mermaid's error on bad syntax). */
export async function mermaidSvg(id: string, source: string, look: Look): Promise<{ svg: string; diagramType: string }> {
  engines ??= create();
  const engine = (await engines)[look];
  const result = await engine.render(id, source);
  return { svg: result.svg, diagramType: result.diagramType };
}
