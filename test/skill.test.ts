import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadComponents } from "../src/component.ts";
import { SKILL_DIR } from "../src/paths.ts";
import { loadRecipes } from "../src/recipes.ts";
import { generateSkill } from "../src/skill.ts";

test("skill/SKILL.md is up to date with the Components and Recipes (run `adhd skill`)", async () => {
  const expected = generateSkill(await loadComponents(), loadRecipes());
  expect(readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8")).toBe(expected);
});
