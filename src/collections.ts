import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import type { Collection } from "./config.ts";
import { runSync } from "./runtime.ts";

export interface DocEntry {
  collection: string;
  /** Absolute path. */
  path: string;
  /** Path relative to the Collection root, `/`-separated. */
  rel: string;
  /** URL path served by `adhd serve`. */
  url: string;
}

export function docUrl(collection: string, rel: string): string {
  return `/${encodeURIComponent(collection)}/${rel.split("/").map(encodeURIComponent).join("/")}`;
}

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const full = join(dir, name);
    const st = statSync(full, { throwIfNoEntry: false });
    if (!st) continue;
    if (st.isDirectory()) walk(full, out);
    else if (st.isFile() && name.toLowerCase().endsWith(".md")) out.push(full);
  }
}

/** Every `*.md` under `dir` (skipping dot-folders and node_modules), sorted. */
export function markdownFiles(dir: string): string[] {
  const files: string[] = [];
  walk(dir, files);
  return files.sort();
}

/** Every Doc (`*.md`, skipping dot-folders and node_modules) in the Collection, sorted by path. */
export function listCollectionDocs(collection: Collection): DocEntry[] {
  if (!existsSync(collection.path) || !statSync(collection.path).isDirectory()) return [];
  return markdownFiles(collection.path).map((path) => {
    const rel = relative(collection.path, path).split(sep).join("/");
    return { collection: collection.name, path, rel, url: docUrl(collection.name, rel) };
  });
}

/** Last commit date of the file, or its mtime when it has no git history. */
export function updatedAt(path: string): Date {
  const result = runSync(["git", "log", "-1", "--format=%cI", "--", basename(path)], {
    cwd: dirname(path),
    stdout: "pipe",
    stderr: "ignore",
  });
  const out = result.success ? result.stdout.toString().trim() : "";
  return out ? new Date(out) : statSync(path).mtime;
}
