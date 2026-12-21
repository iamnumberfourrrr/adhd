import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, type SafeHtml } from "../../html.ts";
import { dedentBlock, highlightLines, langProp } from "../../highlight/index.ts";
import { fence } from "../../doc/gfm.ts";

type Kind = "ctx" | "add" | "del";

interface Line {
  kind: Kind;
  oldNo?: number;
  newNo?: number;
  /** Index into the highlighted old/new text. */
  oldIdx?: number;
  newIdx?: number;
}

interface Hunk {
  header?: string;
  lines: Line[];
}

interface Parsed {
  file?: string;
  hunks: Hunk[];
  oldText: string[];
  newText: string[];
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/;
const FILE_HEADER = /^(?:diff --git |index |--- |\+\+\+ |new file mode|deleted file mode|old mode|new mode|similarity index|rename from|rename to|Binary files)/;

function parseDiff(src: string): Parsed {
  const out: Parsed = { hunks: [], oldText: [], newText: [] };
  let hunk: Hunk | undefined;
  let oldNo = 1;
  let newNo = 1;
  for (const line of src.split("\n")) {
    const h = HUNK.exec(line);
    if (h) {
      oldNo = Number(h[1]);
      newNo = Number(h[2]);
      hunk = { header: line, lines: [] };
      out.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      if (FILE_HEADER.test(line)) {
        const file = /^(?:\+\+\+|---) (?:[ab]\/)?(.+?)\s*$/.exec(line)?.[1];
        if (file && file !== "/dev/null" && (line.startsWith("+++") || !out.file)) out.file = file;
        continue;
      }
      hunk = { lines: [] };
      out.hunks.push(hunk);
    }
    if (line.startsWith("\\")) continue; // "\ No newline at end of file"
    const sign = line[0];
    const text = line.slice(1);
    if (sign === "+") {
      hunk.lines.push({ kind: "add", newNo: newNo++, newIdx: out.newText.push(text) - 1 });
    } else if (sign === "-") {
      hunk.lines.push({ kind: "del", oldNo: oldNo++, oldIdx: out.oldText.push(text) - 1 });
    } else if (sign === " " || line === "") {
      hunk.lines.push({
        kind: "ctx",
        oldNo: oldNo++,
        newNo: newNo++,
        oldIdx: out.oldText.push(text) - 1,
        newIdx: out.newText.push(text) - 1,
      });
    } else {
      throw new Error(`diff line must start with "+", "-", a space or "@@": "${line}"`);
    }
  }
  return out;
}

const SIGN: Record<Kind, string> = { ctx: " ", add: "+", del: "-" };

export default defineComponent({
  name: "diff",
  useWhen: "Show a change to code as before/after from a unified diff; use code for code that is not a change.",
  props: z.object({
    lang: langProp("text"),
    title: z.string().optional(),
    view: z.enum(["unified", "split"]).default("unified"),
  }),
  children: "raw",
  interactive: false,
  wide: true,
  example: `<x-diff lang="ts" view="split">
--- a/src/session.ts
+++ b/src/session.ts
@@ -12,5 +12,6 @@ export class Sessions {
   async verify(token: string) {
-    const claims = decode(token);
+    const claims = await verifySignature(token, this.keys);
+    if (claims.exp < now()) throw new Expired(claims);
     return this.users.get(claims.sub);
   }
</x-diff>`,
  markdown: ({ props, children }) => [props.title && `**${props.title}**`, fence(children, "diff")].filter(Boolean).join("\n\n"),
  render: ({ props, children }) => {
    const diff = parseDiff(dedentBlock(children));
    if (diff.hunks.every((h) => h.lines.length === 0)) throw new Error("the diff has no lines; paste a unified diff");
    const oldHtml = highlightLines(diff.oldText.join("\n"), props.lang);
    const newHtml = highlightLines(diff.newText.join("\n"), props.lang);
    const code = (l: Line, side: "old" | "new"): SafeHtml | undefined =>
      side === "old" ? (l.oldIdx === undefined ? undefined : oldHtml[l.oldIdx]) : l.newIdx === undefined ? undefined : newHtml[l.newIdx];
    const half = (l: Line | undefined, side: "old" | "new"): SafeHtml => {
      if (!l) return html`<td class="x-diff-num"></td><td class="x-diff-code is-empty"></td>`;
      const kind = l.kind === "ctx" ? "" : ` is-${l.kind}`;
      return html`<td class="x-diff-num${kind}">${side === "old" ? l.oldNo : l.newNo}</td><td class="x-diff-code${kind}"><span class="x-diff-sign" aria-hidden="true">${SIGN[l.kind]}</span>${code(l, side)}</td>`;
    };

    const rows: SafeHtml[] = [];
    diff.hunks.forEach((h, i) => {
      // The hunk header carries the line position; skip it only when it says nothing (a lone hunk at line 1).
      if (h.header && (i > 0 || !/^@@ -1(?:,\d+)? \+1(?:,\d+)? @@\s*$/.test(h.header))) {
        rows.push(html`<tr class="x-diff-hunk"><td colspan="4">${h.header}</td></tr>`);
      }
      if (props.view === "unified") {
        for (const l of h.lines) {
          const kind = l.kind === "ctx" ? "" : ` is-${l.kind}`;
          rows.push(
            html`<tr class="x-diff-row${kind}"><td class="x-diff-num">${l.oldNo}</td><td class="x-diff-num">${l.newNo}</td><td class="x-diff-sign" aria-hidden="true">${SIGN[l.kind]}</td><td class="x-diff-code">${code(l, l.kind === "del" ? "old" : "new")}</td></tr>`,
          );
        }
        return;
      }
      // Split: each run of removals sits beside the run of additions that follows it.
      let i2 = 0;
      while (i2 < h.lines.length) {
        const l = h.lines[i2]!;
        if (l.kind === "ctx") {
          rows.push(html`<tr class="x-diff-row">${half(l, "old")}${half(l, "new")}</tr>`);
          i2++;
          continue;
        }
        const dels: Line[] = [];
        const adds: Line[] = [];
        while (h.lines[i2]?.kind === "del") dels.push(h.lines[i2++]!);
        while (h.lines[i2]?.kind === "add") adds.push(h.lines[i2++]!);
        for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
          rows.push(html`<tr class="x-diff-row">${half(dels[k], "old")}${half(adds[k], "new")}</tr>`);
        }
      }
    });

    const title = props.title ?? diff.file;
    return html`<figure class="x-diff x-diff--${props.view}">
${title ? html`<figcaption class="x-diff-title">${title}</figcaption>` : null}
<div class="x-diff-scroll"><table class="x-diff-table">${
      props.view === "split"
        ? html`<colgroup><col class="x-diff-col-num"><col class="x-diff-col-code"><col class="x-diff-col-num"><col class="x-diff-col-code"></colgroup>`
        : null
    }<tbody>${rows}</tbody></table></div>
</figure>`;
  },
});
