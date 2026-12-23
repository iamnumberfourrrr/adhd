import { describe, expect, test } from "bun:test";
import { checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";

const registry = await loadComponents();
const check = (source: string) => checkSource(source, { registry });
const codes = (source: string) => check(source).diagnostics.map((d) => d.code);

describe("tabs", () => {
  test("every tab renders its label, so panels read stacked without JS", () => {
    const { doc, diagnostics } = check(`<x-tabs>
<x-tab label="macOS">
Run \`brew install adhd\`.
</x-tab>
<x-tab label="Linux &amp; WSL">
Use the tarball.
</x-tab>
</x-tabs>`);
    expect(diagnostics).toEqual([]);
    expect(doc.html).toContain('<section class="x-tab" data-label="macOS">');
    expect(doc.html).toContain('<div class="x-tab-label">Linux &amp; WSL</div>');
    expect(doc.html).toContain("<code>brew install adhd</code>");
  });

  test("tabs without tab children is an error", () => {
    expect(codes("<x-tabs>\nJust text.\n</x-tabs>")).toEqual(["render-error"]);
  });

  test("a broken tab reports only its own problem", () => {
    expect(codes("<x-tabs>\n<x-tab>\nx\n</x-tab>\n</x-tabs>")).toEqual(["invalid-prop"]);
  });

  test("the client script is shipped with the Component", () => {
    expect(registry.get("tabs")!.client).toContain('"tablist"');
  });
});

describe("details", () => {
  test("bare open starts expanded; open=\"false\" and no open stay collapsed", () => {
    expect(check('<x-details summary="Logs" open>\nx\n</x-details>').doc.html).toContain('<details class="x-details" open>');
    expect(check('<x-details summary="Logs" open="false">\nx\n</x-details>').doc.html).toContain('<details class="x-details">');
    expect(check('<x-details summary="Logs">\nx\n</x-details>').doc.html).toContain('<details class="x-details">');
  });

  test("summary is required", () => {
    expect(codes("<x-details>\nx\n</x-details>")).toEqual(["invalid-prop"]);
  });
});

describe("cards", () => {
  test("href links the title; attribute values are escaped", () => {
    const { doc } = check(`<x-cards>
<x-card title="A <b> card" href="https://x.test/?a=1&amp;b=2" />
</x-cards>`);
    expect(doc.html).toContain('<a class="x-card-link" href="https://x.test/?a=1&amp;b=2">A &lt;b&gt; card</a>');
    expect(doc.html).not.toContain("x-card-body");
  });
});

describe("steps and timeline", () => {
  test("a step has no status unless given one, and unknown values are rejected", () => {
    expect(check('<x-steps>\n<x-step title="Plan" />\n</x-steps>').doc.html).toContain('class="x-step x-step--plain"');
    expect(codes('<x-steps>\n<x-step title="Plan" status="wip" />\n</x-steps>')).toEqual(["invalid-prop"]);
  });

  test("milestone dates get datetime only when ISO", () => {
    const { doc } = check(`<x-timeline>
<x-milestone date="2026-03" title="A" />
<x-milestone date="Q3 2026" title="B" />
</x-timeline>`);
    expect(doc.html).toContain('<time class="x-milestone-date" datetime="2026-03">2026-03</time>');
    expect(doc.html).toContain('<time class="x-milestone-date">Q3 2026</time>');
  });
});

describe("checklist", () => {
  test("markers map to states and the count reflects done items", () => {
    const { doc, diagnostics } = check(`<x-checklist>
- [x] One
- [X] Two
- [~] Three
- [!] Four <x-badge tone="danger">legal</x-badge>
- [ ] Five
</x-checklist>`);
    expect(diagnostics).toEqual([]);
    const states = [...doc.html.matchAll(/x-task--(\w+)/g)].map((m) => m[1]);
    expect(states).toEqual(["done", "done", "doing", "blocked", "todo"]);
    expect(doc.html).toContain("2 of 5 done");
    expect(doc.html).toContain('<span class="x-badge x-badge--danger">legal</span>');
    expect(doc.html).not.toContain("[x]");
  });

  test("loose lists (blank lines between items) are recognised too", () => {
    const { doc } = check("<x-checklist>\n- [x] One\n\n- [ ] Two\n</x-checklist>");
    expect(doc.html).toContain("1 of 2 done");
    expect(doc.html).toContain('<span class="x-task-state">Done: </span>\n<p>One</p>');
  });

  test("a list without markers is an error", () => {
    expect(codes("<x-checklist>\n- One\n- Two\n</x-checklist>")).toEqual(["render-error"]);
  });
});
