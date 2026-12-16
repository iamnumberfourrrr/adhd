import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { loadConfig } from "../../config.ts";
import { defineCommand, UsageError } from "../command.ts";

const STARTER = "getting-started.md";

const starterDoc = (project: string) => `---
title: Getting started
summary: How the docs of ${project} are written, previewed and checked with adhd.
status: draft
---

# Getting started

<x-tldr>
The docs of ${project} live in this folder as Markdown with adhd Components. Run \`adhd serve\` to read them as Pages, and \`adhd check\` before you commit.
</x-tldr>

## Write a Doc

Ask your coding agent for the document you need, for example "explain how a request reaches the database" or "write a decision doc: Kafka or SQS". It writes the Doc here, runs \`adhd check\` and fixes what it reports. To write one by hand, run \`adhd components\` to see the Components and \`adhd components <name>\` for one with a working example.

<x-callout kind="tip" title="Search first">
\`adhd search <words>\` lists the Docs and sections that already cover a question, so a new Doc does not repeat an old one.
</x-callout>

## From Doc to Page

<x-steps>
<x-step title="Preview" status="todo">
\`adhd serve\` serves every Doc at http://localhost:4321/ and reloads as you edit.
</x-step>
<x-step title="Check" status="todo">
\`adhd check\` reports unknown Components, bad props, styling and broken links, and exits 1 on errors.
</x-step>
<x-step title="Build" status="todo">
\`adhd build\` writes a static site to \`dist/adhd/\`, and \`adhd build <doc.md>\` one self-contained \`.html\` file.
</x-step>
</x-steps>

Replace this Doc with the real getting-started guide for ${project} when you have one.
`;

export default defineCommand({
  summary: "Start the project's docs: create the project Collection folder with a starter Doc; never overwrites a file.",
  usage: "adhd init   (in the project; the folder is the project Collection, ./docs at the git root by default)",
  async run(args) {
    if (args.length > 0) throw new UsageError(`unknown argument ${args[0]}`);
    const config = loadConfig(process.cwd());
    const dir = config.collections.find((c) => c.name === "project")?.path ?? join(config.project.root, "docs");
    const shown = (path: string) => {
      const rel = relative(process.cwd(), path);
      return rel === "" || rel.startsWith("..") ? path : rel;
    };
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
      console.log(`Created ${shown(dir)}/`);
    }
    const file = join(dir, STARTER);
    if (existsSync(file)) {
      console.log(`Kept ${shown(file)} (it already exists)`);
    } else {
      writeFileSync(file, starterDoc(config.project.name));
      console.log(`Wrote ${shown(file)}`);
    }
    console.log(`
Next:
  adhd serve               read it at http://localhost:4321/, live as you edit
  adhd check               check every Doc; exits 1 on errors
  adhd components          the Components a Doc can use
  adhd build               a static site in ${shown(config.build.out)}/`);
    return 0;
  },
});
