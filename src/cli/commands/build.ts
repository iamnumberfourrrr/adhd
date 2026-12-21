import { existsSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { BuildError, type BuildResult, buildCollections, buildDoc } from "../../build/index.ts";
import { buildMarkdownCollections, buildMarkdownDoc } from "../../build/markdown.ts";
import { buildVersions, LATEST } from "../../build/versions.ts";
import { loadComponents } from "../../component.ts";
import { type Collection, loadConfig } from "../../config.ts";
import { formatDiagnostic } from "../../diagnostics.ts";
import { defineCommand, UsageError } from "../command.ts";

const shown = (path: string) => {
  const rel = relative(process.cwd(), path);
  return rel === "" || rel.startsWith("..") ? path : rel;
};

export function report(result: BuildResult, what: string): number {
  if (!result.ok) {
    let errors = 0;
    for (const p of result.problems) {
      for (const d of p.diagnostics) console.log(formatDiagnostic(p.file === "config" ? "config" : shown(p.file), d));
      errors += p.diagnostics.length;
    }
    console.error(`adhd build: ${errors} error(s) in ${result.problems.length} file(s); nothing written. Fix them (see \`adhd check\`) and build again.`);
    return 1;
  }
  console.error(`adhd build: ${what}`);
  return 0;
}

export default defineCommand({
  summary: "Build a Doc into one self-contained .html, or Collections into static sites; fails on check errors.",
  usage:
    "adhd build [<doc.md> | <collection>] [--out <path>] [--versions | --markdown]   (a Doc: --out is the .html file; a Collection, or every Collection but scratch when omitted: the site goes to <out>/<collection>/, default build.out = ./dist/adhd; --versions builds the working tree and every git tag into <out>/<collection>/<version>/; --markdown writes plain GitHub-flavored Markdown instead of HTML, a Doc to <out>.md and Collections to <out>/<collection>/, default <build.out>/markdown)",
  async run(args) {
    const { values, positionals } = parseArgs({ args, options: { out: { type: "string" }, versions: { type: "boolean" }, markdown: { type: "boolean" } }, allowPositionals: true, strict: true });
    if (positionals.length > 1) throw new UsageError("give one Doc or Collection");
    if (values.markdown && values.versions) throw new UsageError("--markdown and --versions don't go together");
    const config = loadConfig(process.cwd());
    const out = values.out === undefined ? undefined : resolve(values.out);
    const target = positionals[0];
    const registry = await loadComponents();
    /** Build Collections as sites, or with `--versions` one versioned site per Collection, stopping at the first that fails. */
    const sites = async (collections: Collection[], base: string): Promise<number> => {
      if (values.markdown) {
        const dir = values.out === undefined ? join(base, "markdown") : base;
        return report(await buildMarkdownCollections(collections, dir, config, registry), collections.map((c) => shown(join(dir, c.name))).join(", "));
      }
      if (!values.versions) {
        return report(await buildCollections(collections, base, config, registry), collections.map((c) => shown(join(base, c.name, "index.html"))).join(", "));
      }
      for (const c of collections) {
        const result = await buildVersions(c, base, config, registry, (line) => console.error(`adhd build: ${line}`));
        const code = report(result, shown(join(base, c.name, LATEST, "index.html")));
        if (code !== 0) return code;
      }
      return 0;
    };
    try {
      if (target === undefined) {
        const collections = config.collections.filter((c) => c.name !== "scratch" && existsSync(c.path));
        if (collections.length === 0) throw new UsageError("no Collection folders to build (scratch is never built in bulk)");
        return await sites(collections, out ?? config.build.out);
      }
      const named = config.collections.find((c) => c.name === target);
      const path = resolve(target);
      const byPath = existsSync(path) ? config.collections.find((c) => resolve(c.path) === path) : undefined;
      const collection = named ?? byPath;
      if (collection) return await sites([collection], out ?? config.build.out);
      if (values.versions) throw new UsageError("--versions builds Collections, not a single Doc");
      if (!existsSync(path) || !statSync(path).isFile() || !path.toLowerCase().endsWith(".md")) {
        throw new UsageError(
          `"${target}" is neither a Doc (.md file) nor a Collection (${config.collections.map((c) => c.name).join(", ")})`,
        );
      }
      const name = basename(path).replace(/\.md$/i, "");
      if (values.markdown) {
        const file = out ?? join(config.build.out, `${name}.md`);
        if (file === path) throw new UsageError("--out would overwrite the Doc itself");
        return report(await buildMarkdownDoc(path, file, config, registry), shown(file));
      }
      const file = out ?? join(config.build.out, `${name}.html`);
      return report(await buildDoc(path, file, config, registry), shown(file));
    } catch (err) {
      if (err instanceof BuildError) {
        console.error(`adhd build: ${err.message}`);
        return 1;
      }
      throw err;
    }
  },
});
