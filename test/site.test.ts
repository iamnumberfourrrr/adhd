import { describe, expect, test } from "bun:test";
import { siteLinks, siteNav } from "../src/site.ts";

const docs = [
  { rel: "zeta.md", title: "Zeta", order: 1 },
  { rel: "alpha.md", title: "Alpha" },
  { rel: "guide/setup.md", title: "Setup" },
  { rel: "adr/0002-yaml.md", title: "Use YAML", order: 2 },
  { rel: "adr/0001-bun.md", title: "Use Bun", order: 1 },
  { rel: "adr/index.md", title: "Decisions", order: 1 },
  { rel: "guide/deep/index.md", title: "Deep" },
];

describe("site navigation", () => {
  test("top-level Docs first; a folder's index.md titles, leads and orders its section; others are named by folder", () => {
    const nav = siteNav(docs);
    expect(nav.sections.map((s) => [s.title, s.index?.rel, s.docs.map((d) => d.title)])).toEqual([
      [undefined, undefined, ["Zeta", "Alpha"]],
      // `order: 1` on adr/index.md puts adr ahead of guide; only a top-level folder's index.md names a section.
      ["Decisions", "adr/index.md", ["Use Bun", "Use YAML"]],
      ["guide", undefined, ["Deep", "Setup"]],
    ]);
    expect(nav.order.map((d) => d.title)).toEqual(["Zeta", "Alpha", "Decisions", "Use Bun", "Use YAML", "Deep", "Setup"]);
  });

  test("links: the landing page is the section title, and previous/next follow the reading order", () => {
    const links = siteLinks(siteNav(docs), "adr/index.md", (d) => `/${d.rel}`);
    expect(links.sections[1]).toMatchObject({ title: "Decisions", href: "/adr/index.md", current: true });
    expect(links.prev?.title).toBe("Alpha");
    expect(links.next?.title).toBe("Use Bun");
    // The index Page's next is the first Doc.
    expect(siteLinks(siteNav(docs), undefined, (d) => d.rel).next?.title).toBe("Zeta");
  });
});
