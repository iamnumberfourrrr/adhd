import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { checkFile } from "./check.ts";
import { type DocEntry, listCollectionDocs, updatedAt } from "./collections.ts";
import type { Registry } from "./component.ts";
import type { Collection, Config } from "./config.ts";
import type { Diagnostic } from "./diagnostics.ts";

/** A refused or impossible lifecycle operation; the CLI prints it and exits 1. */
export class LifecycleError extends Error {
  override name = "LifecycleError";
}

const AGE = /^(\d+(?:\.\d+)?)\s*(m|h|d|w)$/i;
const UNIT_MS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

/** `30d`, `12h`, `2w`, `90m` → milliseconds. Throws `LifecycleError` on anything else. */
export function parseAge(input: string): number {
  const m = AGE.exec(input.trim());
  const ms = m ? Number(m[1]) * UNIT_MS[m[2]!.toLowerCase()]! : 0;
  if (!(ms > 0)) throw new LifecycleError(`invalid age "${input}"; use a number followed by m, h, d or w (e.g. 30d, 12h, 2w)`);
  return ms;
}

export function findCollection(config: Config, name: string): Collection {
  const found = config.collections.find((c) => c.name === name);
  if (!found) {
    throw new LifecycleError(`unknown Collection "${name}"; configured: ${config.collections.map((c) => c.name).join(", ")}`);
  }
  return found;
}

/** Resolves symlinks (macOS `/var` → `/private/var`) for the longest existing prefix of `p`. */
function canonical(p: string): string {
  const abs = resolve(p);
  if (existsSync(abs)) return realpathSync(abs);
  const parent = dirname(abs);
  return parent === abs ? abs : join(canonical(parent), basename(abs));
}

function isInside(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !rel.startsWith(sep) && !/^[a-z]:/i.test(rel);
}

/** The Collection holding `path` (innermost when nested) and the path relative to its root. */
export function collectionOf(config: Config, path: string): { collection: Collection; rel: string } | undefined {
  const file = canonical(path);
  let best: { collection: Collection; rel: string } | undefined;
  for (const collection of config.collections) {
    const root = canonical(collection.path);
    if (!isInside(file, root)) continue;
    const rel = relative(root, file);
    if (!best || rel.length < best.rel.length) best = { collection, rel };
  }
  return best;
}

/**
 * A Doc argument: an existing file path (relative to `cwd`), else a Doc name inside the scratch Collection:
 * `notes/plan`, `notes/plan.md`, or a bare file name when exactly one scratch Doc has it.
 */
export function resolveDoc(arg: string, config: Config, cwd: string): string {
  const direct = resolve(cwd, arg);
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  const scratch = config.collections.find((c) => c.name === "scratch");
  if (scratch) {
    for (const candidate of [arg, `${arg}.md`]) {
      const p = resolve(scratch.path, candidate);
      if (isInside(p, resolve(scratch.path)) && existsSync(p) && statSync(p).isFile()) return p;
    }
    const want = arg.toLowerCase().endsWith(".md") ? arg : `${arg}.md`;
    const matches = listCollectionDocs(scratch).filter((d) => basename(d.path) === want);
    if (matches.length === 1) return matches[0]!.path;
    if (matches.length > 1) {
      throw new LifecycleError(`"${arg}" matches several scratch Docs: ${matches.map((d) => d.rel).join(", ")}; pass the path`);
    }
  }
  throw new LifecycleError(`no Doc "${arg}": not a file, and not found in the scratch Collection${scratch ? ` (${scratch.path})` : ""}`);
}

const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}\1[ \t]*$|(?![\s\S]))/gm;
const INLINE_CODE = /(`+)[^`\n][\s\S]*?\1/g;
const MD_LINK = /\]\(\s*(?:<([^>\n]*)>|([^)\s]+))/g;
const MD_REF_DEF = /^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]*)>|(\S+))/gm;
const HTML_REF = /\s(?:src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

/** Every link/image target in Markdown and raw HTML, ignoring code. */
function linkTargets(source: string): string[] {
  const text = source.replace(FENCE, "").replace(INLINE_CODE, "");
  const out: string[] = [];
  for (const re of [MD_LINK, MD_REF_DEF, HTML_REF]) {
    for (const m of text.matchAll(re)) out.push(m[1] ?? m[2]!);
  }
  return out;
}

/** Same-folder (or sub-folder) non-Doc files that `docPath` links to, as absolute paths. */
export function localAssets(docPath: string): string[] {
  const dir = dirname(resolve(docPath));
  const found = new Set<string>();
  for (const href of linkTargets(readFileSync(docPath, "utf8"))) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#") || href.startsWith("/")) continue;
    let path = href.replace(/[?#].*$/, "");
    if (path === "" || path.toLowerCase().endsWith(".md")) continue;
    try {
      path = decodeURIComponent(path);
    } catch {}
    const abs = resolve(dir, path);
    if (isInside(abs, dir) && existsSync(abs) && statSync(abs).isFile()) found.add(abs);
  }
  return [...found].sort();
}

export interface AssetMove {
  from: string;
  to: string;
  /** `copy` when another Doc in the source Collection still links to the asset. */
  mode: "move" | "copy";
}

export interface PromotePlan {
  from: string;
  to: string;
  target: Collection;
  assets: AssetMove[];
}

/** Works out where a Doc and its assets go; refuses to overwrite anything. Touches nothing. */
export function planPromote(docPath: string, target: Collection, config: Config): PromotePlan {
  const from = resolve(docPath);
  const source = collectionOf(config, from);
  if (source?.collection.name === target.name) {
    throw new LifecycleError(`${from} is already in the ${target.name} Collection`);
  }
  const to = join(target.path, source ? source.rel : basename(from));
  if (existsSync(to)) throw new LifecycleError(`refusing to overwrite ${to}; move or rename it first`);

  const fromDir = dirname(from);
  const others = source
    ? listCollectionDocs(source.collection).filter((d) => canonical(d.path) !== canonical(from))
    : [];
  const shared = new Set(others.flatMap((d) => localAssets(d.path)).map(canonical));
  const assets = localAssets(from).map((asset): AssetMove => {
    const dest = join(dirname(to), relative(fromDir, asset));
    if (existsSync(dest)) throw new LifecycleError(`refusing to overwrite asset ${dest}; move or rename it first`);
    return { from: asset, to: dest, mode: source && !shared.has(canonical(asset)) ? "move" : "copy" };
  });
  return { from, to, target, assets };
}

function moveFile(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  try {
    renameSync(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    copyFileSync(from, to);
    rmSync(from);
  }
}

/** Removes `dir` and its now-empty parents, stopping at (and keeping) `root`. */
function removeEmptyDirs(dir: string, root: string): void {
  const stop = canonical(root);
  let current = canonical(dir);
  while (isInside(current, stop) && readdirSync(current).length === 0) {
    rmdirSync(current);
    current = dirname(current);
  }
}

export function applyPromote(plan: PromotePlan, config: Config): void {
  const sourceRoot = collectionOf(config, plan.from)?.collection.path;
  for (const asset of plan.assets) {
    if (asset.mode === "move") moveFile(asset.from, asset.to);
    else {
      mkdirSync(dirname(asset.to), { recursive: true });
      copyFileSync(asset.from, asset.to);
    }
  }
  moveFile(plan.from, plan.to);
  if (sourceRoot) {
    for (const dir of new Set([plan.from, ...plan.assets.map((a) => a.from)].map(dirname))) {
      if (existsSync(dir)) removeEmptyDirs(dir, sourceRoot);
    }
  }
}

/** The Doc's broken relative `.md` links, as `check` reports them. */
export function brokenDocLinks(path: string, registry: Registry): Diagnostic[] {
  return checkFile(path, registry).diagnostics.filter((d) => d.code === "broken-link");
}

export interface StaleDoc {
  entry: DocEntry;
  updated: Date;
}

/** Docs in the Collection whose updated date (last commit, else mtime) is more than `olderThanMs` before `now`. */
export function staleDocs(collection: Collection, olderThanMs: number, now: Date = new Date()): StaleDoc[] {
  const cutoff = now.getTime() - olderThanMs;
  return listCollectionDocs(collection)
    .map((entry) => ({ entry, updated: updatedAt(entry.path) }))
    .filter((d) => d.updated.getTime() < cutoff);
}

/** Deletes the Docs, then any folders they leave empty inside the Collection. */
export function deleteDocs(docs: StaleDoc[], collection: Collection): void {
  for (const d of docs) rmSync(d.entry.path);
  for (const dir of new Set(docs.map((d) => dirname(d.entry.path)))) {
    if (existsSync(dir)) removeEmptyDirs(dir, collection.path);
  }
}
