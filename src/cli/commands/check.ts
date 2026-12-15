import { existsSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { checkFilePrepared } from "../../check.ts";
import { listCollectionDocs, markdownFiles } from "../../collections.ts";
import { loadComponents } from "../../component.ts";
import { loadConfig } from "../../config.ts";
import { formatDiagnostic } from "../../diagnostics.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "Check Docs for unknown Components, bad props, styling in raw HTML, invalid Status and broken links.",
  usage: "adhd check [paths...]   (files or folders; default: every Collection)",
  async run(args) {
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
    let errors = 0;
    let warnings = 0;
    let failedFiles = 0;
    for (const file of files) {
      const { diagnostics } = await checkFilePrepared(file, registry, loadConfig(process.cwd()).diagrams);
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
