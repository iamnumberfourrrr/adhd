/**
 * `adhd check --source`: references in a Doc to its project's source that no longer hold.
 * The project is the git work tree the Doc sits in. Everything here is a warning: a Doc can name
 * a file on purpose that is not in the repo, and only the author knows.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { locate } from "./check.ts";
import { type Entry, parseTree } from "./components/filetree/index.ts";
import { type Diagnostic, LineIndex } from "./diagnostics.ts";
import type { RenderedDoc } from "./doc/render.ts";
import { type ElementNode, inRanges, type Node, type Range } from "./doc/tags.ts";
import { runSync } from "./runtime.ts";

/** Extensions that make a code span a file name even without a `/`. */
const EXTENSIONS = new Set(
  "ts tsx mts cts js jsx mjs cjs json jsonc md mdx yaml yml toml css scss html svg py rb go rs java kt swift c h cc cpp hpp cs php sh bash zsh sql lock txt vue svelte astro graphql proto".split(" "),
);
/** `path`, `path:12` or `path:12-20`. */
const LINE_REF = /^(.+?):(\d+)(?:[-–](\d+))?$/;
/** `fn()`, `fn(args)`, `obj.fn()`, `Class.method`, `#private()`. */
const IDENTIFIER = /^(#?[A-Za-z_$][\w$]*(?:\.#?[A-Za-z_$][\w$]*)*)(\([^()]*\))?$/;
const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;

interface Project {
  root: string;
  /** Tracked and untracked (not ignored) files, relative to the root. */
  files: Set<string>;
  dirs: Set<string>;
  /** File name to every path with that name. */
  byName: Map<string, string[]>;
  /** Memoised `git grep` answers. */
  grep: Map<string, boolean>;
}

const projects = new Map<string, Project | null>();

function git(cwd: string, args: string[]): { ok: boolean; out: string } {
  const r = runSync(["git", ...args], { cwd, stdout: "pipe", stderr: "ignore" });
  return { ok: r.success, out: r.stdout.toString() };
}

function project(dir: string): Project | undefined {
  const top = git(dir, ["rev-parse", "--show-toplevel"]);
  if (!top.ok) return undefined;
  const root = top.out.trim();
  let p = projects.get(root);
  if (p === undefined) {
    const listed = git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
    if (!listed.ok) p = null;
    else {
      const files = new Set(listed.out.split("\0").filter(Boolean));
      const dirs = new Set<string>();
      const byName = new Map<string, string[]>();
      for (const f of files) {
        for (let i = f.indexOf("/"); i >= 0; i = f.indexOf("/", i + 1)) dirs.add(f.slice(0, i));
        const name = basename(f);
        byName.set(name, [...(byName.get(name) ?? []), f]);
      }
      p = { root, files, dirs, byName, grep: new Map() };
    }
    projects.set(root, p);
  }
  return p ?? undefined;
}

/** Whether `text` (or the whole word `text`) appears in the project outside Markdown files. */
function mentioned(p: Project, text: string, word: boolean): boolean {
  const key = `${word ? "w" : "f"}:${text}`;
  let hit = p.grep.get(key);
  if (hit === undefined) {
    hit = git(p.root, ["grep", "-q", "-F", "--untracked", ...(word ? ["-w"] : []), "-e", text, "--", ".", ":(exclude)*.md", ":(exclude)*.mdx"]).ok;
    p.grep.set(key, hit);
  }
  return hit;
}

/** A code span that reads as a path, cleaned up; undefined for URLs, commands, globs and the like. */
function asPath(p: Project, docDir: string, text: string, forced: boolean): string | undefined {
  let s = text.trim().replace(/^\.\//, "");
  if (s === "" || /\s/.test(s) || /^[~$@\-</\\]/.test(s) || /:\/\/|^www\.|^[a-z]+:/i.test(s) || /[*?{}<>[\]()…`'"|=,;!]|\.\.\./.test(s)) return undefined;
  s = s.replace(/\/+$/, "");
  if (s === "" || s === "." || s === "..") return undefined;
  if (forced) return s;
  const ext = /\.([A-Za-z0-9]+)$/.exec(basename(s))?.[1];
  if (ext && EXTENSIONS.has(ext.toLowerCase())) return s;
  if (!s.includes("/")) return undefined;
  // A slash alone (`text/html`, `and/or`) is a path only when its first part is in the project.
  const first = s.split("/")[0]!;
  return exists(p, docDir, first) ? s : undefined;
}

function exists(p: Project, docDir: string, path: string): boolean {
  if (!path.includes("/") && p.byName.has(path)) return true;
  const inRoot = relative(p.root, resolve(docDir, path));
  for (const rel of [path, inRoot]) if (p.files.has(rel) || p.dirs.has(rel)) return true;
  return existsSync(join(p.root, path)) || existsSync(resolve(docDir, path));
}

/** The real files a path may mean: exact from the root or the Doc's folder, else every file with that name. */
function filesFor(p: Project, docDir: string, path: string): string[] {
  for (const abs of [join(p.root, path), resolve(docDir, path)]) {
    if (existsSync(abs) && statSync(abs).isFile()) return [abs];
  }
  return path.includes("/") ? [] : (p.byName.get(path) ?? []).map((f) => join(p.root, f));
}

function lineCount(file: string): number {
  const text = readFileSync(file, "utf8");
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

class Checker {
  readonly out: Diagnostic[] = [];
  private readonly docDir: string;
  private readonly p: Project;
  constructor(p: Project, docPath: string) {
    this.p = p;
    this.docDir = dirname(resolve(docPath));
  }

  private warn(at: { line: number; col: number }, code: string, message: string): void {
    this.out.push({ severity: "warning", code, message, ...at });
  }

  /** A path, optionally with lines, that the Doc says is in the project. Returns whether it was one. */
  path(text: string, at: { line: number; col: number }, forced = false, lines?: { from: number; to: number }): boolean {
    const ref = LINE_REF.exec(text.trim());
    let range = lines;
    let raw = text;
    if (ref && !lines) {
      raw = ref[1]!;
      range = { from: Number(ref[2]), to: Number(ref[3] ?? ref[2]) };
    }
    const path = asPath(this.p, this.docDir, raw, forced || !!ref);
    if (!path) return false;
    if (!exists(this.p, this.docDir, path)) {
      if (!mentioned(this.p, path, false)) this.warn(at, "source-path", `${path} does not exist in the project`);
      return true;
    }
    if (range) {
      const files = filesFor(this.p, this.docDir, path);
      const longest = Math.max(0, ...files.map(lineCount));
      if (files.length > 0 && range.to > longest) {
        const shown = range.from === range.to ? `line ${range.from}` : `lines ${range.from}-${range.to}`;
        this.warn(at, "source-line", `${path} has ${longest} line(s); the Doc points at ${shown}`);
      }
    }
    return true;
  }

  /** `fn()` or `Class.method` that appears nowhere in the project's code. */
  identifier(text: string, at: { line: number; col: number }): void {
    const m = IDENTIFIER.exec(text.trim());
    if (!m) return;
    const parts = m[1]!.split(".");
    if (!m[2] && (parts.length < 2 || !/^[A-Z]/.test(parts[0]!))) return;
    if (parts[0]!.replace(/^#/, "") in globalThis) return; // fetch(), JSON.parse, Promise.all
    const name = parts.at(-1)!.replace(/^#/, "");
    if (name.length < 3 || mentioned(this.p, name, true)) return;
    this.warn(at, "source-symbol", `${m[1]} appears nowhere in the project's code`);
  }

  /** Inline code spans (not fenced blocks) in `src`, outside `skip`. */
  spans(src: string, ranges: Range[], skip: Range[], position: (offset: number) => { line: number; col: number }): void {
    for (const r of ranges) {
      if (inRanges(skip, r.start) || isFence(src, r)) continue;
      const tick = /^`+/.exec(src.slice(r.start, r.end))![0].length;
      const text = src.slice(r.start + tick, r.end - tick).replace(/\s+/g, " ").trim();
      const at = position(r.start);
      if (!this.path(text, at)) this.identifier(text, at);
    }
  }

  element(el: ElementNode, lines: LineIndex): void {
    const at = { line: el.line, col: el.col };
    if (el.name === "code" || el.name === "diff") {
      const title = el.attrs.title;
      if (typeof title === "string") {
        const start = el.name === "code" && typeof el.attrs.start === "string" ? Number(el.attrs.start) : undefined;
        const count = (el.raw ?? "").replace(/^\n/, "").replace(/\n$/, "").split("\n").length;
        this.path(title, at, false, start ? { from: start, to: start + count - 1 } : undefined);
      }
    } else if (el.name === "filetree" && el.raw !== undefined) {
      this.filetree(el, lines);
    }
  }

  /** Every entry of a tree that shows this project (at least one entry exists); a top folder named after the project may be dropped. */
  private filetree(el: ElementNode, lines: LineIndex): void {
    const entries: { path: string; offset: number }[] = [];
    const rawLines = el.raw!.split("\n");
    let offset = el.contentStart;
    const lineOffsets = rawLines.map((l) => {
      const o = offset;
      offset += l.length + 1;
      return o;
    });
    let li = 0;
    const walk = (nodes: Entry[], prefix: string) => {
      for (const n of nodes) {
        while (li < rawLines.length && !rawLines[li]!.includes(n.name)) li++;
        const at = lineOffsets[li] ?? el.contentStart;
        const ok = !/[*…<>{}]|\.\.\./.test(n.name) && n.name !== "";
        const path = `${prefix}${n.name}`;
        if (ok) entries.push({ path, offset: at + Math.max(0, (rawLines[li] ?? "").indexOf(n.name)) });
        li++;
        walk(n.children, `${path}/`);
      }
    };
    walk(parseTree(el.raw!), "");
    if (entries.length === 0) return;
    const found = (path: string) => exists(this.p, this.docDir, path);
    const tops = new Set(entries.map((e) => e.path.split("/")[0]!));
    const strip = tops.size === 1 && !found([...tops][0]!);
    const paths = entries.map((e) => ({ ...e, path: strip ? e.path.split("/").slice(1).join("/") : e.path })).filter((e) => e.path !== "");
    if (!paths.some((e) => found(e.path))) return;
    for (const e of paths) {
      if (!found(e.path) && !mentioned(this.p, e.path, false)) this.warn(lines.position(e.offset), "source-path", `${e.path} does not exist in the project`);
    }
  }
}

function isFence(src: string, r: Range): boolean {
  const nl = src.indexOf("\n", r.start);
  const first = src.slice(r.start, nl < 0 || nl > r.end ? r.end : nl);
  const open = FENCE_OPEN.exec(first);
  return !!open && !(open[1]![0] === "`" && open[2]!.includes("`"));
}

function walk(nodes: Node[], fn: (el: ElementNode) => void): void {
  for (const n of nodes) {
    if (n.type !== "element") continue;
    fn(n);
    walk(n.children, fn);
  }
}

/**
 * Warnings for references in `doc` to the project it lives in: missing file paths in inline code,
 * `x-code`/`x-diff` titles and `x-filetree` entries (`source-path`), line numbers past a file's end
 * (`source-line`), and `fn()`/`Class.method` names found nowhere in the code (`source-symbol`).
 * A Doc outside a git work tree gets none. `projectDir` names the project instead, for Docs kept outside it (the
 * scratch Collection).
 */
export function checkSourceRefs(doc: RenderedDoc, docPath: string, projectDir?: string): Diagnostic[] {
  const p = project(projectDir ?? dirname(resolve(docPath)));
  if (!p) return [];
  const c = new Checker(p, docPath);
  const lines = new LineIndex(doc.body);
  const raw = doc.tree.rawRanges;
  c.spans(doc.body, doc.tree.codeRanges, raw, (i) => lines.position(i));
  walk(doc.tree.nodes, (el) => c.element(el, lines));
  // Text inside raw-children Components that they render as Markdown (compare cells, filetree notes, …).
  for (const { source, tree, element } of doc.fragments) {
    const at = locate(doc.body, source, element);
    if (at >= 0 && !inRanges(raw, at)) continue; // plain Doc text: done above
    const position = at >= 0 ? (i: number) => lines.position(at + i) : () => ({ line: element.line, col: element.col });
    c.spans(source, tree.codeRanges, tree.rawRanges, position);
  }
  return c.out;
}
