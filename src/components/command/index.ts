import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html } from "../../html.ts";
import { dedentBlock, highlightLines, langProp } from "../../highlight/index.ts";
import { fence } from "../../doc/gfm.ts";

interface Block {
  kind: "cmd" | "out";
  lines: string[];
}

/** `$ cmd` lines are commands (a trailing `\` continues one); other lines are expected output. */
function parseSession(src: string): Block[] {
  const lines = src.split("\n");
  if (!lines.some((l) => /^\$(?: |$)/.test(l))) return [{ kind: "cmd", lines }];
  const blocks: Block[] = [];
  let continued = false;
  for (const line of lines) {
    const isCmd: boolean = continued || /^\$(?: |$)/.test(line);
    const text = continued ? line : isCmd ? line.replace(/^\$ ?/, "") : line;
    const kind = isCmd ? "cmd" : "out";
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind && (kind === "out" || continued)) last.lines.push(text);
    else blocks.push({ kind, lines: [text] });
    continued = isCmd && /\\$/.test(line);
  }
  if (blocks[0]?.kind !== "cmd") throw new Error('the first line must be a command ("$ …"); output follows its command');
  return blocks;
}

export default defineComponent({
  name: "command",
  useWhen:
    "Give the reader a shell command to run, with a copy button and optional expected output; use code for scripts to read, not run.",
  props: z.object({
    cwd: z.string().optional(),
    lang: langProp("shellscript"),
  }),
  children: "raw",
  interactive: true,
  example: `<x-command cwd="~/repo/api">
$ bun install
$ bun test --filter sessions
 12 pass
 0 fail
</x-command>`,
  markdown: ({ props, children }) => [props.cwd && `In \`${props.cwd}\`:`, fence(children, "console")].filter(Boolean).join("\n\n"),
  render: ({ props, children }) => {
    const blocks = parseSession(dedentBlock(children));
    if (blocks.every((b) => b.lines.every((l) => l.trim() === ""))) throw new Error("the command is empty");
    const cmdLines = blocks.filter((b) => b.kind === "cmd").flatMap((b) => b.lines);
    const highlighted = highlightLines(cmdLines.join("\n"), props.lang);
    let next = 0;
    const body = blocks.map((b) => {
      if (b.kind === "out") return html`<span class="x-command-output">${b.lines.join("\n")}</span>`;
      const parts = highlighted.slice(next, next + b.lines.length);
      next += b.lines.length;
      return html`<span class="x-command-line"><span class="x-command-prompt" aria-hidden="true">$ </span><span class="x-command-cmd">${parts.map(
        (p, i) => (i === 0 ? p : html`\n${p}`),
      )}</span></span>`;
    });
    return html`<figure class="x-command">
<div class="x-command-bar"><span class="x-command-cwd">${props.cwd ?? "shell"}</span><button type="button" class="x-command-copy" hidden>Copy</button></div>
<pre class="x-command-pre"><code>${body.map((b, i) => (i === 0 ? b : html`\n${b}`))}</code></pre>
</figure>`;
  },
});
