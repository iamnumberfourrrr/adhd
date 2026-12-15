import { describe, expect, test } from "bun:test";
import { checkSource } from "../src/check.ts";
import { loadComponents } from "../src/component.ts";
import { highlightLines, SUPPORTED_LANGS } from "../src/highlight/index.ts";
import { MODED_TOKENS } from "../src/theme/tokens.ts";

const registry = await loadComponents();
const render = (src: string) => {
  const { doc, diagnostics } = checkSource(src, { registry });
  return { html: doc.html, codes: diagnostics.map((d) => d.code) };
};
const SYNTAX = new Set<string>(MODED_TOKENS.filter((t) => t.startsWith("syntax-")));

/** Every inline style is `color:var(--syntax-*)` naming a real Token, and nothing else carries a color. */
function expectTokenColorsOnly(html: string) {
  expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i);
  expect(html.toLowerCase()).not.toContain("shiki");
  const styles = [...html.matchAll(/style="([^"]*)"/g)].map((m) => m[1]!);
  expect(styles.length).toBeGreaterThan(0);
  for (const style of styles) {
    const m = /^color:var\(--(syntax-[a-z]+)\)$/.exec(style);
    expect(m).not.toBeNull();
    expect(SYNTAX.has(m![1]!)).toBe(true);
  }
}

describe("highlighting", () => {
  test("every supported language colors only with syntax Tokens", () => {
    const sample = 'const answer = 42; // "comment"\nfunction f(x) { return x + 1 }\n<a href="x">t</a>\nkey: value';
    const out = SUPPORTED_LANGS.filter((l) => l !== "text").flatMap((lang) => highlightLines(sample, lang).map(String));
    expectTokenColorsOnly(out.join("\n"));
  });

  test("code, diff and command output contain only syntax Token colors", () => {
    for (const name of ["code", "diff", "command"]) expectTokenColorsOnly(render(registry.get(name)!.def.example).html);
  });

  test("plain text is escaped, not colored", () => {
    expect(highlightLines("<b> & x", "text").map(String)).toEqual(["&lt;b&gt; &amp; x"]);
  });
});

describe("code", () => {
  test("marked lines, numbers from start, annotations", () => {
    const { html, codes } = render(`<x-code lang="py" start="10" numbers highlight="11">
def f(x):
    return x + 1  # [1]
::: notes
1. Adds **one**.
</x-code>`);
    expect(codes).toEqual([]);
    const lines = [...html.matchAll(/<span class="x-code-line( is-marked)?">/g)].map((m) => Boolean(m[1]));
    expect(lines).toEqual([false, true]);
    expect(html).toContain('<span class="x-code-num" aria-hidden="true">10</span>');
    expect(html).toContain('<span class="x-code-marker" aria-label="note 1">1</span>');
    expect(html).not.toContain("[1]");
    expect(html).toContain('<li value="1">');
    expect(html).toContain("<strong>one</strong>");
  });

  test("markers and notes must match, and marked lines must exist", () => {
    expect(render('<x-code lang="ts">\nlet a = 1; // [1]\n</x-code>').codes).toEqual(["render-error"]);
    expect(render('<x-code lang="ts">\nlet a = 1;\n::: notes\n1. Orphan.\n</x-code>').codes).toEqual(["render-error"]);
    expect(render('<x-code lang="ts" highlight="4">\nlet a = 1;\n</x-code>').codes).toEqual(["render-error"]);
  });

  test("unknown languages and malformed ranges are prop errors", () => {
    expect(render('<x-code lang="klingon">\nx\n</x-code>').codes).toEqual(["invalid-prop"]);
    expect(render('<x-code highlight="a-b">\nx\n</x-code>').codes).toEqual(["invalid-prop"]);
  });

  test("raw HTML inside code is shown, not linted", () => {
    const { html, codes } = render('<x-code lang="html">\n<p style="color: red">x</p>\n</x-code>');
    expect(codes).toEqual([]);
    expect(html).toContain("&lt;");
  });
});

describe("diff", () => {
  const body = `--- a/app.ts
+++ b/app.ts
@@ -3,3 +3,3 @@
 const a = 1;
-const b = 2;
+const b = 3;
 const c = 4;
`;

  test("unified view numbers old and new lines", () => {
    const { html, codes } = render(`<x-diff lang="ts">\n${body}</x-diff>`);
    expect(codes).toEqual([]);
    expect(html).toContain("x-diff--unified");
    expect(html).toContain('<figcaption class="x-diff-title">app.ts</figcaption>');
    const rows = [...html.matchAll(/<tr class="x-diff-row( is-\w+)?"><td class="x-diff-num">(\d*)<\/td><td class="x-diff-num">(\d*)<\/td>/g)].map(
      (m) => `${m[1]?.trim() ?? "ctx"} ${m[2]} ${m[3]}`,
    );
    expect(rows).toEqual(["ctx 3 3", "is-del 4 ", "is-add  4", "ctx 5 5"]);
  });

  test("split view puts each removal beside its addition", () => {
    const { html, codes } = render(`<x-diff lang="ts" view="split">\n${body}</x-diff>`);
    expect(codes).toEqual([]);
    expect(html).toContain("x-diff--split");
    const rows = html.split("<tr class=\"x-diff-row\">").slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatch(/is-del">4<\/td>.*is-add">4<\/td>/);
  });

  test("bare +/- lines without headers work", () => {
    const { html, codes } = render("<x-diff>\n-old\n+new\n</x-diff>");
    expect(codes).toEqual([]);
    expect(html).toContain("is-del");
    expect(html).toContain("is-add");
    expect(html).not.toContain("x-diff-hunk");
  });

  test("a line without a diff prefix is an error", () => {
    expect(render("<x-diff>\n+new\noops\n</x-diff>").codes).toEqual(["render-error"]);
  });
});

describe("command", () => {
  test("commands (with continuations) are separate from output", () => {
    const { html, codes } = render(`<x-command cwd="~/api">
$ docker run \\
    --rm app
started
$ echo done
</x-command>`);
    expect(codes).toEqual([]);
    const cmds = [...html.matchAll(/<span class="x-command-cmd">([\s\S]*?)<\/span><\/span>/g)].map((m) =>
      m[1]!.replace(/<[^>]+>/g, ""),
    );
    expect(cmds).toEqual(["docker run \\\n    --rm app", "echo done"]);
    expect(html).toContain('<span class="x-command-output">started</span>');
    expect(html).toContain("~/api");
    expect(html).toContain('class="x-command-copy" hidden');
  });

  test("a body without prompts is one command", () => {
    const { html } = render("<x-command>\nbun test\n</x-command>");
    expect(html).toContain('<span class="x-command-prompt" aria-hidden="true">$ </span>');
    expect(html).not.toContain("x-command-output");
  });
});

describe("filetree", () => {
  test("nesting, folders and notes", () => {
    const { html, codes } = render("<x-filetree>\nsrc\n  main.ts  # the `entry`\nREADME.md\n</x-filetree>");
    expect(codes).toEqual([]);
    expect(html).toMatch(/x-filetree-dir"><span class="x-filetree-entry"><span class="x-filetree-name">src\/<\/span><\/span><ul><li class="x-filetree-file">/);
    expect(html).toContain("the <code>entry</code>");
    expect(html).toMatch(/<\/ul><\/li><li class="x-filetree-file"><span class="x-filetree-entry"><span class="x-filetree-name">README.md/);
  });

  test("pasted `tree` output nests the same way", () => {
    const fromTree = render("<x-filetree>\n├── src\n│   └── main.ts\n└── README.md\n</x-filetree>").html;
    const fromIndent = render("<x-filetree>\nsrc\n    main.ts\nREADME.md\n</x-filetree>").html;
    expect(fromTree).toBe(fromIndent);
  });
});

describe("schema", () => {
  test("line format: optional marker and dotted nesting", () => {
    const { html, codes } = render("<x-schema>\nuser: object — Owner.\nuser.email?: string — Contact.\n</x-schema>");
    expect(codes).toEqual([]);
    expect(html).toContain('<tr class="x-schema-depth-1"><td class="x-schema-name"><code><span class="x-schema-parent">user.</span>email</code></td>');
    expect(html.match(/x-schema-required/g)).toHaveLength(1);
  });

  test("Markdown table format", () => {
    const { html, codes } = render(`<x-schema>
| Field | Type | Required | Description |
| --- | --- | --- | --- |
| \`id\` | string | yes | Primary key. |
| tags | \`"a" \\| "b"\` | no | Labels. |
</x-schema>`);
    expect(codes).toEqual([]);
    expect(html).toContain('<code>id</code> <span class="x-schema-required">required</span>');
    expect(html).toContain("<code>&quot;a&quot; | &quot;b&quot;</code>");
    expect(html.match(/x-schema-required/g)).toHaveLength(1);
  });

  test("unparseable lines are an error", () => {
    expect(render("<x-schema>\njust words\n</x-schema>").codes).toEqual(["render-error"]);
  });
});

describe("endpoint", () => {
  test("method is case-insensitive; path params are marked", () => {
    const { html, codes } = render('<x-endpoint method="get" path="/users/:id/keys/{key}" />');
    expect(codes).toEqual([]);
    expect(html).toContain('<span class="x-endpoint-method x-endpoint-method--get">GET</span>');
    expect(html.match(/x-endpoint-param/g)).toHaveLength(2);
  });

  test("unknown methods are prop errors", () => {
    expect(render('<x-endpoint method="FETCH" path="/x" />').codes).toEqual(["invalid-prop"]);
  });
});
