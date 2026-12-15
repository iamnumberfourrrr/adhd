import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { formatZodIssues } from "../config.ts";
import { THEMES_DIR } from "../paths.ts";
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
  constructor(
    readonly theme: string,
    readonly problems: string[],
  ) {
    super(`Theme "${theme}" is invalid:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ThemeError";
  }
}

const SHARED_SET = new Set<string>(SHARED_TOKENS);
const MODED_SET = new Set<string>(MODED_TOKENS);
/** Looks like a primitive name (`gray-900`, `paper-50`) rather than a CSS value. */
const PRIMITIVE_LIKE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d+$/;

export function listThemes(dir: string = THEMES_DIR): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => basename(f, ".yaml"))
    .sort();
}

function readThemeFile(name: string, dir: string): ThemeFile {
  const file = join(dir, `${name}.yaml`);
  if (!existsSync(file)) {
    throw new ThemeError(name, [`no file ${file}; available: ${listThemes(dir).join(", ") || "(none)"}`]);
  }
  let data: unknown;
  try {
    data = parseYaml(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ThemeError(name, [`invalid YAML: ${(err as Error).message}`]);
  }
  const parsed = ThemeFile.safeParse(data);
  if (!parsed.success) throw new ThemeError(name, [formatZodIssues(parsed.error)]);
  if (parsed.data.name !== name) throw new ThemeError(name, [`name "${parsed.data.name}" must equal the file name`]);
  return parsed.data;
}

export function loadTheme(name: string, dir: string = THEMES_DIR): ResolvedTheme {
  const files: ThemeFile[] = [];
  const chain: string[] = [];
  let next: string | undefined = name;
  while (next !== undefined) {
    if (chain.includes(next)) throw new ThemeError(name, [`extends cycle: ${[...chain, next].join(" -> ")}`]);
    const file = readThemeFile(next, dir);
    chain.push(next);
    files.push(file);
    next = file.extends;
  }

  const primitives: Record<string, string> = {};
  const shared: Record<string, string> = {};
  const modes: Record<Mode, Record<string, string>> = { light: {}, dark: {} };
  const problems: string[] = [];
  for (const file of files.toReversed()) {
    Object.assign(primitives, file.primitives);
    for (const [key, value] of Object.entries(file.shared ?? {})) {
      if (!SHARED_SET.has(key)) problems.push(`${file.name}: "${key}" is not a shared Token`);
      shared[key] = value;
    }
    for (const mode of MODES) {
      for (const [key, value] of Object.entries(file.modes?.[mode] ?? {})) {
        if (!MODED_SET.has(key)) problems.push(`${file.name}: modes.${mode}."${key}" is not a moded Token`);
        modes[mode][key] = value;
      }
    }
  }

  const resolve = (where: string, value: string): string => {
    const primitive = primitives[value];
    if (primitive !== undefined) return primitive;
    if (PRIMITIVE_LIKE.test(value)) problems.push(`${where}: unknown primitive "${value}"`);
    if (/[;{}]/.test(value)) problems.push(`${where}: value must not contain ";", "{" or "}"`);
    return value;
  };
  const outShared = {} as Record<SharedToken, string>;
  for (const token of SHARED_TOKENS) {
    const value = shared[token];
    if (value === undefined) problems.push(`missing shared Token "${token}"`);
    else outShared[token] = resolve(`shared."${token}"`, value);
  }
  const outModes = { light: {}, dark: {} } as Record<Mode, Record<ModedToken, string>>;
  for (const mode of MODES) {
    for (const token of MODED_TOKENS) {
      const value = modes[mode][token];
      if (value === undefined) problems.push(`missing Token "${token}" in modes.${mode}`);
      else outModes[mode][token] = resolve(`modes.${mode}."${token}"`, value);
    }
  }
  if (problems.length > 0) throw new ThemeError(name, problems);
  return { name, chain, shared: outShared, modes: outModes };
}

function declarations(values: Record<string, string>, indent: string): string {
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
