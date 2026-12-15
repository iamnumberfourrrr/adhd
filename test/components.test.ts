import { describe, expect, test } from "bun:test";
import { loadComponents } from "../src/component.ts";
import { checkSource } from "../src/check.ts";
import { prepareDoc } from "../src/doc/render.ts";

const registry = await loadComponents();

describe("Components", () => {
  test("slice 1 Components are discovered", () => {
    for (const name of ["callout", "tldr", "badge"]) expect(registry.has(name)).toBe(true);
  });

  for (const [name, comp] of registry) {
    test(`${name}: example passes check and uses the Component`, async () => {
      await prepareDoc(comp.def.example, { registry });
      const { doc, diagnostics } = checkSource(comp.def.example, { registry });
      expect(diagnostics).toEqual([]);
      expect(doc.used.has(name)).toBe(true);
      expect(doc.html).toContain(`x-${name}`);
    });
  }
});
