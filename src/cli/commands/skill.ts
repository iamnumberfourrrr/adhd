import { relative } from "node:path";
import { loadComponents } from "../../component.ts";
import { loadRecipes } from "../../recipes.ts";
import { generateSkill, writeSkill } from "../../skill.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "Regenerate skill/SKILL.md from the Recipes and Components.",
  usage: "adhd skill [--stdout]",
  async run(args) {
    const unknown = args.filter((a) => a !== "--stdout");
    if (unknown.length > 0) throw new UsageError(`unknown argument ${unknown[0]}`);
    const registry = await loadComponents();
    const recipes = loadRecipes();
    if (args.includes("--stdout")) {
      process.stdout.write(generateSkill(registry, recipes));
      return 0;
    }
    const file = writeSkill(registry, recipes);
    console.log(`Wrote ${relative(process.cwd(), file) || file}`);
    return 0;
  },
});
