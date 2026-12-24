/**
 * Syntax highlighting for code-bearing Components (`code`, `diff`, `command`).
 * Shiki tokenizes at render time; every color is a `var(--syntax-*)` semantic Token, so switching
 * Theme or Mode recolors code with no re-render. The highlighter loads once, at module top level,
 * so highlighting itself is synchronous.
 */
import { createHighlighter, type ThemeRegistration } from "shiki";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { z } from "zod";
import { escapeHtml, raw, type SafeHtml } from "../html.ts";
import type { SemanticToken } from "../theme/tokens.ts";

type SyntaxToken = Extract<SemanticToken, `syntax-${string}`>;

/** TextMate scopes per syntax Token. Shiki picks the most specific matching scope. */
const SCOPES: Record<SyntaxToken, string[]> = {
  "syntax-comment": ["comment", "punctuation.definition.comment", "string.comment"],
  "syntax-string": [
    "string",
    "punctuation.definition.string",
    "string.regexp",
    "markup.inline.raw",
    "markup.fenced_code",
    "constant.other.symbol",
  ],
  "syntax-number": ["constant.numeric", "keyword.other.unit"],
  "syntax-constant": [
    "constant",
    "constant.language",
    "constant.character",
    "constant.other",
    "support.constant",
    "variable.other.constant",
    "variable.other.enummember",
    "entity.name.constant",
  ],
  "syntax-keyword": [
    "keyword",
    "storage",
    "storage.type",
    "storage.modifier",
    "keyword.control",
    "entity.name.tag",
    "markup.heading",
    "variable.language",
  ],
  "syntax-operator": ["keyword.operator", "punctuation.accessor", "punctuation.separator.key-value", "markup.deleted"],
  "syntax-function": [
    "entity.name.function",
    "support.function",
    "meta.function-call.generic",
    "entity.name.command",
    "support.function.builtin",
    "markup.bold",
    "markup.inserted",
  ],
  "syntax-type": [
    "entity.name.type",
    "entity.name.class",
    "entity.name.namespace",
    "entity.other.inherited-class",
    "support.type",
    "support.class",
    "storage.type.primitive",
    "storage.type.built-in",
    "entity.other.attribute-name",
    "markup.underline.link",
  ],
  "syntax-variable": [
    "variable",
    "variable.parameter",
    "variable.other",
    "support.variable",
    "meta.object-literal.key",
    "support.type.property-name",
    "meta.mapping.key string",
    "entity.name.variable",
    "entity.name.tag.yaml",
  ],
  "syntax-punctuation": ["punctuation", "meta.brace", "punctuation.definition.tag", "punctuation.section"],
};

const THEME_NAME = "adhd-tokens";
const DEFAULT_COLOR = "var(--color-text)";

const theme: ThemeRegistration = {
  name: THEME_NAME,
  type: "light",
  fg: DEFAULT_COLOR,
  bg: "transparent",
  settings: Object.entries(SCOPES).map(([token, scope]) => ({ scope, settings: { foreground: `var(--${token})` } })),
};

/** Languages loaded eagerly; their aliases (`ts`, `sh`, `yml`, …) work too. */
const LANGS = [
  "typescript",
  "tsx",
  "javascript",
  "jsx",
  "json",
  "jsonc",
  "yaml",
  "toml",
  "ini",
  "shellscript",
  "powershell",
  "python",
  "go",
  "rust",
  "java",
  "kotlin",
  "scala",
  "swift",
  "c",
  "cpp",
  "csharp",
  "ruby",
  "php",
  "elixir",
  "lua",
  "sql",
  "graphql",
  "html",
  "css",
  "scss",
  "xml",
  "markdown",
  "dockerfile",
  "make",
  "nginx",
  "http",
  "proto",
  "terraform",
] as const;

/** Plain text: escaped, no colors. */
const PLAIN: Record<string, true> = { text: true, plain: true, plaintext: true, txt: true, console: true, output: true };

// The JavaScript engine rather than Shiki's default WebAssembly one: a host with a strict CSP (a VS Code webview) blocks
// WebAssembly, and every environment should color code the same way.
const highlighter = await createHighlighter({
  themes: [theme],
  langs: [...LANGS],
  engine: createJavaScriptRegexEngine({ forgiving: true }),
});
const loaded = new Set(highlighter.getLoadedLanguages());

export function isSupportedLang(lang: string): boolean {
  return PLAIN[lang] === true || loaded.has(lang);
}

/** The languages a Component's `lang` prop accepts (canonical names; aliases also work). */
export const SUPPORTED_LANGS: readonly string[] = ["text", ...LANGS];

/** Zod schema for a `lang` prop. */
export function langProp(fallback: string) {
  return z
    .string()
    .default(fallback)
    .refine(isSupportedLang, (lang) => ({
      message: `unknown language "${lang}"; use one of ${SUPPORTED_LANGS.join(", ")} (common aliases like ts, sh, yml work too)`,
    }));
}

/** Highlight `code`; returns one HTML fragment per line (no trailing newline handling beyond `split`). */
export function highlightLines(code: string, lang: string): SafeHtml[] {
  if (PLAIN[lang] === true) return code.split("\n").map((l) => raw(escapeHtml(l)));
  const { tokens } = highlighter.codeToTokens(code, { lang: lang as (typeof LANGS)[number], theme: THEME_NAME });
  return tokens.map((line) =>
    raw(
      line
        .map((t) => {
          const text = escapeHtml(t.content);
          return t.color && t.color !== DEFAULT_COLOR ? `<span style="color:${t.color}">${text}</span>` : text;
        })
        .join(""),
    ),
  );
}

/** Parse `"3,5-7"` into a set of 1-based line numbers. */
export function parseLineSet(spec: string): Set<number> {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const [a, b] = part.trim().split("-").map(Number) as [number, number | undefined];
    for (let n = a; n <= (b ?? a); n++) out.add(n);
  }
  return out;
}

export const lineSetProp = z
  .string()
  .regex(/^\s*\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*\s*$/, 'use line numbers and ranges like "3,5-7"')
  .transform((s) => parseLineSet(s.replace(/\s+/g, "")));

/** A boolean prop: bare attribute (`numbers`) or `numbers="true|false"`. */
export const flagProp = z
  .union([z.literal(true), z.enum(["true", "false"])])
  .transform((v) => v === true || v === "true")
  .optional();

/** Strip a raw body's leading/trailing blank lines and common indentation. */
export function dedentBlock(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && lines[0]!.trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === "") lines.pop();
  let min = Number.POSITIVE_INFINITY;
  for (const l of lines) if (l.trim() !== "") min = Math.min(min, /^[ \t]*/.exec(l)![0].length);
  if (!Number.isFinite(min) || min === 0) return lines.map((l) => l.trimEnd()).join("\n");
  return lines.map((l) => l.slice(Math.min(min, /^[ \t]*/.exec(l)![0].length)).trimEnd()).join("\n");
}
