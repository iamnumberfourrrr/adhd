import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Registry } from "../component.ts";
import type { ChromeConfig } from "../config.ts";
import { type Diagnostic, formatDiagnostic } from "../diagnostics.ts";
import type { Status } from "../doc/frontmatter.ts";
import type { Heading } from "../doc/render.ts";
import { html, raw, type SafeHtml } from "../html.ts";

const BASE_CSS = readFileSync(join(import.meta.dir, "base.css"), "utf8");
const UTILITIES_CSS = readFileSync(join(import.meta.dir, "utilities.css"), "utf8");

const STATUS_TONES: Record<Status, string> = {
  draft: "neutral",
  review: "info",
  stable: "success",
  outdated: "warning",
};

/** Applies the stored Mode before first paint, then wires the toggle button. */
const MODE_HEAD_SCRIPT = `(()=>{try{const m=localStorage.getItem("adhd-mode");if(m==="light"||m==="dark")document.documentElement.dataset.mode=m}catch{}})();`;
const MODE_TOGGLE_SCRIPT = `(()=>{const b=document.querySelector(".adhd-toggle[data-toggle=mode]");if(!b)return;const root=document.documentElement;const effective=()=>root.dataset.mode||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");const label=()=>{b.textContent=effective()==="dark"?"Light":"Dark"};label();b.addEventListener("click",()=>{const next=effective()==="dark"?"light":"dark";root.dataset.mode=next;try{localStorage.setItem("adhd-mode",next)}catch{}label()})})();`;

export interface PageInput {
  title: string;
  /** Rendered content HTML. */
  content: string;
  themeName: string;
  themeCss: string;
  chrome: ChromeConfig;
  registry: Registry;
  /** Components used by the content; their styles (and client scripts) are included. */
  used: Iterable<string>;
  headings?: Heading[];
  status?: Status;
  updated?: Date;
  collection?: string;
  /** `check` problems shown above the content. */
  problems?: { file: string; diagnostics: Diagnostic[] };
  /** Extra inline scripts appended to the body (e.g. live reload). */
  scripts?: string[];
}

export function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The Status badge shown in the header and the index. */
export function renderStatus(registry: Registry, status: Status): SafeHtml {
  const badge = registry.get("badge");
  if (!badge) return html`<span>${status}</span>`;
  const out = badge.def.render({
    props: { tone: STATUS_TONES[status] },
    children: raw(status),
    ctx: { inline: true, renderMarkdown: () => raw("") },
  });
  return raw(String(out));
}

export function renderPage(input: PageInput): string {
  const { chrome, registry } = input;
  const used = new Set(input.used);
  const showHeader = chrome.header;
  if (showHeader && input.status) used.add("badge");
  const headings = input.headings ?? [];
  const showToc = chrome.toc.enabled && headings.length > 0 && headings.length >= chrome.toc.minHeadings;

  const styles: string[] = [];
  const clients: string[] = [];
  for (const name of [...used].sort()) {
    const comp = registry.get(name);
    if (!comp) continue;
    if (comp.style) styles.push(`/* ${name} */\n${comp.style}`);
    if (comp.client) clients.push(comp.client);
  }

  const header = showHeader
    ? html`<header class="adhd-header">
<div class="adhd-header-meta">${[
        input.collection ? html`<span class="adhd-collection">${input.collection}</span>` : null,
        input.status ? renderStatus(registry, input.status) : null,
        input.updated
          ? html`<span class="adhd-updated">Updated <time datetime="${input.updated.toISOString()}">${formatDate(input.updated)}</time></span>`
          : null,
      ]}</div>
<h1 class="adhd-title">${input.title}</h1>
</header>`
    : null;

  const toc = showToc
    ? html`<nav class="adhd-toc" aria-label="Contents"><div class="adhd-toc-title">Contents</div><ul>${headings.map(
        (h) => html`<li class="adhd-toc-${h.level}"><a href="#${h.id}">${h.text}</a></li>`,
      )}</ul></nav>`
    : null;

  const problems =
    input.problems && input.problems.diagnostics.length > 0
      ? html`<div class="adhd-error adhd-problems" role="alert"><span class="adhd-error-title">adhd check: ${input.problems.diagnostics.length} problem(s)</span><ul>${input.problems.diagnostics.map(
          (d) => html`<li>${formatDiagnostic(input.problems!.file, d)}</li>`,
        )}</ul></div>`
      : null;

  const toggles = chrome.toggles
    ? html`<div class="adhd-toggles"><button type="button" class="adhd-toggle" data-toggle="mode" aria-label="Toggle light or dark mode">Mode</button></div>`
    : null;

  const scripts = [...clients, ...(chrome.toggles ? [MODE_TOGGLE_SCRIPT] : []), ...(input.scripts ?? [])];

  return html`<!doctype html>
<html lang="en" data-theme="${input.themeName}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${input.title}</title>
${chrome.toggles ? html`<script>${raw(MODE_HEAD_SCRIPT)}</script>` : null}
<style>${raw(input.themeCss)}</style>
<style>${raw(BASE_CSS)}
${raw(UTILITIES_CSS)}</style>
${styles.length > 0 ? html`<style>${raw(styles.join("\n"))}</style>` : null}
</head>
<body>
${toggles}
<div class="adhd-layout${showToc ? " has-toc" : ""}">
${header}
${toc}
<main class="adhd-doc">
${problems}
${raw(input.content)}
</main>
</div>
${scripts.map((s) => html`<script>${raw(s)}</script>\n`)}
</body>
</html>
`.value;
}
