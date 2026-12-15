import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { PACKAGE_ROOT } from "../paths.ts";
import type { ResolvedTheme } from "./compile.ts";
import { SHARED_TOKENS } from "./tokens.ts";

export const FONTS_DIR = join(PACKAGE_ROOT, "assets", "fonts");
/** Serve route prefix for bundled font files: `<prefix><slug>/<file>`. */
export const FONTS_ROUTE = "/__adhd/fonts/";

const FontsFile = z.array(
  z.object({
    family: z.string().min(1),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    files: z.array(z.object({ path: z.string().min(1), weight: z.string().min(1), style: z.string().min(1) })).min(1),
  }),
);

/** One woff2 file of a bundled family. */
export interface FontFile {
  family: string;
  slug: string;
  /** File name inside `assets/fonts/<slug>/`. */
  name: string;
  /** Absolute path of the woff2 file. */
  path: string;
  /** CSS `font-weight` (a range for variable fonts, e.g. `100 900`). */
  weight: string;
  style: string;
}

/** Bundled families keyed by family name, from `assets/fonts/fonts.yaml`. */
export const BUNDLED_FONTS: ReadonlyMap<string, FontFile[]> = new Map(
  FontsFile.parse(parseYaml(readFileSync(join(FONTS_DIR, "fonts.yaml"), "utf8"))).map((f) => [
    f.family,
    f.files.map((file) => ({
      family: f.family,
      slug: f.slug,
      name: file.path,
      path: join(FONTS_DIR, f.slug, file.path),
      weight: file.weight,
      style: file.style,
    })),
  ]),
);

/** The font-family stack Tokens (`font-body`, `font-heading`, `font-mono`; not `font-weight-*`). */
const STACK_TOKENS = SHARED_TOKENS.filter((t) => t.startsWith("font-") && !t.startsWith("font-weight-"));

function firstFamily(stack: string): string {
  return stack.split(",")[0]!.trim().replace(/^(["'])(.*)\1$/, "$2");
}

/** The font files of the given bundled families; unknown families are skipped. */
export function familyFontFiles(families: Iterable<string>): FontFile[] {
  return [...new Set(families)].flatMap((family) => BUNDLED_FONTS.get(family) ?? []);
}

/** The bundled font files a Theme uses: those of every bundled family its font stacks name first. */
export function themeFontFiles(theme: ResolvedTheme): FontFile[] {
  return familyFontFiles(STACK_TOKENS.map((t) => firstFamily(theme.shared[t])));
}

/** The serve URL of a bundled font file. */
export function serveFontUrl(file: FontFile): string {
  return `${FONTS_ROUTE}${file.slug}/${encodeURIComponent(file.name)}`;
}

/** Resolve a request path under `FONTS_ROUTE` to a bundled font file; anything else is `undefined`. */
export function fontFileForRoute(pathname: string): FontFile | undefined {
  if (!pathname.startsWith(FONTS_ROUTE)) return undefined;
  const rest = pathname.slice(FONTS_ROUTE.length);
  for (const files of BUNDLED_FONTS.values()) {
    for (const file of files) if (serveFontUrl(file).slice(FONTS_ROUTE.length) === rest) return file;
  }
  return undefined;
}

/** `@font-face` rules for the given files; `url` maps each file to its `src` URL (serve route by default). */
export function fontFaceCss(files: FontFile[], url: (file: FontFile) => string = serveFontUrl): string {
  return files
    .map(
      (f) =>
        `@font-face { font-family: "${f.family}"; src: url("${url(f)}") format("woff2"); font-weight: ${f.weight}; font-style: ${f.style}; font-display: swap; }`,
    )
    .join("\n");
}
