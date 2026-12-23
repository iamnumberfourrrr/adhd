import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkFilePrepared, checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { rawColors } from "../src/diagram/colors.ts";
import { diagramCacheDir, diagramResult, engineRenderCount, prepareDiagram } from "../src/diagram/index.ts";
import { lintDiagram } from "../src/diagram/lint.ts";
import { prepareDoc } from "../src/doc/render.ts";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { MODED_TOKENS, SHARED_TOKENS } from "../src/theme/tokens.ts";
import { tempDir } from "./helpers.ts";

const registry = await loadComponents();
const SEMANTIC = new Set<string>([...MODED_TOKENS, ...SHARED_TOKENS]);

const SEQUENCE = `sequenceDiagram
  participant W as Web store
  participant A as Orders API
  W->>A: POST /orders
  A-->>W: 201 Created`;

async function render(source: string, diagrams?: "sketch" | "mermaid") {
  await prepareDoc(source, { registry, diagrams });
  return checkSource(source, { registry, diagrams });
}

/** One sample per diagram type; covers types the plugin sketches and types the post-pass sketches. */
const SAMPLES: Record<string, string> = {
  sequence: `${SEQUENCE}\n  Note over W,A: a note\n  loop every minute\n    A-->>W: ping\n  end\n  activate A\n  W-)A: async\n  deactivate A`,
  flowchart: "flowchart LR\n  A[Start] --> B{Ok?}\n  B -->|yes| C[(DB)]\n  B --> D((Done))\n  subgraph S [Group]\n    C\n  end",
  class: 'classDiagram\n  class Animal {\n    +name: string\n    +eat()\n  }\n  Animal <|-- Dog\n  note for Dog "woof"',
  er: "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  CUSTOMER { string name }",
  state: "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy: go\n  state Busy {\n    [*] --> Work\n  }\n  Busy --> [*]\n  note right of Idle: waiting",
  pie: 'pie title Pets\n  "Dogs" : 3\n  "Cats" : 2\n  "Rats" : 1',
  gantt: "gantt\n  dateFormat YYYY-MM-DD\n  section A\n  Task1 :a1, 2024-01-01, 3d\n  Task2 :crit, after a1, 2d\n  section B\n  Task3 :done, 2024-01-02, 2d\n  Ship :milestone, 2024-01-06, 0d",
  journey: "journey\n  title My day\n  section Work\n  Code: 5: Me\n  Meet: 2: Me, Cat",
  mindmap: "mindmap\n  root((Root))\n    A\n      A1\n    B\n    C",
  timeline: "timeline\n  title History\n  2020 : A : B\n  2021 : C\n  2022 : D",
  gitGraph: "gitGraph\n  commit\n  branch dev\n  commit\n  checkout main\n  merge dev\n  commit",
  quadrant: "quadrantChart\n  title Reach\n  x-axis Low --> High\n  y-axis Low --> High\n  quadrant-1 Expand\n  quadrant-2 Promote\n  quadrant-3 Re-evaluate\n  quadrant-4 Improve\n  A: [0.3, 0.6]\n  B: [0.45, 0.23]",
  xychart: "xychart-beta\n  title Sales\n  x-axis [jan, feb, mar]\n  y-axis Revenue 0 --> 100\n  bar [10, 50, 80]\n  line [20, 40, 60]",
  sankey: "sankey-beta\nA,B,10\nA,C,5\nB,D,7",
  block: "block-beta\n  columns 3\n  a b c\n  a --> b",
  architecture:
    "architecture-beta\n  group api(cloud)[API]\n  service db(database)[Database] in api\n  service server(server)[Server] in api\n  db:L -- R:server",
  kanban: "kanban\n  Todo\n    a[Write docs]\n  Done\n    b[Ship]",
  packet: 'packet-beta\n  0-15: "Source Port"\n  16-31: "Destination Port"',
  requirement:
    "requirementDiagram\n  requirement r1 {\n    id: 1\n    text: the test\n    risk: high\n    verifymethod: test\n  }\n  element e1 {\n    type: sim\n  }\n  e1 - satisfies -> r1",
  c4: 'C4Context\n  Person(a, "User")\n  System(b, "System")\n  Rel(a, b, "Uses")',
  radar: "radar-beta\n  axis A, B, C\n  curve c1{1,2,3}\n  curve c2{3,2,1}",
  treemap: 'treemap-beta\n"Root"\n  "A": 10\n  "B": 20',
};

function svgOf(source: string, look: "sketch" | "mermaid"): string {
  const r = diagramResult(source, look);
  if (!r || "error" in r) throw new Error(`no SVG: ${r && "error" in r ? r.error : "not prepared"}`);
  return r.svg;
}

describe("diagram rendering", () => {
  test("a sequence diagram is hand-drawn under sketch: roughjs paths replace the plain boxes", async () => {
    const { doc, diagnostics } = await render(`<x-diagram>\n${SEQUENCE}\n</x-diagram>`);
    expect(diagnostics).toEqual([]);
    const sketch = svgOf(SEQUENCE, "sketch");
    expect(sketch).not.toMatch(/<rect class="actor"/);
    // A participant box becomes a group of roughjs paths: hachure fill strokes, then a double-stroked outline of curves.
    const actor = /<g class="actor"[^>]*>((?:<path [^>]*\/>)+)<\/g>/.exec(sketch);
    expect(actor).not.toBeNull();
    expect(actor![1]!.match(/<path /g)!.length).toBeGreaterThan(1);
    expect(actor![1]).toMatch(/d="M[-\d. ,]+c/i);
    // Message lines are sketched too, and labels use Excalifont, which the Page is asked to load.
    expect(sketch).not.toMatch(/<line class="messageLine/);
    expect(sketch).toContain("Excalifont");
    expect([...doc.fonts]).toEqual(["Excalifont"]);

    await prepareDiagram(SEQUENCE, "mermaid");
    const plain = svgOf(SEQUENCE, "mermaid");
    expect(plain).toMatch(/<rect class="actor"/);
    expect(plain).toContain("Inter");
  });

  test("a second prepare hits the cache: no engine run, and the SVG is on disk for the next process", async () => {
    const src = `${SEQUENCE}\n  W->>A: cache probe ${Date.now()}`;
    await prepareDiagram(src, "sketch");
    const runs = engineRenderCount();
    await prepareDiagram(src, "sketch");
    await render(`<x-diagram>\n${src}\n</x-diagram>`);
    expect(engineRenderCount()).toBe(runs);
    expect(readdirSync(diagramCacheDir()).filter((f) => f.endsWith(".svg")).length).toBeGreaterThan(0);

    const script = `import { diagramResult, engineRenderCount } from ${JSON.stringify(join(PACKAGE_ROOT, "src", "diagram", "index.ts"))};
const r = diagramResult(${JSON.stringify(src)}, "sketch");
console.log(JSON.stringify({ svg: r !== undefined && "svg" in r, runs: engineRenderCount() }));`;
    const p = Bun.spawnSync(["bun", "-e", script], { env: process.env, stdout: "pipe", stderr: "pipe" });
    expect(JSON.parse(p.stdout.toString())).toEqual({ svg: true, runs: 0 });
  });

  test("concurrent prepares of one diagram share a single render", async () => {
    const src = `${SEQUENCE}\n  W->>A: concurrent ${Date.now()}`;
    const before = engineRenderCount();
    const results = await Promise.all([1, 2, 3, 4].map(() => prepareDiagram(src, "sketch")));
    expect(engineRenderCount()).toBe(before + 1);
    expect(new Set(results.map((r) => ("svg" in r ? r.svg : r.error))).size).toBe(1);
  });

  test("switching to diagrams: mermaid changes only the diagrams", async () => {
    const body = `# Orders\n\n<x-callout kind="tip">Read this first.</x-callout>\n\n<x-diagram caption="Flow">\n${SEQUENCE}\n</x-diagram>\n\n\`\`\`mermaid\nflowchart LR\n  A --> B\n\`\`\`\n\nSome **text**.\n`;
    const sketch = await render(body);
    const plain = await render(`---\ndiagrams: mermaid\n---\n${body}`);
    expect(sketch.diagnostics).toEqual([]);
    expect(plain.diagnostics).toEqual([]);
    const figures = /<figure class="x-diagram[\s\S]*?<\/figure>/g;
    expect(sketch.doc.html.match(figures)!.length).toBe(2);
    expect(plain.doc.html.replace(figures, "")).toBe(sketch.doc.html.replace(figures, ""));
    expect(plain.doc.html).not.toBe(sketch.doc.html);
    expect(plain.doc.html).toContain("x-diagram--mermaid");
    expect([...plain.doc.fonts]).toEqual(["Inter"]);
  });

  test("statements that set colors are render errors that point at the Theme", async () => {
    const colored = [
      "flowchart LR\n  A --> B\n  style A fill:#f9f,stroke:#333",
      "flowchart LR\n  A --> B\n  classDef hot fill:red",
      "flowchart LR\n  A --> B\n  linkStyle 0 stroke:rgb(255,0,0)",
      "sequenceDiagram\n  rect rgb(191, 223, 255)\n  A->>B: hi\n  end",
      "%%{init: {'theme': 'forest'}}%%\nflowchart LR\n  A --> B",
      "---\nconfig:\n  themeVariables:\n    primaryColor: '#ff0000'\n---\nflowchart LR\n  A --> B",
    ];
    for (const src of colored) {
      const { diagnostics } = await render(`<x-diagram>\n${src}\n</x-diagram>`);
      expect(diagnostics.map((d) => d.code)).toEqual(["render-error"]);
      expect(diagnostics[0]!.message).toContain("colors come from the Theme");
    }
    // Non-color styling and class names stay allowed.
    expect(lintDiagram("flowchart LR\n  A --> B\n  style A stroke-width:4px\n  class A important")).toBeUndefined();
  });

  test("a Mermaid syntax error surfaces Mermaid's message through checkFilePrepared", async () => {
    const dir = tempDir();
    const file = join(dir, "broken.md");
    writeFileSync(file, `# Broken\n\nIntro.\n\n<x-diagram>\nsequenceDiagram\n  Alice->>: Hello\n</x-diagram>\n`);
    const { diagnostics } = await checkFilePrepared(file, registry);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ code: "render-error", line: 5 });
    expect(diagnostics[0]!.message).toContain("Mermaid: Error at line 2, column 11: Expected a participant id");
  });

  test("unprepared diagrams are a clear error, not a silent blank", () => {
    const { diagnostics } = checkSource(`<x-diagram>\nflowchart LR\n  Never --> Prepared${Date.now()}\n</x-diagram>`, { registry });
    expect(diagnostics.map((d) => d.code)).toEqual(["render-error"]);
    expect(diagnostics[0]!.message).toContain("not rendered yet");
  });
});

describe("diagram colors are Theme Tokens", () => {
  for (const look of ["sketch", "mermaid"] as const) {
    test(`${look}: every diagram type renders with no literal colors and only semantic Tokens`, async () => {
      for (const [type, src] of Object.entries(SAMPLES)) {
        const r = await prepareDiagram(src, look);
        if ("error" in r) throw new Error(`${type}: ${r.error}`);
        const svg = r.svg;
        expect({ type, raw: rawColors(svg) }).toEqual({ type, raw: [] });
        // Mermaid's public hooks are resolved, so nothing falls back to a built-in palette.
        expect({ type, hooks: svg.includes("--mermaid-") }).toEqual({ type, hooks: false });
        // Every custom property read is a semantic Token or one of Mermaid's internal aliases declared on the root.
        const declared = new Set([...svg.matchAll(/(--_[\w-]+):/g)].map((m) => m[1]!));
        for (const m of svg.matchAll(/var\((--[\w-]+)/g)) {
          const name = m[1]!;
          const ok = SEMANTIC.has(name.slice(2)) || declared.has(name);
          expect({ type, name, ok }).toEqual({ type, name, ok: true });
        }
        // Paint attributes carry no hex, named or functional literal colors.
        for (const p of svg.matchAll(/\b(?:fill|stroke|stop-color)="([^"]*)"/g)) {
          expect({ type, paint: p[1], literal: /^#|^(?:rgb|hsl)a?\(/i.test(p[1]!) }).toEqual({ type, paint: p[1], literal: false });
        }
      }
    });
  }

  test("plugin-sketched and post-pass sketched types both come out hand-drawn", async () => {
    for (const type of ["sequence", "gantt", "journey", "quadrant", "timeline", "flowchart", "state"]) {
      const sketch = svgOf(SAMPLES[type]!, "sketch");
      const plain = svgOf(SAMPLES[type]!, "mermaid");
      const leaves = (svg: string) => (svg.match(/<(?:rect|line|polygon|circle|ellipse)\b[^>]*\bstroke="(?!none)/g) ?? []).length;
      expect({ type, fewerPlainLeaves: leaves(sketch) < leaves(plain) || leaves(plain) === 0 }).toEqual({ type, fewerPlainLeaves: true });
      expect({ type, curves: /d="M[-\d. ,]+c/i.test(sketch) }).toEqual({ type, curves: true });
    }
  });

  test("pie slices, radar curves and gitGraph branches are sketched, not left as Mermaid's plain paths", async () => {
    const plainPaths: Record<string, RegExp> = {
      pie: /<path class="pieCircle"/,
      radar: /<path class="radarCurve-0"/,
      gitGraph: /<path class="arrow arrow1"[^>]*d="M[^"]*A/,
    };
    for (const [type, plainPath] of Object.entries(plainPaths)) {
      for (const look of ["sketch", "mermaid"] as const) await prepareDiagram(SAMPLES[type]!, look);
      expect({ type, plain: plainPath.test(svgOf(SAMPLES[type]!, "mermaid")) }).toEqual({ type, plain: true });
      expect({ type, sketched: !plainPath.test(svgOf(SAMPLES[type]!, "sketch")) }).toEqual({ type, sketched: true });
    }
  });

  test("sketch SVGs stay within a size budget", async () => {
    // Before paths were written compactly these were about 59, 45 and 33 KB.
    const budget: Record<string, number> = { sequence: 50_000, flowchart: 40_000, state: 29_000 };
    for (const [type, bytes] of Object.entries(budget)) {
      const r = await prepareDiagram(SAMPLES[type]!, "sketch");
      if ("error" in r) throw new Error(r.error);
      expect({ type, within: r.svg.length <= bytes }).toEqual({ type, within: true });
    }
  });
});

describe("sequence notes", () => {
  test("a long note over two participants is as wide as its text, not the span between them", async () => {
    const text = "This note is far longer than the space between the two participants it covers";
    const width = async (placement: string) => {
      const r = await prepareDiagram(`sequenceDiagram\n  participant A\n  participant B\n  Note ${placement}: ${text}`, "mermaid");
      if ("error" in r) throw new Error(r.error);
      return Number(/<rect class="note"[^>]*\swidth="([\d.]+)"/.exec(r.svg)![1]);
    };
    // Mermaid sizes a note right of a participant by its text: the note over both must hold that text too.
    expect(await width("over A,B")).toBeGreaterThanOrEqual(await width("right of B"));
  });
});

describe("fenced code", () => {
  test("a ```mermaid fence renders exactly like <x-diagram> with that source", async () => {
    const fenced = await render(`Before.\n\n\`\`\`mermaid\n${SEQUENCE}\n\`\`\`\n\nAfter.\n`);
    const tagged = await render(`Before.\n\n<x-diagram>\n${SEQUENCE}\n</x-diagram>\n\nAfter.\n`);
    expect(fenced.diagnostics).toEqual([]);
    expect(fenced.doc.html.replace(/\s+/g, " ")).toBe(tagged.doc.html.replace(/\s+/g, " "));
    expect(fenced.doc.used.has("diagram")).toBe(true);
    expect([...fenced.doc.fonts]).toEqual(["Excalifont"]);
  });

  test("a ```mermaid fence inside a Component is prepared, and its errors point at the fence", async () => {
    const src = `# T\n\n<x-callout>\nSee:\n\n\`\`\`mermaid\nflowchart LR\n  Fence${Date.now()} --> Inside\n\`\`\`\n</x-callout>\n\n\`\`\`mermaid\nflowchart LR\n  A -->\n\`\`\`\n`;
    const before = engineRenderCount();
    const { diagnostics, doc } = await render(src);
    expect(engineRenderCount()).toBe(before + 2);
    expect(doc.html).toMatch(/<aside class="x-callout[\s\S]*<figure class="x-diagram[\s\S]*<\/aside>/);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ code: "render-error", line: 12 });
    expect(diagnostics[0]!.message).toContain("Expected a node id");
  });

  test("a ```ts fence is highlighted with only syntax Tokens; unknown languages stay plain", async () => {
    const { doc } = await render("```ts\nconst answer: number = 42; // why\n```\n\n```nosuchlang\n<b>x</b>\n```\n");
    expect(doc.html).toContain('<pre><code class="language-ts">');
    const styles = [...doc.html.matchAll(/style="([^"]*)"/g)].map((m) => m[1]!);
    expect(styles.length).toBeGreaterThan(3);
    for (const s of styles) expect(s).toMatch(/^color:var\(--syntax-[a-z]+\)$/);
    expect(doc.html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(doc.html).toContain('<pre><code class="language-nosuchlang">&lt;b&gt;x&lt;/b&gt;\n</code></pre>');
  });
});

describe("adhd check", () => {
  test("on a Doc with a diagram it renders, reports, and exits on its own", () => {
    const dir = tempDir();
    const home = join(dir, "home");
    mkdirSync(home);
    const file = join(dir, "doc.md");
    writeFileSync(file, `# Doc\n\n<x-diagram>\n${SEQUENCE}\n</x-diagram>\n`);
    const p = Bun.spawnSync(["bun", join(PACKAGE_ROOT, "src", "cli", "main.ts"), "check", file], {
      cwd: dir,
      env: { ...process.env, ADHD_HOME: home },
      stdout: "pipe",
      stderr: "pipe",
      timeout: 20_000,
    });
    expect(p.signalCode ?? null).toBeNull();
    expect(p.exitCode).toBe(0);
    expect(p.stderr.toString()).toContain("1 Doc(s) checked: 0 error(s)");
    expect(existsSync(join(home, "cache", "diagrams"))).toBe(true);
  });
});

describe("# in sequence diagrams", () => {
  test("names and messages that start with # keep their text (Mermaid would read a comment)", async () => {
    const source = "sequenceDiagram\n  participant R as #run\n  participant Client.#fetch\n  R->>Client.#fetch: #retry() and #35; stays\n";
    for (const look of ["sketch", "mermaid"] as const) {
      const result = await prepareDiagram(source, look);
      expect("svg" in result, look).toBe(true);
      const svg = (result as { svg: string }).svg;
      const texts = [...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ""));
      expect(texts, look).toContain("#run");
      expect(texts, look).toContain("Client.#fetch");
      expect(texts.some((t) => t.includes("#retry() and # stays")), look).toBe(true);
      expect(svg).not.toContain("\uE010");
    }
  });
});
