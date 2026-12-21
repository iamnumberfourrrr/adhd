/**
 * `adhd build --versions`: one site per version of a Collection, at `<out>/<collection>/<version>/`. The working tree
 * is `latest`; every git tag is read with `git archive` into a temp folder and built from there. A tag whose Docs fail
 * `check` (or that lacks the Collection folder) is skipped with a warning; `latest` failing stops the build as usual.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type DocEntry, listCollectionDocs } from "../collections.ts";
import type { Registry } from "../component.ts";
import type { Collection, Config } from "../config.ts";
import type { Diagnostic } from "../diagnostics.ts";
import { type DocPage, type PageOptions, themeWithFallback } from "../pages.ts";
import { assertReplaceable, BuildError, type BuildResult, errorsOf, loadPages, MARKER, writeSite } from "./index.ts";
import { runSync } from "../runtime.ts";

/** The version name of the working tree. */
export const LATEST = "latest";

function git(args: string[], cwd: string): { ok: boolean; out: string; err: string } {
  const r = runSync(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { ok: r.success, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
}

interface Version {
  name: string;
  collection: Collection;
  entries: DocEntry[];
  pages: DocPage[];
}

/** Build `latest` and every tag of the Collection; `warn` gets one line per skipped tag. */
export async function buildVersions(
  collection: Collection,
  outBase: string,
  config: Config,
  registry: Registry,
  warn: (line: string) => void,
): Promise<BuildResult> {
  const options: PageOptions = { config, registry };
  const top = git(["rev-parse", "--show-toplevel"], collection.path);
  if (!top.ok) throw new BuildError(`--versions needs the Collection ${collection.name} (${collection.path}) in a git repository`);
  // `docs/` for a Collection at `<repo>/docs`, empty at the repository root.
  const prefix = git(["rev-parse", "--show-prefix"], collection.path).out.replace(/\/$/, "");

  const entries = listCollectionDocs(collection);
  const latest = await loadPages(entries, options);
  const themeProblems: Diagnostic[] = [];
  themeWithFallback([config.theme], themeProblems);
  const problems = [...latest.problems, ...errorsOf("config", themeProblems)];
  if (problems.length > 0) return { ok: false, problems };
  const dir = join(outBase, collection.name);
  assertReplaceable(dir);

  const versions: Version[] = [{ name: LATEST, collection, entries, pages: latest.pages }];
  const tmp = mkdtempSync(join(tmpdir(), "adhd-versions-"));
  try {
    for (const tag of git(["tag", "--list", "--sort=-version:refname"], collection.path).out.split("\n").filter(Boolean)) {
      // A folder name: tags like `release/1.0` become `release-1.0`.
      const name = tag.replaceAll("/", "-");
      if (name === LATEST || name.startsWith(".") || versions.some((v) => v.name === name)) {
        warn(`skipped tag ${tag}: its folder name "${name}" is taken or hidden`);
        continue;
      }
      const tree = join(tmp, name);
      const tar = join(tmp, `${name}.tar`);
      const archived = git(["archive", "--format=tar", "-o", tar, prefix ? `${tag}:${prefix}` : `${tag}^{tree}`], top.out);
      if (!archived.ok) {
        warn(`skipped tag ${tag}: no ${prefix || "files"} in it`);
        continue;
      }
      mkdirSync(tree);
      const untar = runSync(["tar", "-xf", tar, "-C", tree], { stdout: "ignore", stderr: "pipe" });
      if (!untar.success) throw new BuildError(`could not unpack tag ${tag}: ${untar.stderr.toString().trim()}`);
      const tagged = { name: collection.name, path: tree };
      const tagEntries = listCollectionDocs(tagged);
      if (tagEntries.length === 0) {
        warn(`skipped tag ${tag}: no Docs in ${prefix || "it"}`);
        continue;
      }
      const loaded = await loadPages(tagEntries, options);
      const errors = loaded.problems.reduce((n, p) => n + p.diagnostics.length, 0);
      if (errors > 0) {
        warn(`skipped tag ${tag}: ${errors} check error(s) in ${loaded.problems.length} Doc(s)`);
        continue;
      }
      versions.push({ name, collection: tagged, entries: tagEntries, pages: loaded.pages });
    }

    rmSync(dir, { recursive: true, force: true });
    const names = versions.map((v) => v.name);
    const written: string[] = [];
    for (const v of versions) {
      written.push(...(await writeSite(v.collection, v.entries, v.pages, join(dir, v.name), options, { names, current: v.name })));
    }
    const index = join(dir, "index.html");
    writeFileSync(
      index,
      `<!doctype html>\n<meta charset="utf-8">\n<meta http-equiv="refresh" content="0; url=${LATEST}/index.html">\n<title>${collection.name}</title>\n<a href="${LATEST}/index.html">${LATEST}</a>\n`,
    );
    written.push(index);
    writeFileSync(join(dir, MARKER), "Written by adhd build; rebuilding replaces this folder.\n");
    return { ok: true, written };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
