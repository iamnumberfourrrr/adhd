import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseDocument, parse as parseYaml } from "yaml";
import { z } from "zod";
import { adhdHome, locateProject, projectName, resolveConfigPath, setConfigThemeDirs } from "./paths.ts";

export const PROJECT_CONFIG_FILE = ".adhd.yaml";
export const GLOBAL_CONFIG_FILE = "config.yaml";

export const ChromeInput = z
  .object({
    header: z.boolean().optional(),
    toc: z
      .union([
        z.boolean(),
        z.object({ enabled: z.boolean().optional(), minHeadings: z.number().int().min(0).optional() }).strict(),
      ])
      .optional(),
    toggles: z.boolean().optional(),
    /** `measure` keeps text at the Theme's reading width with wide content beside it; `wide` gives text the full width. */
    textWidth: z.enum(["measure", "wide"]).optional(),
    /** The Mode a Page opens in: `auto` follows the reader's system; a reader's own toggle choice still wins. */
    mode: z.enum(["auto", "light", "dark"]).optional(),
    /** A small "Made with adhd" footer on built pages (`adhd build`; never in `serve`). */
    credit: z.boolean().optional(),
    /** Themes a single-file build (`adhd build <doc.md>`) offers in a Theme menu; empty (the default) shows none. */
    themes: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type ChromeInput = z.infer<typeof ChromeInput>;

export const DiagramsSetting = z.enum(["sketch", "mermaid"]);

const CollectionInput = z
  .object({
    name: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i, "use letters, digits, '-' or '_'"),
    path: z.string().min(1),
  })
  .strict();

export const ConfigFile = z
  .object({
    theme: z.string().min(1).optional(),
    themeDirs: z.array(z.string().min(1)).optional(),
    chrome: ChromeInput.optional(),
    diagrams: DiagramsSetting.optional(),
    collections: z.array(CollectionInput).optional(),
    serve: z.object({ port: z.number().int().min(0).max(65535).optional() }).strict().optional(),
    build: z.object({ out: z.string().min(1).optional() }).strict().optional(),
    site: z
      .object({ editUrl: z.string().includes("{path}", { message: "must contain {path}" }).optional() })
      .strict()
      .optional(),
  })
  .strict();
export type ConfigFile = z.infer<typeof ConfigFile>;

export interface ChromeConfig {
  header: boolean;
  toc: { enabled: boolean; minHeadings: number };
  toggles: boolean;
  textWidth: "measure" | "wide";
  mode: "auto" | "light" | "dark";
  credit: boolean;
  themes: string[];
}

export interface Collection {
  name: string;
  /** Absolute path. */
  path: string;
}

export interface Config {
  theme: string;
  /** Absolute shared Theme folders, searched after `$ADHD_HOME/themes` and before the bundled Themes; the project's come first. */
  themeDirs: string[];
  chrome: ChromeConfig;
  diagrams: z.infer<typeof DiagramsSetting>;
  collections: Collection[];
  serve: { port: number };
  /** `build.out`: absolute output folder of `adhd build` (relative values resolve against the project root). */
  build: { out: string };
  /** `site.editUrl`: the "Edit this page" link of site Pages, `{path}` being the Doc's path from the project root. */
  site: { editUrl?: string };
  project: { root: string; name: string };
  /** Config files that were read, lowest precedence first. */
  files: string[];
}

export class ConfigError extends Error {
  readonly file: string;
  constructor(file: string, message: string) {
    super(`${file}: ${message}`);
    this.file = file;
    this.name = "ConfigError";
  }
}

export function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join(".") : "(root)"}: ${issue.message}`)
    .join("; ");
}

function readConfigFile(file: string): ConfigFile {
  let data: unknown;
  try {
    data = parseYaml(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ConfigError(file, `invalid YAML: ${(err as Error).message}`);
  }
  const parsed = ConfigFile.safeParse(data ?? {});
  if (!parsed.success) throw new ConfigError(file, formatZodIssues(parsed.error));
  return parsed.data;
}

export function applyChrome(base: ChromeConfig, input: ChromeInput | undefined): ChromeConfig {
  if (!input) return base;
  const toc =
    input.toc === undefined
      ? base.toc
      : typeof input.toc === "boolean"
        ? { ...base.toc, enabled: input.toc }
        : {
            enabled: input.toc.enabled ?? base.toc.enabled,
            minHeadings: input.toc.minHeadings ?? base.toc.minHeadings,
          };
  return {
    header: input.header ?? base.header,
    toc,
    toggles: input.toggles ?? base.toggles,
    textWidth: input.textWidth ?? base.textWidth,
    mode: input.mode ?? base.mode,
    credit: input.credit ?? base.credit,
    themes: input.themes ?? base.themes,
  };
}

function mergeLayer(config: Config, layer: ConfigFile, baseDir: string): Config {
  const collections = [...config.collections];
  for (const c of layer.collections ?? []) {
    const entry = { name: c.name, path: resolveConfigPath(c.path, baseDir) };
    const i = collections.findIndex((x) => x.name === c.name);
    if (i >= 0) collections[i] = entry;
    else collections.push(entry);
  }
  return {
    ...config,
    theme: layer.theme ?? config.theme,
    themeDirs: [...new Set([...(layer.themeDirs ?? []).map((d) => resolveConfigPath(d, baseDir)), ...config.themeDirs])],
    chrome: applyChrome(config.chrome, layer.chrome),
    diagrams: layer.diagrams ?? config.diagrams,
    collections,
    serve: { port: layer.serve?.port ?? config.serve.port },
    build: { out: layer.build?.out ? resolveConfigPath(layer.build.out, config.project.root) : config.build.out },
    site: { editUrl: layer.site?.editUrl ?? config.site.editUrl },
  };
}

export function defaultConfig(cwd: string): Config {
  const { root } = locateProject(cwd);
  const name = projectName(root);
  return {
    theme: "familiar",
    themeDirs: [],
    chrome: { header: true, toc: { enabled: true, minHeadings: 3 }, toggles: true, textWidth: "measure", mode: "auto", themes: [], credit: true },
    diagrams: "sketch",
    collections: [
      { name: "project", path: join(root, "docs") },
      { name: "scratch", path: join(adhdHome(), "scratch", name) },
    ],
    serve: { port: 4321 },
    build: { out: join(root, "dist", "adhd") },
    site: {},
    project: { root, name },
    files: [],
  };
}

/** The config file paths the cascade reads for `cwd` (existing or not), lowest precedence first. */
export function configFileCandidates(cwd: string): { global: string; project: string[] } {
  const { searchDirs } = locateProject(cwd);
  return {
    global: join(adhdHome(), GLOBAL_CONFIG_FILE),
    project: searchDirs.map((d) => join(d, PROJECT_CONFIG_FILE)),
  };
}

/** Cascade: project `.adhd.yaml` (nearest, up to the git root) > `$ADHD_HOME/config.yaml` > defaults. */
export function loadConfig(cwd: string = process.cwd()): Config {
  let config = defaultConfig(cwd);
  const candidates = configFileCandidates(cwd);
  if (existsSync(candidates.global)) {
    config = mergeLayer(config, readConfigFile(candidates.global), adhdHome());
    config.files.push(candidates.global);
  }
  const project = candidates.project.find((f) => existsSync(f));
  if (project) {
    config = mergeLayer(config, readConfigFile(project), dirname(project));
    config.files.push(project);
  }
  setConfigThemeDirs(config.themeDirs);
  return config;
}

/** The Doc-frontmatter layer of the cascade (it applies to `theme`, `chrome` and `diagrams`). */
export function applyDocOverrides(
  config: Config,
  doc: { theme?: string; chrome?: ChromeInput; diagrams?: Config["diagrams"] },
): Config {
  return {
    ...config,
    theme: doc.theme ?? config.theme,
    chrome: applyChrome(config.chrome, doc.chrome),
    diagrams: doc.diagrams ?? config.diagrams,
  };
}

export type ConfigScope = "global" | "project";

/** The file a scope writes to: `$ADHD_HOME/config.yaml`, or the nearest existing project `.adhd.yaml` (else one at the project root). */
export function configFileForScope(cwd: string, scope: ConfigScope): string {
  const candidates = configFileCandidates(cwd);
  if (scope === "global") return candidates.global;
  return candidates.project.find((f) => existsSync(f)) ?? join(locateProject(cwd).root, PROJECT_CONFIG_FILE);
}

/**
 * Set top-level `key: value` in a config file, keeping every other key and comment.
 * Creates the file (and its directory) when missing; returns the path written.
 */
export function writeConfigValue(file: string, key: keyof ConfigFile, value: unknown): string {
  const doc = parseDocument(existsSync(file) ? readFileSync(file, "utf8") : "");
  if (doc.errors.length > 0) throw new ConfigError(file, `invalid YAML: ${doc.errors[0]!.message}`);
  doc.set(key, value);
  const parsed = ConfigFile.safeParse(doc.toJS() ?? {});
  if (!parsed.success) throw new ConfigError(file, formatZodIssues(parsed.error));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, doc.toString());
  return file;
}
