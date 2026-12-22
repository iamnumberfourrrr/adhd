import { existsSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { checkFilePrepared } from "../../check.ts";
import { listCollectionDocs, markdownFiles } from "../../collections.ts";
import { loadComponents } from "../../component.ts";
import { loadConfig } from "../../config.ts";
import { formatDiagnostic, sortDiagnostics } from "../../diagnostics.ts";
import { checkSourceRefs } from "../../source-refs.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "Check Docs for unknown Components, bad props, styling in raw HTML, invalid Status and broken links.",
  usage: "adhd check [--source] [paths...]   (files or folders; default: every Collection; --source also warns about paths, line numbers and names the Doc's git project no longer has; scratch Docs are checked against the current project)",
  async run(argv) {
    const source = argv.includes("--source");
    const args = argv.filter((a) => a !== "--source");
    const flags = args.filter((a) => a.startsWith("-"));
    if (flags.length > 0) throw new UsageError(`unknown option ${flags[0]}`);
    const files: string[] = [];
    if (args.length === 0) {
      for (const c of loadConfig(process.cwd()).collections) files.push(...listCollectionDocs(c).map((d) => d.path));
    } else {
      for (const arg of args) {
        const path = resolve(arg);
        if (!existsSync(path)) throw new UsageError(`no such file or folder: ${arg}`);
        files.push(...(statSync(path).isDirectory() ? markdownFiles(path) : [path]));
      }
    }
    const registry = await loadComponents();
    const config = loadConfig(process.cwd());
    // Scratch Docs live outside the repo, in ~/.adhd/scratch/<project>; check them against the project they are about.
    const scratch = config.collections.find((c) => c.name === "scratch");
    const projectFor = (file: string) =>
      scratch && !relative(resolve(scratch.path), file).startsWith("..") ? config.project.root : undefined;
    let errors = 0;
    let warnings = 0;
    let failedFiles = 0;
    for (const file of files) {
      const checked = await checkFilePrepared(file, registry, loadConfig(process.cwd()).diagrams);
      const diagnostics = source ? sortDiagnostics([...checked.diagnostics, ...checkSourceRefs(checked.doc, file, projectFor(file))]) : checked.diagnostics;
      const shown = relative(process.cwd(), file) || file;
      for (const d of diagnostics) {
        console.log(formatDiagnostic(shown.startsWith("..") ? file : shown, d));
        if (d.severity === "error") errors++;
        else warnings++;
      }
      if (diagnostics.some((d) => d.severity === "error")) failedFiles++;
    }
    const summary = `${files.length} Doc(s) checked: ${errors} error(s), ${warnings} warning(s)`;
    if (errors > 0) {
      console.error(`${summary} in ${failedFiles} Doc(s)`);
      return 1;
    }
    console.error(summary);
    return 0;
  },
});
