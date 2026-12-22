import { z } from "zod";
import { defineComponent } from "../../component.ts";
import { html, raw } from "../../html.ts";
import { alert, joinParts } from "../../doc/gfm.ts";

const SEVERITY = z.enum(["critical", "high", "medium", "low", "info"]);
const LABELS: Record<z.output<typeof SEVERITY>, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};
/**
 * `Evidence:` and `Recommendation:` lines split the body. Each is its own paragraph, or starts the
 * paragraph its text continues (`Recommendation:\nRotate the key…`).
 */
const SECTION = /<p>\s*(Evidence|Recommendation):[ \t]*(<\/p>|\n|(?=\S))/gi;

export default defineComponent({
  name: "finding",
  useWhen:
    "Report one audit or review finding with a severity, the evidence and a recommendation; use callout for a general caveat that is not a finding.",
  props: z.object({
    severity: SEVERITY,
    title: z.string().min(1),
    id: z.string().min(1).optional(),
  }),
  children: "markdown",
  interactive: false,
  example: `<x-finding severity="high" id="F-2" title="Session tokens never expire">
Any token leaked from a laptop or a log stays valid forever.

Evidence:
- \`auth/session.ts:42\` issues tokens with \`maxAge: 0\`.
- 3% of active sessions are older than a year.

Recommendation:
Issue 12-hour tokens with silent refresh, then revoke every token older than 30 days.
</x-finding>`,
  markdown: ({ props, children }) => {
    const kind = props.severity === "critical" || props.severity === "high" ? "CAUTION" : props.severity === "medium" ? "WARNING" : "NOTE";
    return alert(kind, `${joinParts([`**${joinParts([props.id, props.title], ": ")}**`, `Severity: ${props.severity}`])}\n\n${children}`);
  },
  render: ({ props, children }) => {
    const parts = children.value.split(SECTION);
    const summary = parts[0]!;
    const sections: Record<string, string> = {};
    for (let i = 1; i < parts.length; i += 3) {
      const name = parts[i]!.toLowerCase();
      const body = parts[i + 2]!;
      if (sections[name] !== undefined) throw new Error(`use one "${parts[i]}:" line`);
      if (body.trim() === "" || body.trim() === "</p>") throw new Error(`write the ${name} after the "${parts[i]}:" line`);
      sections[name] = parts[i + 1] === "</p>" ? body : `<p>${body}`;
    }
    if (sections.evidence === undefined) {
      throw new Error('add an "Evidence:" line followed by what shows the problem (files, numbers, logs)');
    }
    if (sections.recommendation === undefined) {
      throw new Error('add a "Recommendation:" line followed by what to do about it');
    }
    if (parts[1]!.toLowerCase() !== "evidence") {
      throw new Error('put "Evidence:" before "Recommendation:"');
    }
    return html`<article class="x-finding x-finding--${props.severity}" aria-label="${LABELS[props.severity]} finding: ${props.title}">
<header class="x-finding-head">
<span class="x-finding-severity x-finding-severity--${props.severity}">${LABELS[props.severity]}</span>
${props.id === undefined ? null : html`<span class="x-finding-id">${props.id}</span>`}
<span class="x-finding-title">${props.title}</span>
</header>
${summary.trim() === "" ? null : html`<div class="x-finding-summary">${raw(summary)}</div>`}
<div class="x-finding-section">
<div class="x-finding-label">Evidence</div>
${raw(sections.evidence)}
</div>
<div class="x-finding-section x-finding-section--recommendation">
<div class="x-finding-label">Recommendation</div>
${raw(sections.recommendation)}
</div>
</article>`;
  },
});
