import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { UTILITIES } from "../src/chrome/utilities.ts";
import { COMPONENTS_DIR, PACKAGE_ROOT } from "../src/paths.ts";
import { MODED_TOKENS, SHARED_TOKENS } from "../src/theme/tokens.ts";

const SEMANTIC = new Set<string>([...MODED_TOKENS, ...SHARED_TOKENS]);
const NAMED_COLORS =
  /(?<![-\w])(?:black|white|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|maroon|navy|teal|olive|lime|aqua|fuchsia|cyan|magenta|brown|gold|indigo|violet)(?![-\w])/i;

/** Problems in a stylesheet: raw colors, or `var(--x)` that is not a semantic Token. Chrome layout variables
 * (`--adhd-*`) are allowed only in the sheet that declares them; they carry geometry, never appearance. */
function lint(css: string): string[] {
  const out: string[] = [];
  const own = new Set([...css.matchAll(/(--adhd-[a-z0-9-]+)\s*:/g)].map((m) => m[1]!.slice(2)));
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  body.split("\n").forEach((line, i) => {
    const at = `line ${i + 1}`;
    const hex = /#[0-9a-f]{3,8}\b/i.exec(line.replace(/^[^{]*\{/, "{"));
    if (hex && line.includes(":")) out.push(`${at}: raw color ${hex[0]}`);
    const fn = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/i.exec(line);
    if (fn) out.push(`${at}: raw color ${fn[0]}`);
    for (const decl of line.matchAll(/:\s*([^;{}]+)/g)) {
      const named = NAMED_COLORS.exec(decl[1]!);
      if (named) out.push(`${at}: named color ${named[0]}`);
    }
    for (const v of line.matchAll(/var\(\s*--([a-zA-Z0-9-]+)/g)) {
      if (!SEMANTIC.has(v[1]!) && !own.has(v[1]!)) out.push(`${at}: var(--${v[1]}) is not a semantic Token`);
    }
  });
  return out;
}

const sheets: [string, string][] = [];
for (const name of readdirSync(COMPONENTS_DIR)) {
  const file = join(COMPONENTS_DIR, name, "style.css");
  if (existsSync(file)) sheets.push([`src/components/${name}/style.css`, file]);
}
for (const name of ["base.css", "utilities.css"]) sheets.push([`src/chrome/${name}`, join(PACKAGE_ROOT, "src", "chrome", name)]);

describe("stylesheets use semantic Tokens only", () => {
  test("the lint catches what it should", () => {
    expect(lint(".a { color: #fff; background: rgb(0 0 0); border-color: red; padding: var(--space-9); }")).toHaveLength(4);
    expect(lint(".a { color: var(--color-text); border: 0 solid transparent; }")).toEqual([]);
  });
  for (const [label, file] of sheets) {
    test(label, () => expect(lint(readFileSync(file, "utf8"))).toEqual([]));
  }
});

test("utilities.css implements exactly the documented utility classes", () => {
  const css = readFileSync(join(PACKAGE_ROOT, "src", "chrome", "utilities.css"), "utf8");
  const defined = new Set([...css.matchAll(/\.(u-[a-z0-9-]+)/g)].map((m) => m[1]!));
  expect([...defined].sort()).toEqual(Object.keys(UTILITIES).sort());
});
