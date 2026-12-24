import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { formatZodIssues } from "../config.ts";
import { themeDirs } from "../paths.ts";
import { MODED_TOKENS, type ModedToken, SHARED_TOKENS, type SharedToken } from "./tokens.ts";

const Value = z.union([z.string(), z.number()]).transform(String);
const ValueMap = z.record(Value);

export const ThemeFile = z
  .object({
    name: z.string().min(1),
    extends: z.string().min(1).optional(),
    primitives: ValueMap.optional(),
    shared: ValueMap.optional(),
    modes: z.object({ light: ValueMap.optional(), dark: ValueMap.optional() }).strict().optional(),
  })
  .strict();
export type ThemeFile = z.infer<typeof ThemeFile>;

export type Mode = "light" | "dark";
export const MODES: readonly Mode[] = ["light", "dark"];

export interface ResolvedTheme {
  name: string;
  /** Theme names from this one up to the root, e.g. `["familiar", "base"]`. */
  chain: string[];
  shared: Record<SharedToken, string>;
  modes: Record<Mode, Record<ModedToken, string>>;
}

export class ThemeError extends Error {
  readonly theme: string;
  readonly problems: string[];
  constructor(theme: string, problems: string[]) {
    super(`Theme "${theme}" is invalid:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.theme = theme;
    this.problems = problems;
    this.name = "ThemeError";
  }
}

const SHARED_SET = new Set<string>(SHARED_TOKENS);
const MODED_SET = new Set<string>(MODED_TOKENS);
/** Looks like a primitive name (`gray-900`, `paper-50`) rather than a CSS value. */
const PRIMITIVE_LIKE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d+$/;

/** Every Theme name across `dirs`; a user Theme with a bundled Theme's name shadows it. */
export function listThemes(dirs: readonly string[] = themeDirs()): string[] {
  const names = new Set<string>();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) if (f.endsWith(".yaml")) names.add(basename(f, ".yaml"));
  }
  return [...names].sort();
}

/** The file that defines Theme `name`: the first `dirs` entry that has it, else `undefined`. */
export function themeFilePath(name: string, dirs: readonly string[] = themeDirs()): string | undefined {
  return dirs.map((dir) => join(dir, `${name}.yaml`)).find((file) => existsSync(file));
}

interface LoadedThemeFile {
  data: ThemeFile;
  /** Absolute path of the YAML file. */
  file: string;
}

/** Reads and schema-checks one Theme file; `from` names the file whose `extends` asked for it. */
function readThemeFile(theme: string, name: string, dirs: readonly string[], from?: string): LoadedThemeFile {
  const file = themeFilePath(name, dirs);
  if (file === undefined) {
    const available = listThemes(dirs).join(", ") || "(none)";
    throw new ThemeError(theme, [
      from
        ? `${from}: extends: no Theme "${name}"; available: ${available}`
        : `no ${name}.yaml in ${dirs.join(" or ")}; available: ${available}`,
    ]);
  }
  let data: unknown;
  try {
    data = parseYaml(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ThemeError(theme, [`${file}: invalid YAML: ${(err as Error).message}`]);
  }
  const parsed = ThemeFile.safeParse(data);
  if (!parsed.success) throw new ThemeError(theme, [`${file}: ${formatZodIssues(parsed.error)}`]);
  if (parsed.data.name !== name) {
    throw new ThemeError(theme, [`${file}: name: "${parsed.data.name}" must equal the file name`]);
  }
  return { data: parsed.data, file };
}

/**
 * Resolve a Theme through its `extends` chain. Every problem names the file and key it comes from:
 * unknown Token keys, references to primitives no file in the chain defines, and semantic Tokens
 * no file in the chain sets (reported against the Theme's own file).
 */
export function loadTheme(name: string, dirs: readonly string[] = themeDirs()): ResolvedTheme {
  const files: LoadedThemeFile[] = [];
  const chain: string[] = [];
  let next: string | undefined = name;
  while (next !== undefined) {
    const from = files.at(-1)?.file;
    if (chain.includes(next)) throw new ThemeError(name, [`${from}: extends: cycle ${[...chain, next].join(" -> ")}`]);
    const loaded = readThemeFile(name, next, dirs, from);
    chain.push(next);
    files.push(loaded);
    next = loaded.data.extends;
  }

  /** Value plus the file that set it, so problems point at the right file. */
  type Entry = { value: string; file: string };
  const primitives: Record<string, string> = {};
  const shared: Record<string, Entry> = {};
  const modes: Record<Mode, Record<string, Entry>> = { light: {}, dark: {} };
  const problems: string[] = [];
  for (const { data, file } of files.toReversed()) {
    Object.assign(primitives, data.primitives);
    for (const [key, value] of Object.entries(data.shared ?? {})) {
      if (!SHARED_SET.has(key)) problems.push(`${file}: shared.${key}: not a shared Token`);
      shared[key] = { value, file };
    }
    for (const mode of MODES) {
      for (const [key, value] of Object.entries(data.modes?.[mode] ?? {})) {
        if (!MODED_SET.has(key)) problems.push(`${file}: modes.${mode}.${key}: not a moded Token`);
        modes[mode][key] = { value, file };
      }
    }
  }

  const own = files[0]!.file;
  const resolve = (key: string, entry: Entry | undefined): string | undefined => {
    if (entry === undefined) {
      problems.push(`${own}: ${key}: missing Token (no Theme in ${chain.join(" < ")} sets it)`);
      return undefined;
    }
    const primitive = primitives[entry.value];
    if (primitive !== undefined) return primitive;
    if (PRIMITIVE_LIKE.test(entry.value)) problems.push(`${entry.file}: ${key}: unknown primitive "${entry.value}"`);
    if (/[;{}]/.test(entry.value)) problems.push(`${entry.file}: ${key}: value must not contain ";", "{" or "}"`);
    return entry.value;
  };
  const outShared = {} as Record<SharedToken, string>;
  for (const token of SHARED_TOKENS) {
    const value = resolve(`shared.${token}`, shared[token]);
    if (value !== undefined) outShared[token] = value;
  }
  const outModes = { light: {}, dark: {} } as Record<Mode, Record<ModedToken, string>>;
  for (const mode of MODES) {
    for (const token of MODED_TOKENS) {
      const value = resolve(`modes.${mode}.${token}`, modes[mode][token]);
      if (value !== undefined) outModes[mode][token] = value;
    }
  }
  if (problems.length > 0) throw new ThemeError(name, problems);
  return { name, chain, shared: outShared, modes: outModes };
}

/** `--token: value;` lines. */
export function declarations(values: Record<string, string>, indent: string): string {
  return Object.entries(values)
    .map(([k, v]) => `${indent}--${k}: ${v};`)
    .join("\n");
}

/** CSS custom properties for both Modes: light by default, dark via the system setting unless `[data-mode=light]`, or forced by `[data-mode=dark]`. */
export function compileThemeCss(theme: ResolvedTheme): string {
  return `/* Theme: ${theme.chain.join(" < ")} */
:root {
${declarations(theme.shared, "  ")}
${declarations(theme.modes.light, "  ")}
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-mode="light"]) {
${declarations(theme.modes.dark, "    ")}
    color-scheme: dark;
  }
}
:root[data-mode="dark"] {
${declarations(theme.modes.dark, "  ")}
  color-scheme: dark;
}
`;
}
