import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Registry } from "../component.ts";
import type { ChromeConfig } from "../config.ts";
import { type Diagnostic, formatDiagnostic } from "../diagnostics.ts";
import type { Status } from "../doc/frontmatter.ts";
import type { Heading } from "../doc/render.ts";
import { html, raw, type SafeHtml } from "../html.ts";
import type { Mode } from "../theme/compile.ts";

const BASE_CSS = readFileSync(join(import.meta.dir, "base.css"), "utf8");
const UTILITIES_CSS = readFileSync(join(import.meta.dir, "utilities.css"), "utf8");
/** Base and utility styles every Page carries. */
export const SHARED_CSS = `${BASE_CSS}\n${UTILITIES_CSS}`;

const STATUS_TONES: Record<Status, string> = {
  draft: "neutral",
  review: "info",
  stable: "success",
  outdated: "warning",
};

/** Serve route returning a Theme's stylesheet (`@font-face` rules plus Tokens): `<prefix><name>.css`. */
export const THEME_CSS_ROUTE = "/__adhd/theme/";

/**
 * Before first paint, applies the reader's stored toggle choice. A forced Mode (serve's `?mode=`) wins over it;
 * an author's `chrome.mode` (marked `data-mode-default`) does not.
 */
const MODE_HEAD_SCRIPT = `(()=>{try{const r=document.documentElement;if(r.dataset.mode&&!r.hasAttribute("data-mode-default"))return;const m=localStorage.getItem("adhd-mode");if(m==="light"||m==="dark")r.dataset.mode=m}catch{}})();`;
const MODE_TOGGLE_SCRIPT = `(()=>{const b=document.querySelector(".adhd-toggle[data-toggle=mode]");if(!b)return;const root=document.documentElement;const effective=()=>root.dataset.mode||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");const label=()=>{b.textContent=effective()==="dark"?"Light":"Dark"};label();b.addEventListener("click",()=>{const next=effective()==="dark"?"light":"dark";root.dataset.mode=next;try{localStorage.setItem("adhd-mode",next)}catch{}const u=new URL(location.href);if(u.searchParams.has("mode")){u.searchParams.set("mode",next);history.replaceState(null,"",u)}label()})})();`;
/** Theme switcher (serve preview): fetch the chosen Theme's stylesheet and swap it in place; the URL keeps `?theme=` so reloads keep the preview. */
const THEME_SWITCHER_SCRIPT = `(()=>{const s=document.querySelector(".adhd-toggle[data-toggle=theme]");if(!s)return;const root=document.documentElement;s.addEventListener("change",async()=>{const name=s.value;try{const r=await fetch(${JSON.stringify(THEME_CSS_ROUTE)}+encodeURIComponent(name)+".css");if(!r.ok)throw new Error(await r.text());document.getElementById("adhd-theme").textContent=await r.text();root.dataset.theme=name;const u=new URL(location.href);u.searchParams.set("theme",name);history.replaceState(null,"",u);document.dispatchEvent(new CustomEvent("adhd:theme",{detail:name}))}catch(e){s.value=root.dataset.theme;alert(String(e.message||e))}})})();`;
/** Makes Doc blocks that scroll sideways (code, wide tables, diagrams) reachable by keyboard, and only those. */
const SCROLL_FOCUS_SCRIPT = `(()=>{const f=()=>{for(const e of document.querySelectorAll(".adhd-doc pre,.adhd-doc div")){const o=getComputedStyle(e).overflowX;if((o==="auto"||o==="scroll")&&e.scrollWidth>e.clientWidth+1)e.tabIndex=0;else if(e.getAttribute("tabindex")==="0")e.removeAttribute("tabindex")}};f();addEventListener("resize",f)})();`;

export interface PageInput {
  title: string;
  /** Rendered content HTML. */
  content: string;
  themeName: string;
  /** The Theme's stylesheet: `@font-face` rules and Token custom properties (ignored when `linked` is set). */
  themeCss: string;
  /** `@font-face` rules for fonts Components asked for (`ctx.useFont`); kept apart so switching Themes keeps them. */
  fontCss?: string;
  /** Forces a Mode (`data-mode`), over the reader's toggle choice; otherwise `chrome.mode`, the toggle choice or the system setting applies. */
  mode?: Mode;
  /** Every Theme name: shows the Theme switcher next to the Mode toggle (serve preview only; needs `chrome.toggles`). */
  themes?: string[];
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
  /** Static site: link shared files instead of inlining styles and Component scripts. */
  linked?: LinkedAssets;
  /** `app` gives tools like the playground the full width; Docs keep the reading layout (default). */
  layout?: "doc" | "app";
}

/** URLs (relative to the Page) of a static site's shared files, replacing the inline styles and scripts. */
export interface LinkedAssets {
  /** The Theme's stylesheet, in place of `themeCss`. */
  theme: string;
  /** The stylesheet holding `fontCss`, when the Page has one. */
  fonts?: string;
  /** `SHARED_CSS`. */
  shared: string;
  /** A used Component's `style.css` or `client.js`. */
  component(name: string, file: "style.css" | "client.js"): string;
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
    ctx: { inline: true, renderMarkdown: () => raw(""), useFont: () => {}, settings: { diagrams: "sketch" } },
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

  const linked = input.linked;
  const styles: SafeHtml[] = [];
  const clients: SafeHtml[] = [];
  for (const name of [...used].sort()) {
    const comp = registry.get(name);
    if (!comp) continue;
    if (comp.style) {
      styles.push(
        linked ? html`<link rel="stylesheet" href="${linked.component(name, "style.css")}">\n` : raw(`/* ${name} */\n${comp.style}\n`),
      );
    }
    if (comp.client) {
      clients.push(
        linked ? html`<script src="${linked.component(name, "client.js")}"></script>\n` : html`<script>${raw(comp.client)}</script>\n`,
      );
    }
  }
  const head = linked
    ? html`${linked.fonts ? html`<link rel="stylesheet" href="${linked.fonts}">\n` : null}<link rel="stylesheet" id="adhd-theme" href="${linked.theme}">
<link rel="stylesheet" href="${linked.shared}">
${styles}`
    : html`${input.fontCss ? html`<style>${raw(input.fontCss)}</style>\n` : null}<style id="adhd-theme">${raw(input.themeCss)}</style>
<style>${raw(SHARED_CSS)}</style>
${styles.length > 0 ? html`<style>${styles}</style>` : null}`;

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
    ? html`<div class="adhd-toggles">${
        input.themes
          ? html`<select class="adhd-toggle" data-toggle="theme" aria-label="Preview Theme">${input.themes.map(
              (t) => html`<option value="${t}"${raw(t === input.themeName ? " selected" : "")}>${t}</option>`,
            )}</select>`
          : null
      }<button type="button" class="adhd-toggle" data-toggle="mode" aria-label="Toggle light or dark mode">Mode</button></div>`
    : null;

  const scripts = [
    SCROLL_FOCUS_SCRIPT,
    ...(chrome.toggles ? [MODE_TOGGLE_SCRIPT] : []),
    ...(chrome.toggles && input.themes ? [THEME_SWITCHER_SCRIPT] : []),
    ...(input.scripts ?? []),
  ];
  const mode = input.mode
    ? html` data-mode="${input.mode}"`
    : chrome.mode !== "auto"
      ? html` data-mode="${chrome.mode}" data-mode-default`
      : null;

  return html`<!doctype html>
<html lang="en" data-theme="${input.themeName}"${mode}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${input.title}</title>
${chrome.toggles ? html`<script>${raw(MODE_HEAD_SCRIPT)}</script>` : null}
${head}
</head>
<body>
${toggles}
<div class="adhd-layout${showToc ? " has-toc" : ""}${chrome.textWidth === "wide" ? " adhd-layout--wide-text" : ""}${input.layout === "app" ? " adhd-layout--app" : ""}">
${header}
${toc}
<main class="adhd-doc">
${problems}
${raw(input.content)}
</main>
</div>
${clients}${scripts.map((s) => html`<script>${raw(s)}</script>\n`)}
</body>
</html>
`.value;
}
