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

  for (const [name, comp] of registry) {
    if (!comp.def.wide) continue;
    test(`${name}: wide, so its root element carries x-${name} and its CSS lets it bleed`, async () => {
      await prepareDoc(comp.def.example, { registry });
      const { doc } = checkSource(comp.def.example, { registry });
      const rootClass = doc.html.trim().match(/^<[a-z]+[^>]*\sclass="([^"]*)"/)?.[1]?.split(/\s+/) ?? [];
      expect(rootClass).toContain(`x-${name}`);
      expect(comp.style).toContain(`.adhd-doc > .x-${name} {`);
    });
  }
});
