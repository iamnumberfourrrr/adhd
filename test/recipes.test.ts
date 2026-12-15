import { describe, expect, test } from "bun:test";
import { checkFile } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { loadRecipes } from "../src/recipes.ts";

const registry = await loadComponents();

describe("Recipes pass check", () => {
  for (const recipe of loadRecipes()) {
    test(recipe.name, () => {
      const { doc, diagnostics } = checkFile(recipe.path, registry);
      expect(diagnostics).toEqual([]);
      for (const c of recipe.components) expect(doc.used.has(c)).toBe(true);
    });
  }
});
