import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

/** Root of the adhd package (holds `themes/`, `recipes/`, `skill/`). */
export const PACKAGE_ROOT = resolve(import.meta.dirname, "..");
export const THEMES_DIR = join(PACKAGE_ROOT, "themes");
export const RECIPES_DIR = join(PACKAGE_ROOT, "recipes");
export const SKILL_DIR = join(PACKAGE_ROOT, "skill");
export const COMPONENTS_DIR = join(PACKAGE_ROOT, "src", "components");
export const COMMANDS_DIR = join(PACKAGE_ROOT, "src", "cli", "commands");

/** `$ADHD_HOME`, default `~/.adhd`. Read on every call so tests can switch it. */
export function adhdHome(): string {
  const env = process.env.ADHD_HOME;
  return env && env.length > 0 ? resolve(expandHome(env)) : join(homedir(), ".adhd");
}

let configThemeDirs: readonly string[] = [];

/** The config's `themeDirs` (shared Theme folders); `loadConfig` sets them for the process. */
export function setConfigThemeDirs(dirs: readonly string[]): void {
  configThemeDirs = dirs;
}

/** Theme folders, searched in order: the user's `$ADHD_HOME/themes`, the config's `themeDirs`, then the bundled `themes/`. */
export function themeDirs(): string[] {
  return [join(adhdHome(), "themes"), ...configThemeDirs, THEMES_DIR];
}

export function expandHome(p: string): string {
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  return p;
}

/** Resolve a configured path: `~` expands, relative paths resolve against `base`. */
export function resolveConfigPath(p: string, base: string): string {
  return resolve(base, expandHome(p));
}

export interface ProjectLocation {
  /** The git root, or `cwd` when not inside a git repository. */
  root: string;
  /** Directories searched for `.adhd.yaml`, nearest first. */
  searchDirs: string[];
}

/** Walk up from `cwd` to the git root. Without a git root only `cwd` itself counts. */
export function locateProject(cwd: string): ProjectLocation {
  const start = resolve(cwd);
  const dirs: string[] = [];
  let dir = start;
  for (;;) {
    dirs.push(dir);
    if (existsSync(join(dir, ".git"))) return { root: dir, searchDirs: dirs };
    const parent = dirname(dir);
    if (parent === dir) return { root: start, searchDirs: [start] };
    dir = parent;
  }
}

export function projectName(root: string): string {
  return basename(root) || "root";
}
