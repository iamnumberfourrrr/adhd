import { describe, expect, test } from "bun:test";
import { checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { MODED_TOKENS, SHARED_TOKENS } from "../src/theme/tokens.ts";

const registry = await loadComponents();
const SEMANTIC = new Set<string>([...MODED_TOKENS, ...SHARED_TOKENS]);
const render = (src: string) => {
  const { doc, diagnostics } = checkSource(src, { registry });
  return { html: doc.html, errors: diagnostics.map((d) => d.message) };
};

const TABLE = `| Week | Web | Mobile |
| ---- | --- | ------ |
| W1   | 510 | 640    |
| W2   | 1,200 | 610  |
| W3   | 430 | -20    |`;

describe("chart", () => {
  for (const type of ["bar", "line"] as const) {
    test(`${type}: static SVG colored only with Tokens, one color per series, with an accessible data table`, () => {
      const { html, errors } = render(`<x-chart type="${type}" caption="Latency">\n${TABLE}\n</x-chart>`);
      expect(errors).toEqual([]);
      expect(html).not.toContain("<script");
      expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i);
      for (const m of html.matchAll(/var\(--([\w-]+)\)/g)) expect(SEMANTIC.has(m[1]!)).toBe(true);
      expect(html).toContain('fill="var(--chart-1)"');
      expect(html).toContain('"var(--chart-2)"');
      expect(html).not.toContain("var(--chart-3)");
      expect(html).toContain('role="img" aria-label="Latency"');
      // The data stays readable without the picture: 1,200 is parsed as 1200, -20 keeps its sign.
      expect(html).toMatch(/<th scope="row">W2<\/th><td>1,200<\/td><td>610<\/td>/);
      expect(html).toContain("<td>-20</td>");
      expect(html).toContain('<ul class="x-chart-legend">');
    });
  }

  test("pie: one slice per row and a legend with shares", () => {
    const { html, errors } = render(`<x-chart type="pie">\n| Cause | Share |\n| --- | --- |\n| Declined | 3 |\n| Timeout | 1 |\n</x-chart>`);
    expect(errors).toEqual([]);
    expect(html.match(/<path d="M120,120L/g)).toHaveLength(2);
    expect(html).toContain("3 · 75%");
    expect(html).toContain("1 · 25%");
  });

  test("bad tables are errors that say how to fix them", () => {
    expect(render(`<x-chart>\n| A | B |\n| --- | --- |\n| x | lots |\n</x-chart>`).errors[0]).toContain(
      'table line 3, column "B": "lots" is not a number',
    );
    expect(render(`<x-chart type="pie">\n${TABLE}\n</x-chart>`).errors[0]).toContain("a pie chart takes one value column");
    expect(render(`<x-chart type="pie">\n| A | B |\n| --- | --- |\n| x | -1 |\n| y | 2 |\n</x-chart>`).errors[0]).toContain(
      'negative value of "x"',
    );
    expect(render(`<x-chart type="line">\n| A | B |\n| --- | --- |\n| x | 1 |\n</x-chart>`).errors[0]).toContain("at least two rows");
  });
});

describe("stats", () => {
  test("delta tone follows better=: a drop in latency is good, a rise in failures is bad", () => {
    const { html, errors } = render(`<x-stats>
<x-stat label="p95" value="420 ms" delta="-80 ms" better="down" trend="5, 4, 3" />
<x-stat label="Failures" value="1.2%" delta="+0.3 pp" better="down" />
<x-stat label="Orders" value="18,240" delta="0%" />
</x-stats>`);
    expect(errors).toEqual([]);
    expect(html).toContain("x-stat-delta--good");
    expect(html).toContain("x-stat-delta--bad");
    expect(html).toContain("x-stat-delta--neutral");
    expect(html).toContain('<polyline points="0.0,2.0 50.0,14.0 100.0,26.0"');
    expect(html).toContain("Trend: 5, 4, 3");
  });

  test("a bad trend and an empty stats block are errors", () => {
    expect(render(`<x-stats>\n<x-stat label="a" value="1" trend="1, two" />\n</x-stats>`).errors[0]).toContain("comma-separated numbers");
    expect(render(`<x-stats>\nJust text.\n</x-stats>`).errors[0]).toContain("<x-stat");
  });
});

describe("finding", () => {
  test("splits summary, evidence and recommendation, written on their own lines or inline", () => {
    const { html, errors } = render(`<x-finding severity="critical" title="Keys in the repo">
Evidence: \`config/prod.env\` holds the live key.

Recommendation:
Rotate it today.
</x-finding>`);
    expect(errors).toEqual([]);
    expect(html).toContain('aria-label="Critical finding: Keys in the repo"');
    expect(html).toMatch(/Evidence<\/div>\s*<p><code>config\/prod.env<\/code> holds the live key.<\/p>/);
    expect(html).toMatch(/Recommendation<\/div>\s*<p>Rotate it today.<\/p>/);
  });

  test("missing or misordered sections are errors", () => {
    expect(render(`<x-finding severity="low" title="t">\nEvidence:\n- a\n</x-finding>`).errors[0]).toContain('"Recommendation:"');
    expect(render(`<x-finding severity="low" title="t">\nRecommendation:\nDo it.\n\nEvidence:\n- a\n</x-finding>`).errors[0]).toContain(
      "before",
    );
    expect(render(`<x-finding severity="urgent" title="t">\nx\n</x-finding>`).errors[0]).toContain('prop "severity"');
  });
});

describe("component-map", () => {
  test("services sit in layers that follow uses=: callers first, what they use below", () => {
    const { html, errors } = render(`<x-component-map>
<x-service name="Orders DB" kind="database" />
<x-service name="Orders API" uses="Orders DB (writes), Payments">Owns orders.</x-service>
<x-service name="Payments" kind="external" />
<x-service name="Web" uses="Orders API" />
<x-service name="Admin" uses="Orders DB (reads)" />
</x-component-map>`);
    expect(errors).toEqual([]);
    const rows = [...html.matchAll(/<div class="x-component-map-row">([\s\S]*?)<\/div>\n(?=<div class="x-component-map-(?:step|row)"|<\/div>)/g)].map(
      (m) => [...m[1]!.matchAll(/data-name="([^"]+)"/g)].map((n) => n[1]),
    );
    // Orders DB is used by Admin (layer 0) and by Orders API (layer 1), so it sits below both.
    expect(rows).toEqual([["Web", "Admin"], ["Orders API"], ["Orders DB", "Payments"]]);
    expect(html.match(/class="x-component-map-step"/g)).toHaveLength(2);
    // The busiest layer has two services, so every row shares a two-column grid.
    expect(html).toContain('class="x-component-map-layers x-component-map--cols-2"');
    // Each link keeps its reason inside the card that uses it.
    expect(html).toContain('<li><a href="#x-service-orders-db">Orders DB</a> <span class="x-service-use-why">writes</span></li>');
  });

  test("a uses= cycle still renders every service once", () => {
    const { html, errors } = render(`<x-component-map>\n<x-service name="A" uses="B" />\n<x-service name="B" uses="A" />\n</x-component-map>`);
    expect(errors).toEqual([]);
    expect(html.match(/<article class="x-service/g)).toHaveLength(2);
  });

  test("a link to an unknown service or a duplicate name is an error naming the choices", () => {
    expect(
      render(`<x-component-map>\n<x-service name="A" uses="B" />\n<x-service name="C" />\n</x-component-map>`).errors[0],
    ).toContain('"A" uses "B", which is not a service in this map; use one of "A", "C"');
    expect(render(`<x-component-map>\n<x-service name="A" />\n<x-service name="A" />\n</x-component-map>`).errors[0]).toContain(
      'two services are named "A"',
    );
  });

  test("a uses label may contain commas", () => {
    const { html, errors } = render(
      `<x-component-map>\n<x-service name="CLI" uses="Check (adhd check, adhd build), Serve" />\n<x-service name="Check" />\n<x-service name="Serve" />\n</x-component-map>`,
    );
    expect(errors).toEqual([]);
    expect(html).toContain("adhd check, adhd build");
    expect(html).toContain('<a href="#x-service-serve">Serve</a>');
  });
});
