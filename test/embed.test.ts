import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { embedFiles } from "../scripts/embed.ts";
import { prepareDoc, renderDoc } from "../src/doc/render.ts";
import { componentNames, componentRanges, renderEmbedded, splitEmbedded } from "../src/embed/index.ts";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { loadComponents } from "../src/registry.ts";

const registry = await loadComponents();

test("the generated files are current (run `bun run embed`)", async () => {
  for (const [file, text] of Object.entries(await embedFiles())) {
    expect(readFileSync(join(PACKAGE_ROOT, file), "utf8")).toBe(text);
  }
});

test("bundles for a browser without node: or bun: modules", async () => {
  const seen = new Set<string>();
  const result = await Bun.build({
    entrypoints: [join(PACKAGE_ROOT, "src/embed/index.ts")],
    target: "browser",
    plugins: [
      {
        name: "no-runtime-modules",
        setup(build) {
          build.onResolve({ filter: /^(node|bun):/ }, (args) => {
            seen.add(`${args.path} from ${args.importer}`);
            return { path: args.path, external: true };
          });
        },
      },
    ],
  });
  expect(result.success).toBe(true);
  expect([...seen]).toEqual([]);
});

test("knows every Component", () => {
  expect(componentNames).toEqual([...registry.keys()].sort());
});

test("renders what the CLI renders, apart from diagrams", async () => {
  const strip = (html: string) =>
    html.replace(/(<div class="x-diagram-canvas">)[\s\S]*?(<\/div>\n)/g, "$1$2");
  const docs = readdirSync(join(PACKAGE_ROOT, "docs"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => readFileSync(join(PACKAGE_ROOT, "docs", f), "utf8"));
  for (const source of [...docs, ...[...registry.values()].map((c) => c.def.example)]) {
    await prepareDoc(source, { registry });
    const doc = renderDoc(source, { registry });
    expect(strip(renderEmbedded(source))).toBe(strip((doc.titleHtml ?? "") + doc.html));
  }
});

test("diagrams are Mermaid code blocks for the host, still linted for colors", () => {
  const html = renderEmbedded('<x-diagram caption="Flow">\n  flowchart LR\n    A --> B\n</x-diagram>');
  expect(html).toContain('<pre><code class="language-mermaid">flowchart LR\n  A --&gt; B</code></pre>');
  expect(html).toContain("Flow</figcaption>");
  expect(renderEmbedded("```mermaid\nflowchart LR\n  A --> B\n```")).toContain('class="language-mermaid"');
  expect(renderEmbedded("<x-diagram>\nflowchart LR\n  style A fill:#f00\n</x-diagram>")).toContain("adhd-error");
});

test("componentRanges finds the outermost tags, not tags in code", () => {
  const source = "`<x-badge>`\n\n<x-tabs>\n<x-tab label=\"A\">\n\na\n\n</x-tab>\n</x-tabs>\n\nIs <x-badge>new</x-badge>.\n";
  const ranges = componentRanges(source);
  expect(ranges.map((r) => [r.name, r.inline])).toEqual([["tabs", false], ["badge", true]]);
  expect(source.slice(ranges[1]!.start, ranges[1]!.end)).toBe("<x-badge>new</x-badge>");
});

test("splitEmbedded reads the frontmatter and keeps line numbers", () => {
  const { meta, body } = splitEmbedded("---\r\ntitle: Keys\r\nstatus: draft\r\n---\r\nText");
  expect(meta.title).toBe("Keys");
  expect(body).toBe("\n\n\n\nText");
});
