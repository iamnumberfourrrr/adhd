import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, raw, type SafeHtml } from "../../html.ts";
import { dedentBlock, flagProp, highlightLines, langProp, lineSetProp } from "../../highlight/index.ts";
import { fence } from "../../doc/gfm.ts";

/** A trailing comment holding only `[n]`: `// [1]`, `# [2]`, `-- [3]`, `/* [4] *\/`, `<!-- [5] -->`. */
const MARKER = /\s*(?:\/\/|#|--|;|\/\*|<!--)\s*\[(\d+)\]\s*(?:\*\/|-->)?\s*$/;
const NOTES_SEPARATOR = /^\s*:::\s*notes\s*$/m;
const NOTE_ITEM = /^\s*(\d+)[.)]\s+(.*)$/;

interface Note {
  n: number;
  text: string;
}

function parseNotes(src: string): Note[] {
  const notes: Note[] = [];
  for (const line of src.split("\n")) {
    const item = NOTE_ITEM.exec(line);
    if (item) notes.push({ n: Number(item[1]), text: item[2]! });
    else if (line.trim() !== "") {
      const last = notes[notes.length - 1];
      if (!last) throw new Error(`notes after "::: notes" must be a numbered list ("1. …"); got "${line.trim()}"`);
      last.text += `\n${line.trim()}`;
    }
  }
  return notes;
}

export default defineComponent({
  name: "code",
  useWhen:
    "Show source code with highlighting, a filename, marked lines or numbered notes; use diff for changes, command for shell to run.",
  props: z.object({
    lang: langProp("text"),
    title: z.string().optional(),
    highlight: lineSetProp.optional(),
    numbers: flagProp,
    start: z
      .string()
      .regex(/^\d+$/, "use a line number like 40")
      .transform(Number)
      .optional(),
  }),
  children: "raw",
  interactive: false,
  wide: true,
  example: `<x-code lang="ts" title="src/session.ts" highlight="3-4" numbers>
export async function rotate(store: KeyStore) {
  const next = await store.generate(); // [1]
  await store.publish(next);
  await store.retire(store.current); // [2]
}
::: notes
1. New keys are generated ahead of time, so the swap is instant.
2. Retiring the old key is what logs everyone out.
</x-code>`,
  markdown: ({ props, children }) => {
    const parts = children.split(NOTES_SEPARATOR);
    const code = dedentBlock(parts[0] ?? "");
    const notes = parts[1] ? parseNotes(parts[1]).map((n) => `${n.n}. ${n.text.replace(/\n/g, " ")}`).join("\n") : "";
    const lang = props.lang === "text" ? "" : props.lang;
    return [props.title && `**${props.title}**`, fence(code, lang), notes].filter(Boolean).join("\n\n");
  },
  render: ({ props, children, ctx }) => {
    const sep = NOTES_SEPARATOR.exec(children);
    const codeSrc = dedentBlock(sep ? children.slice(0, sep.index) : children);
    const notes = sep ? parseNotes(children.slice(sep.index + sep[0].length)) : [];

    const markers: (number | undefined)[] = [];
    const plain = codeSrc.split("\n").map((line) => {
      const m = MARKER.exec(line);
      markers.push(m ? Number(m[1]) : undefined);
      return m ? line.slice(0, m.index) : line;
    });
    const used = new Set(markers.filter((n) => n !== undefined));
    const noted = new Set(notes.map((n) => n.n));
    for (const n of used) if (!noted.has(n)) throw new Error(`marker [${n}] has no note; add "${n}. …" after "::: notes"`);
    for (const n of noted) if (!used.has(n)) throw new Error(`note ${n} has no "[${n}]" marker in the code`);

    const first = props.start ?? 1;
    const last = first + plain.length - 1;
    for (const n of props.highlight ?? []) {
      if (n < first || n > last) throw new Error(`highlight line ${n} is outside the code (lines ${first}-${last})`);
    }

    const lines = highlightLines(plain.join("\n"), props.lang);
    const numbered = props.numbers ?? false;
    const body: SafeHtml[] = lines.map((content, i) => {
      const no = first + i;
      const marker = markers[i];
      return html`<span class="x-code-line${props.highlight?.has(no) ? " is-marked" : ""}">${
        numbered ? html`<span class="x-code-num" aria-hidden="true">${no}</span>` : null
      }<span class="x-code-text">${content}</span>${
        marker === undefined ? null : html`<span class="x-code-marker" aria-label="note ${marker}">${marker}</span>`
      }</span>`;
    });

    return html`<figure class="x-code">
${props.title ? html`<figcaption class="x-code-title">${props.title}</figcaption>` : null}
<pre class="x-code-pre" data-lang="${props.lang}"><code>${raw(body.join("\n"))}</code></pre>
${
  notes.length > 0
    ? html`<ol class="x-code-notes">${notes
        .sort((a, b) => a.n - b.n)
        .map(
          (note) =>
            html`<li value="${note.n}"><span class="x-code-marker" aria-hidden="true">${note.n}</span><div class="x-code-note">${ctx.renderMarkdown(note.text)}</div></li>`,
        )}</ol>`
    : null
}
</figure>`;
  },
});
