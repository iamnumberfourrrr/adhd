import { describe, expect, test } from "bun:test";
import { checkFile } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { loadRecipes } from "../src/recipes.ts";

const registry = await loadComponents();

describe("Recipes", () => {
  for (const recipe of loadRecipes()) {
    test(`${recipe.name}: passes check and uses the Components it names`, () => {
      const { doc, diagnostics } = checkFile(recipe.path, registry);
      expect(diagnostics).toEqual([]);
      expect([...doc.used].sort()).toEqual([...recipe.components].sort());
    });
  }
});
