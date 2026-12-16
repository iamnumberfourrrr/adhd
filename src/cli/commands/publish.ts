import { parseArgs } from "node:util";
import { loadComponents } from "../../component.ts";
import { loadConfig } from "../../config.ts";
import { BuildError } from "../../build/index.ts";
import { planPublish, PublishError, resolvePublishTarget } from "../../publish.ts";
import { defineCommand, UsageError } from "../command.ts";
import { report } from "./build.ts";

export default defineCommand({
  summary: "Build a Collection or a Doc, then publish it to a link (GitHub Pages, or a secret gist); a dry run without --yes.",
  usage:
    "adhd publish [<collection> | <doc.md>] [--remote <name>] [--yes | -y]   (a Collection, default project: GitHub Pages via the gh-pages branch of the GitHub remote, default origin; a Doc: a secret gist via gh. Without --yes it prints the plan and changes nothing)",
  async run(args) {
    const { values, positionals } = parseArgs({
      args,
      options: { yes: { type: "boolean", short: "y" }, remote: { type: "string" } },
      allowPositionals: true,
      strict: true,
    });
    if (positionals.length > 1) throw new UsageError("give one Doc or Collection");
    const cwd = process.cwd();
    const config = loadConfig(cwd);
    const target = resolvePublishTarget(positionals[0], config, cwd);
    if (!target) {
      throw new UsageError(
        positionals[0] === undefined
          ? "no project Collection; give a Doc or a Collection"
          : `"${positionals[0]}" is neither a Doc (.md file) nor a Collection (${config.collections.map((c) => c.name).join(", ")})`,
      );
    }
    try {
      const plan = planPublish(target, {
        config,
        registry: await loadComponents(),
        remote: values.remote ?? "origin",
        cwd,
        log: (line) => console.error(`adhd publish: ${line}`),
        reportBuild: (result, what) => report(result, what) === 0,
      });
      if (!values.yes) {
        console.log("adhd publish: dry run, nothing done. With --yes it would:");
        plan.steps.forEach((step, i) => console.log(`  ${i + 1}. ${step.say}`));
        console.log(`Link: ${plan.link}`);
        for (const note of plan.notes) console.log(`Note: ${note}`);
        return 0;
      }
      for (const step of plan.steps) {
        console.error(`adhd publish: ${step.say}`);
        await step.run();
      }
      console.log(plan.link);
      for (const note of plan.notes) console.error(`Note: ${note}`);
      return 0;
    } catch (err) {
      if (err instanceof PublishError || err instanceof BuildError) {
        console.error(`adhd publish: ${err.message}`);
        return 1;
      }
      throw err;
    }
  },
});
