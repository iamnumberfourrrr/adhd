import { describe, expect, test } from "bun:test";
import { checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";

const registry = await loadComponents();
const check = (src: string) => checkSource(src, { registry });
const problems = (src: string) => check(src).diagnostics.map((d) => `${d.line}:${d.col} ${d.code}: ${d.message}`);

const TABLE = `| Criterion | Postgres | MongoDB |
| --- | --- | --- |
| Transactions | ✓ | ~ single-doc |
| Reporting | ✓ plain SQL | ✗ |`;

describe("compare", () => {
  test("highlights the winner column and renders marks as labelled badges", () => {
    const { doc, diagnostics } = check(`<x-compare winner="Postgres">\n${TABLE}\n</x-compare>`);
    expect(diagnostics).toEqual([]);
    expect(doc.html).toContain('<th scope="col" class="x-compare-cell x-compare-win">Postgres <span class="x-compare-winner">Winner</span></th>');
    expect(doc.html.match(/<td class="x-compare-cell x-compare-win">/g)).toHaveLength(2);
    expect(doc.html).toContain('<span aria-hidden="true">✓</span><span class="x-compare-sr">Yes</span></span> plain SQL');
    expect(doc.html).toContain('<span class="x-compare-sr">Partly</span></span> single-doc');
    expect(doc.html).toContain('<th scope="row" class="x-compare-criterion">Reporting</th>');
  });

  test("winner is optional", () => {
    const { doc, diagnostics } = check(`<x-compare>\n${TABLE}\n</x-compare>`);
    expect(diagnostics).toEqual([]);
    expect(doc.html).not.toContain("x-compare-win");
  });

  test("an unknown winner is a problem naming the options", () => {
    expect(problems(`Intro\n\n<x-compare winner="Mongo">\n${TABLE}\n</x-compare>`)).toEqual([
      '3:1 render-error: <x-compare> failed to render: winner="Mongo" is not an option in the header; use one of "Postgres", "MongoDB"',
    ]);
  });

  test("malformed tables are problems that say how to fix them", () => {
    const cases: [string, string][] = [
      ["", "the body must be a Markdown table"],
      ["Postgres is better", 'table line 1 is not a table row (cells are separated by |): "Postgres is better"'],
      ["| Criterion | Postgres |\n| --- | --- |\n| Speed | ✓ |", "at least two option columns; got 2 column(s)"],
      ["| Criterion | A | B |\n| Speed | ✓ | ✗ |", "table line 2 must be the separator row"],
      ["| Criterion | A | B |\n| --- | --- |\n| Speed | ✓ | ✗ |", "the separator row has 2 columns but the header has 3"],
      ["| Criterion | A | B |\n| --- | --- | --- |", "the table has no criteria"],
      ["| Criterion | A | B |\n| --- | --- | --- |\n| Speed | ✓ |", 'table line 3 has 2 columns but the header has 3: "| Speed | ✓ |"'],
      ["| Criterion | A | A |\n| --- | --- | --- |\n| Speed | ✓ | ✗ |", 'option "A" appears twice'],
      ["| Criterion | A | |\n| --- | --- | --- |\n| Speed | ✓ | ✗ |", "option column 2 has an empty header"],
      ["| Criterion | A | B |\n| --- | --- | --- |\n| | ✓ | ✗ |", "table line 3 has no criterion"],
    ];
    for (const [body, message] of cases) {
      const { diagnostics, doc } = check(`<x-compare winner="A">\n${body}\n</x-compare>`);
      expect(diagnostics.map((d) => d.code)).toEqual(["render-error"]);
      expect(diagnostics[0]!.message).toContain(message);
      expect(doc.html).toContain("adhd-error");
    }
  });

  test("escaped pipes stay in the cell", () => {
    const { doc, diagnostics } = check("<x-compare>\n| | A | B |\n| --- | --- | --- |\n| Syntax | `a \\| b` | c |\n</x-compare>");
    expect(diagnostics).toEqual([]);
    expect(doc.html).toContain("<code>a | b</code>");
  });
});

describe("proscons", () => {
  test("splits + and - lines into pros and cons, with continuation lines", () => {
    const { doc, diagnostics } = check(
      '<x-proscons option="Redis">\n+ Fast\n- Memory bound,\n  so **large** sets cost money\n+ Simple\n</x-proscons>',
    );
    expect(diagnostics).toEqual([]);
    expect(doc.html).toMatch(/x-proscons-pros">[\s\S]*<li>Fast<\/li><li>Simple<\/li>/);
    expect(doc.html).toContain("<li>Memory bound, so <strong>large</strong> sets cost money</li>");
  });

  test("an empty side says None", () => {
    const { doc } = check('<x-proscons option="X">\n+ Only upside\n</x-proscons>');
    expect(doc.html).toMatch(/x-proscons-cons">[\s\S]*None/);
  });

  test("other lines and empty bodies are problems", () => {
    expect(problems('<x-proscons option="X">\n* Fast\n</x-proscons>')).toEqual([
      '1:1 render-error: <x-proscons> failed to render: every line must start with "+ " (a pro) or "- " (a con): "* Fast"',
    ]);
    expect(problems('<x-proscons option="X">\n</x-proscons>')[0]).toContain('add at least one "+ pro" or "- con" line');
    expect(problems("<x-proscons>\n+ a\n</x-proscons>")[0]).toContain('prop "option"');
  });
});

describe("decision", () => {
  test("splits rationale and consequences and shows status and date", () => {
    const { doc, diagnostics } = check(
      '<x-decision chosen="Postgres" status="proposed" date="2026-12-01">\nWe know it.\n\nConsequences:\n- Retire Mongo\n</x-decision>',
    );
    expect(diagnostics).toEqual([]);
    expect(doc.html).toContain('<div class="x-decision-chosen">Postgres</div>');
    expect(doc.html).toContain('<div class="x-decision-body"><p>We know it.</p>\n</div>');
    expect(doc.html).toMatch(/x-decision-consequences">\n<div class="x-decision-sublabel">Consequences<\/div>\n\s*<ul>\n<li>Retire Mongo<\/li>/);
    expect(doc.html).toContain('x-decision-status--proposed">Proposed</span>');
    expect(doc.html).toContain('<time class="x-decision-date" datetime="2026-12-01">');
  });

  test("consequences, status and date are optional", () => {
    const { doc, diagnostics } = check('<x-decision chosen="A">\nBecause.\n</x-decision>');
    expect(diagnostics).toEqual([]);
    expect(doc.html).not.toContain("x-decision-consequences");
    expect(doc.html).not.toContain("x-decision-status");
  });

  test("bad props and bodies are problems", () => {
    expect(problems('<x-decision chosen="A" status="done" date="Dec 1">\nWhy.\n</x-decision>').map((p) => p.split(": ")[0])).toEqual([
      "1:1 invalid-prop",
      "1:1 invalid-prop",
    ]);
    expect(problems('<x-decision chosen="A">\nConsequences:\n- x\n</x-decision>')[0]).toContain("write the rationale");
    expect(problems('<x-decision chosen="A">\nWhy.\n\nConsequences:\n</x-decision>')[0]).toContain("list the consequences");
  });
});
